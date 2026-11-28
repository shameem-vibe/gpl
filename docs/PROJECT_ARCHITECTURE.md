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
| Image storage | Cloudinary free tier (signed uploads) | Firebase Storage requires Blaze for new projects |
| Bot protection | Cloudflare Turnstile + App Check (reCAPTCHA v3) | Free |
| Live updates | One Firestore listener on one small `liveState` doc | Keeps reads under the 50k/day Spark quota; fallback is polling |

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
| matches:manage | ✔ | ✔ | ✔ | | |
| scoring:write | ✔ | | ✔ | | |
| players:manage (also unlocks private contact details) | ✔ | ✔ | | | |
| tournaments:manage | ✔ | ✔ | | | |
| league:read (view seasons, tournaments, teams, players, squads; no private details) | ✔ | ✔ | ✔ | ✔ | ✔ |
| content:manage, streams:manage, sponsors:manage | ✔ | ✔ | | ✔ | |
| auction:manage, auction:bid | ✔ | | | | ✔ |
| users:manage, settings:manage, audit:read | ✔ | | | | |

Defined once in `src/domain/permissions.ts` (explicit allow-lists per role) and locked by a matrix test. Phase 2 narrowed Admin (no scoring or auction) compared with Phase 1, to follow least privilege.

Phase 3 change: Auction Manager lost `players:manage`. That permission now also reveals phone, address and date of birth, which the auction does not need; the role keeps read access to league data through `league:read`.

## League domain (Phase 3)

Request path for every change: `admin UI (client component)` -> `POST/PATCH/PUT /api/admin/...` -> `leagueMutation()` (same-origin check, then `requirePermission`, then body parsed by a strict Zod schema, then service, then `revalidateTag("league")`) -> `src/lib/services/*` (one Firestore transaction per operation, audit entry in the same transaction) -> pure rules in `src/domain/*` -> repositories.

| Layer | Files | Rule |
|---|---|---|
| Pure rules | `src/domain/season-rules.ts`, `tournament-rules.ts`, `squad-rules.ts`, `ids.ts` | No Firebase imports. All business decisions (lifecycle, locks, eligibility, captains, transfer window) live here and are unit tested. |
| Validation | `src/lib/validation/league.ts` | Strict schemas (unknown keys rejected, so no mass assignment). The same schemas run in the browser and on the server. |
| Services | `src/lib/services/{seasons,tournaments,teams,players,squads,uploads}.ts` | The only code that writes league data. Reads first, then rules, then writes (Firestore requires it). |
| Repositories | `src/lib/repositories/{seasons,tournaments,teams,players}.ts` | Mapping and queries only. |
| Public reads | `src/lib/repositories/public-league.ts` | Whitelist mappers (a new admin field is not public until added), drafts/inactive hidden, cached 60 s with tag `league`. |
| Routes | `src/app/api/admin/**` | Thin: permission, schema, service call. |

Other decisions:
- **Caching.** Public pages read through `unstable_cache` (60 s, tag `league`); mutation routes invalidate the tag, so edits appear immediately and visitors cost almost no reads. List pages that use `searchParams` render on demand but still hit the cache.
- **Season-scoped joins are live.** Team and player names are read from the permanent record, not copied into season records. Renaming a team renames it in past seasons too. If frozen historical names are wanted later, add snapshots at registration; the deterministic participation documents make that a localised change.
- **Uploads.** `POST /api/admin/uploads` (multipart) authorises per upload kind, rate-limits, verifies the real file type from magic bytes (JPEG, PNG, WebP only), enforces size, chooses the object name (`public/{kind}/{id}/...-{uuid}.{ext}`), writes through the Admin SDK, then stores the URL on the entity in a transaction that re-checks locks. A client can never set an image URL. The browser resizes and re-encodes before sending. Storage is behind the `ImageStore` interface in `src/lib/services/uploads.ts`, so replacing Firebase Storage is one adapter.
- **Not supported (decision, not omission): a player in two teams of the same season.** The spec allowed this "if permitted by tournament rules". One `seasonPlayers` document per player per season makes it structurally impossible. Supporting it would need squad membership as separate documents; do that only if a real rule requires it.
- **Tournament scheduling and scoring are intentionally absent** (Phase 4/5). Tournaments hold format, rules, points and participating teams only.
