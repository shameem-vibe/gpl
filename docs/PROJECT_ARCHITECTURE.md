# Architecture

## Principles
- Public pages are Server Components, read through repositories, cached with ISR (`revalidate`). Visitors cost almost no Firestore reads.
- Client components only where interaction is required (mobile menu, scoreboard animation, login form, later: live score, auction room).
- All writes go through server routes (`src/app/api/*`) using the Firebase Admin SDK. Clients never write to Firestore.
- Layers: `UI -> features/hooks -> services (rules) -> repositories (only Firestore access) -> lib/firebase`.
- Cricket scoring and auction rules are pure functions in `src/domain` with no Firebase imports, so they are unit-testable.

## Free-tier decisions
| Need | Choice | Why |
|---|---|---|
| Trusted server code | Next.js Route Handlers + Admin SDK | Cloud Functions require the Blaze plan |
| Images | Optional https links to pictures hosted elsewhere (no uploads, no Firebase Storage) | Storage needs the paid Blaze plan, which this project does not use |
| Bot protection | Cloudflare Turnstile + App Check (reCAPTCHA v3) | Free |
| Live updates | Listeners on the match document, one scorecard document and the latest 60 balls; stop when the tab is hidden or the match is finalized; fallback is a CDN-cached polling route (5 s) | Keeps reads under the 50k/day Spark quota |

## Folder map
```
src/app/(public)/      public site (layout: header, footer)
src/app/admin/         login, forgot-password, (protected)/ shell + users, audit-logs, dashboard
src/app/api/           trusted server layer: auth/session, auth/logout, admin/users[/uid[/reset-link]]
src/components/        ui (primitives), brand, layout, public, admin, shared
src/domain/            pure business rules (permissions.ts, admin-rules.ts; cricket.ts, auction.ts later)
src/lib/firebase/      client.ts (browser), admin.ts (server only), paths.ts
src/lib/auth/          session.ts (cookie verification), guard.ts (requirePermission, requirePagePermission, assertSameOrigin), client.ts (browser sign-in/out)
src/lib/services/      orchestration with business rules: admin-users.ts, session.ts
src/lib/validation/    Zod schemas shared by client forms and server routes
src/lib/security/      rate-limit.ts, safe-redirect.ts
src/lib/api/           respond.ts (error mapping, no-store)
scripts/               bootstrap-super-admin.mjs (one-time, run locally)
src/lib/repositories/  only code that reads/writes Firestore
src/data/dev-data.ts   TEMPORARY sample data, delete in Phase 3-4
firebase/              firestore.rules, storage.rules, firestore.indexes.json
tests/rules/           rules tests (emulator)
```

## Data seam
`getHomeData()` in `src/lib/repositories/home.ts` is the only source for the homepage. Today it returns sample data with `isSample: true` (every affected section shows a "Sample data" badge). Replacing its body with Firestore reads requires no page changes.

## Multi-season model
Global: `teams`, `players`, `users`. Per-season (under `seasons/{sid}`): matches, squads, registrations, auctions. This allows career stats across seasons and a new season without schema changes.

## Authentication and authorization (Phase 2)
```
Browser                      Next.js server (Node runtime)                 Firebase
LoginForm
  signInWithEmailAndPassword ------------------------------------------->  Auth (verifies password)
  getIdToken <-------------------------------------------------------------
  POST /api/auth/session {idToken} -> verifyIdToken(checkRevoked)  ------->  Auth
                                   -> role claim valid? users/{uid} active & role matches?  -> Firestore
                                   -> createSessionCookie -> Set-Cookie gpl_session (httpOnly, Secure, SameSite=Lax, 5 days)
  client SDK signOut()  (nothing persisted in the browser besides the cookie)
Every admin page:   requirePagePermission(p)  -> verifySessionCookie(checkRevoked) -> role from signed claim -> can(role, p)
Every API mutation: assertSameOrigin -> requirePermission(p) -> Zod parse -> service -> Firestore txn / Admin SDK
```
- **Why a session cookie and not client tokens:** the browser never holds a long-lived credential in JS-readable storage, and the server can verify and revoke centrally.
- **Where authorization is enforced:** (1) `middleware.ts` is only a cheap "has a cookie" bounce. (2) Protected pages and (3) API routes verify the cookie with the Admin SDK. Layouts do not re-run on client navigation, so each page calls `requirePagePermission` itself. Hiding nav links is cosmetic.
- **Role changes take effect immediately:** the service sets the new claim, then `revokeRefreshTokens`, so existing session cookies fail `verifySessionCookie(…, true)`. Deactivation also sets the Auth `disabled` flag.
- **Cross-system consistency:** Firestore (staff record + audit entry) changes first in a transaction that enforces the last-Super-Admin rule; Auth is updated next; if Auth fails the Firestore change is rolled back. Creating a user deletes the Auth user if the Firestore write fails.
- **Known behaviour:** if a protected page redirects after the response has started streaming (root `loading.tsx`), the browser receives HTTP 200 with an immediate redirect instead of a 307. No protected content is rendered or sent.

## Roles and permissions
| Permission | Super Admin | Admin | Scorer | Editor | Auction Mgr |
|---|:-:|:-:|:-:|:-:|:-:|
| dashboard:view | ✔ | ✔ | ✔ | ✔ | ✔ |
| seasons:manage, teams:manage (also squads), registrations:review | ✔ | ✔ | | | |
| matches:manage (create, edit, XI, toss, start, finalize) | ✔ | ✔ | | | |
| scoring:write (score the ASSIGNED match; Super Admin any) | ✔ | ✔ | ✔ | | |
| scoring:correct (reopen a finalized match; correct any match) | ✔ | ✔ | | | |
| commentary:write | ✔ | ✔ | ✔ | ✔ | |
| players:manage (also unlocks private contact details) | ✔ | ✔ | | | |
| tournaments:manage | ✔ | ✔ | | | |
| league:read (view seasons, tournaments, teams, players, squads; no private details) | ✔ | ✔ | ✔ | ✔ | ✔ |
| content:manage, streams:manage, sponsors:manage | ✔ | ✔ | | ✔ | |
| auction:read (view auctions, pools, budgets, reports) | ✔ | ✔ | | | ✔ |
| auction:setup (create/configure auctions, teams, purses, pool, pre-start status) | ✔ | ✔ | | | |
| auction:manage, auction:bid (run the room, register bids, sell, unsold) | ✔ | | | | ✔ |
| users:manage, settings:manage, audit:read | ✔ | | | | |

Defined once in `src/domain/permissions.ts` (explicit allow-lists per role) and locked by a matrix test. Phase 2 narrowed Admin (no scoring or auction) compared with Phase 1, to follow least privilege.

Phase 3 change: Auction Manager lost `players:manage`. That permission now also reveals phone, address and date of birth, which the auction does not need; the role keeps read access to league data through `league:read`.

## League domain (Phase 3)

Request path for every change: `admin UI (client component)` -> `POST/PATCH/PUT /api/admin/...` -> `leagueMutation()` (same-origin check, then `requirePermission`, then body parsed by a strict Zod schema, then service, then `revalidateTag("league")`) -> `src/lib/services/*` (one Firestore transaction per operation, audit entry in the same transaction) -> pure rules in `src/domain/*` -> repositories.

| Layer | Files | Rule |
|---|---|---|
| Pure rules | `src/domain/season-rules.ts`, `tournament-rules.ts`, `squad-rules.ts`, `ids.ts` | No Firebase imports. All business decisions (lifecycle, locks, eligibility, captains, transfer window) live here and are unit tested. |
| Validation | `src/lib/validation/league.ts` | Strict schemas (unknown keys rejected, so no mass assignment). The same schemas run in the browser and on the server. |
| Services | `src/lib/services/{seasons,tournaments,teams,players,squads}.ts` | The only code that writes league data. Reads first, then rules, then writes (Firestore requires it). |
| Repositories | `src/lib/repositories/{seasons,tournaments,teams,players}.ts` | Mapping and queries only. |
| Public reads | `src/lib/repositories/public-league.ts` | Whitelist mappers (a new admin field is not public until added), drafts/inactive hidden, cached 60 s with tag `league`. |
| Routes | `src/app/api/admin/**` | Thin: permission, schema, service call. |

Other decisions:
- **Caching.** Public pages read through `unstable_cache` (60 s, tag `league`); mutation routes invalidate the tag, so edits appear immediately and visitors cost almost no reads. List pages that use `searchParams` render on demand but still hit the cache.
- **Season-scoped joins are live.** Team and player names are read from the permanent record, not copied into season records. Renaming a team renames it in past seasons too. If frozen historical names are wanted later, add snapshots at registration; the deterministic participation documents make that a localised change.
- **Images are links.** Every image field (`logoUrl`, `bannerUrl`, `profileImageUrl`, and the application's `photoUrl`) is an optional https link validated by one shared pure module, `src/lib/validation/image-url.ts`, used by the browser forms and the server schemas alike. Rules: https only, at most 500 characters, a real domain (no IP addresses, `localhost`, `*.local`, `*.internal`), no user:password, default port, and, when `NEXT_IMAGE_HOSTS` is set, only those hosts. Links are saved through the ordinary create/edit forms (so audit and lock rules apply with no extra code). Pages draw them with `RemoteImage`, which re-checks the link, sends no Referer, loads lazily and falls back to initials or a placeholder if the link is dead.
- **Not supported (decision, not omission): a player in two teams of the same season.** The spec allowed this "if permitted by tournament rules". One `seasonPlayers` document per player per season makes it structurally impossible. Supporting it would need squad membership as separate documents; do that only if a real rule requires it.
- **Tournament scheduling and scoring are intentionally absent** (Phase 4/5). Tournaments hold format, rules, points and participating teams only.

## Player registration (Phase 4)

### Request paths
- **Apply:** browser form (React Hook Form + the shared Zod schema) -> `POST /api/registration` (JSON; the optional photograph is a link inside it) -> `guardPublic()` (REGISTRATION_SECRET present, same-origin, App Check if enforced, in-memory burst limit, durable Firestore-backed limit) -> strict schema (honeypot, no privileged fields, safe photo link) -> `submitApplication()` (season re-validated by the server, ONE transaction for application + reference + duplicate lock + history + audit) -> `/registration-success?ref=...`.
- **Track / reply:** `POST /api/registration/track` and `/respond` with reference + mobile number. A wrong reference and a wrong number give the same answer. Only a whitelisted status shape is returned. A reply moves `additional_info_requested` back to `submitted` and is appended to the history; no second application is ever created.
- **Review:** `/admin/registrations` and `/admin/registrations/[id]` (server components, permission `registrations:review`) -> `POST /api/admin/registrations/[id]/status|notes` through `leagueMutation()` -> `registration-admin` service -> pure rules in `src/domain/registration-rules.ts`.

### Modules
| Concern | Files |
|---|---|
| Pure rules: lifecycle, availability, reference format, identity matching | `src/domain/registration-rules.ts` |
| Schemas (shared by browser and server) | `src/lib/validation/registration.ts` |
| Public side | `src/lib/services/registration.ts` (submit, track, respond), `src/lib/api/public-route.ts`, `src/app/api/registration/**` |
| Admin side | `src/lib/services/registration-admin.ts` (status changes, notes, approval), `src/lib/repositories/registrations.ts`, `src/lib/repositories/player-matching.ts` |
| Abuse protection | `src/lib/security/{registration-secret,durable-rate-limit,app-check}.ts` |
| Notifications | `src/lib/notifications/index.ts` |
| UI | `src/components/public/registration/*`, `src/components/admin/league/registration-controls.tsx`, pages under `(public)/register-player`, `registration-success`, `track-application`, `admin/(protected)/registrations` |

### Reuse of Phase 3 (nothing duplicated)
Player documents are built by `buildPlayerDocs()` (extracted from `createPlayer`, which now uses it too), season participation uses the deterministic `{seasonId}_{playerId}` id and the same lock rule as `enrollPlayerInSeason`, images are links validated by the same `image-url` rules, audit through `auditIn`, permissions through `requirePermission`. RBAC gained no new permission: `registrations:review` (Admin, Super Admin) already existed; the season switch uses `seasons:manage`.

### Key decisions
- **The server owns the season.** The form's `seasonId` is only a request; every submission re-evaluates `registrationAvailability()` inside the transaction. Several open seasons produce a season selector, defaulting to the current one.
- **Approval is idempotent, serialised and identity-checked.** See DATABASE_SCHEMA "Approval transaction". A strong identity match must be linked, a link must verify against the player's private profile, a new player is never created beside a strong match, and no team is assigned.
- **Why no Turnstile:** the brief asked for Firebase App Check, which is already in the stack. App Check + honeypot + durable per-IP limits + one-live-application-per-person is enough for a village league without adding a third-party script and CSP surface. The `guardPublic()` function is the single place to add another check.
- **Notifications are an interface, not a feature.** The default provider does nothing and the admin UI says so.

## Match management and live scoring (Phase 5)

### Layers (nothing duplicated)
```
src/domain/scoring/        PURE cricket rules: engine, stats, result, standings, commentary, feed, context. No Firebase or React.
src/domain/match-rules.ts  status transitions, readiness, Playing XI validation, same-pair league limit (a team may play several matches in a day)
src/lib/validation/match.ts  Zod schemas (including every scoring event)
src/lib/repositories/      matches.ts (only Firestore access), public-matches.ts (cached public reads), match-admin.ts
src/lib/services/          matches.ts (management), scoring.ts (ball events, undo, finalize, reopen, commentary)
src/app/api/admin/matches/ thin route handlers: origin -> permission -> Zod -> service -> cache tag
src/app/api/public/matches/[id]/live   read-only polling fallback
src/components/admin/{matches,scoring}, src/components/public/match
```
The scorer console imports the SAME engine as the server. It runs each ball locally to give instant feedback and to refuse impossible entries before sending, but the server re-applies the event to its own stored state and is the only authority.

### Scoring write path (one transaction per ball)
1. Route: same-origin check, `scoring:write`, Zod validation of the event shape (no unknown fields, bounded numbers, key format).
2. Service transaction reads the match, the private config and the idempotency key. Not the assigned scorer (and not a Super Admin) -> 403. A key seen before -> return the earlier answer, write nothing.
3. It reads the scorecard and requires `expectedSeq == lastSeq` (409 otherwise).
4. The pure engine applies the event. A rule violation throws and **nothing is written**.
5. It writes: the ball event (with generated commentary), the new scorecard, the compact `live` scoreboard on the match, and the idempotency key. Reading the scorecard inside the transaction means two simultaneous requests conflict and the loser is retried against the new state, where it fails the sequence check.

### Corrections
Undo appends a `void` record that cancels the newest active event, then rebuilds the scorecard by replaying all events (the engine skips cancelled ones). History is never edited or deleted, and each undo is audited with a reason. A finalized match must be reopened (`scoring:correct`, audited) before it can change. `verifyScorecard` replays the events and compares them with the stored scorecard (and can repair it).

### Reads
Public match data is read through `public-matches.ts` (published matches only, whitelisted by construction because the scorer and notes live in a private document). Lists are cached for 60 s and invalidated by management actions (tag `league`); **per-ball actions deliberately do not invalidate caches**, because live data flows through listeners and the polling route.

### Standings
`getPublicStandings` rebuilds the table on the server from the finalized results stored on matches (each result carries its own points and run/over figures). Sorting: points, wins, net run rate. Only league-stage matches count.

## Auction (Phase 6)
**Layers.** `src/domain/auction-rules.ts` (pure: lifecycle, purse maths, bid validation, readiness, pool eligibility, stats), `auction-reports.ts` (pure reports and CSV), `auction-public.ts` (browser-safe parsing of the listener document). `src/lib/services/auctions.ts` (setup) and `bidding.ts` (live: transactions). `src/lib/repositories/auctions.ts` (refs and mappers) and `auction-views.ts` (admin state, public view, reports, exports). Routes under `src/app/api/admin/auctions/**` and `src/app/api/public/auctions/[id]`.

**Reuse.** The pool links to existing `seasonPlayers` (eligibility: approved, active, unassigned, not sold, not in another active auction). A sale runs the existing `planAdd` squad rule, then updates `seasonPlayers.teamId`, `seasonTeams.squadSize` and the squad history, exactly as the Squads screen does. Teams join from `seasonTeams`. Purses live only in `auctionTeams`.

**Lifecycle.** `draft -> scheduled -> ready -> live <-> paused -> completed`; `cancelled` from draft, scheduled, ready or paused. Setup (rules, teams, pool structure) is open only in draft/scheduled/ready. Start requires: at least two teams, at least one open player, purses that cover the minimum squad, consistent rules.

**Bidding workflow.** Auctioneer selects a pending player (`current.phase = "ready"`, shown publicly), opens bidding (`"bidding"`), registers bids for teams, then sells (to the highest bid) or, with no bids, marks unsold; a round with bids can be cancelled (bids void, player returns to pending). One lot at a time. `current.round` (global lot counter) is carried by every action.

**Bid validation (server, inside the transaction).** Auction live (not paused), lot open and the same round/player, team in the auction, bid count under 300, team not already leading, category limit, squad space, first bid >= base price, later bids >= current + increment, amount <= `maxAllowedBid`.

**Purse calculation.** `remaining = initial + adjustments - spent`. `maxAllowedBid = remaining - max(0, minSquad - (squadCount + 1)) x minBasePrice`; null if the squad is full, the category limit is reached or the result is below the minimum base price. `squadCount = squadStart (retained players when the team joined) + playersBought`.

**Sold-player transaction.** Reads auction, lot, team, season player, season team, season, winning bid (and squad-mates for the jersey check); validates; then writes lot, auction, team, winning bid, season player, season team, squad history, event and audit in one commit. Retry of a completed sale returns `alreadySold`.

**Undo.** `undoSale` is the mirror of the sale transaction (purse, counters, season record, squad, bid, history, event, audit) and is refused when the squad no longer matches.

**Cloud Functions.** None. The project stays on the free Spark plan, so trusted server code is Next.js Route Handlers with the Admin SDK (see Free-tier decisions). Nothing here needs a trigger; counters are updated in the same transaction as the change.

**Real-time.** Public viewers hold one listener on `auctions/{id}` (config, current lot, highest bid, counters). Sold/unsold lists, team totals and optional purses come from the cached JSON route, re-fetched when the sale counter or status changes. The admin room polls `/state?since=<eventSeq>` (one document read when idle).

### Proposal: team representatives (NOT implemented)
1. Add role `teamRep` and a custom claim `teamId` (set only by the server when a Super Admin invites the user, stored in `users/{uid}`; never accepted from the client). Add it to `Role`, `ROLES`, the rules' `isStaff()` exclusion, and the Users screen.
2. New permission `auction:bid:own`. A route `/api/team/auctions/[id]/bid` loads the actor, reads `teamId` from the verified session, ignores any client-supplied team, and calls the same `placeBid` with that team. Enabled per auction by a new `rules.allowTeamBidding` flag (locked at start).
3. Read access: a server page `/team/auction` showing only that team's `auctionTeams` doc and purchases; rules keep `auctionTeams` server-only.
4. Tests to add: a rep cannot bid for another team, cannot sell/unsold/adjust, cannot read another team's purse, a bid is refused when `allowTeamBidding` is off.
This is deliberately not built as a workaround: it needs the role, claim, invitation flow and the tests above together.

## Match awards and tournament statistics
`domain/scoring/performance.ts` (pure): `buildPlayerMatchStats(finalState, roster, xi)` -> one line per player (batting, bowling, catches, stumpings, run-outs, performance points); `suggestAwards`. `domain/scoring/tournament-stats.ts` (pure): `aggregateTournamentStats` and `buildLeaderboards` with explicit qualification minimums. `finalizeMatch` stores `result.playerStats`; `setMatchAwards` (`services/match-awards.ts`) stores `matches/{id}.awards` ({ manOfTheMatch, mvp } as {playerId, name, teamId}, note). `getPublicTournamentStats` (cached) aggregates the finalized matches of a tournament; `getPlayerStatsForMatch` falls back to the scorecard for matches finalized before statistics existed. Super-over innings are excluded from player figures.

## Player import (CSV / Excel)
`lib/import/csv.ts` (RFC 4180, BOM, comma/semicolon/tab) and `lib/import/xlsx.ts` (first worksheet, built on `fflate`; only four parts of the zip are unpacked and each is size-capped, formulas are read as cached values and never executed) turn a file into a table in the browser. `lib/import/players.ts` maps loosely-named columns, reads dates as DD/MM/YYYY (never guessing MM/DD), restores the leading zero Excel drops from phone numbers, understands role and bowling-style wording, then validates with the real `createPlayerSchema`. The server (`services/player-import.ts`, `POST /api/admin/players/import`) re-validates every row from raw text, finds existing people with `findMatchesBatch` (same rules as approving a registration, plus same name and mobile number), catches repeats inside the file, and creates players one transaction each so one failure never stops the rest. Defaults when blank: address = village, batting style = right-hand, bowling style = none.
