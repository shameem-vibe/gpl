# Phase 5: Match Management and Live Scoring (plan for approval)

Branch: `phase-5/match-management-live-scoring`, from `main` at `8691eb1`. No application code has changed.

## 0. Urgent, outside Phase 5: upgrade Next.js
`main` pins `next@15.1.6`. The [official advisory](https://nextjs.org/blog/CVE-2025-66478) lists App Router apps on 15.x as exposed to unauthenticated remote code execution (CVSS 10.0), with no workaround. 15.1.9 fixes that one flaw, but `npm audit` reports many later ones.
- A lockfile-only audit of `next@15.5.29` (npm tag `backport`) showed no advisory of its own; it is still flagged for its PostCSS dependency. This upgrade has **not** been installed, built or tested.
- Owner: main developer. If a vulnerable build has been deployed, also rotate its secrets, starting with the Firebase Admin private key.

## 1. Decisions needed before coding
| # | Decision | Recommendation |
|---|---|---|
| D1 | The roadmap gives **Phase 4** fixtures, points table, match pages and the YouTube embed, and marks it Planned. No Phase 4 code is on `main`. This brief also asks for the first three. Is anyone else building them? | This branch owns fixtures, standings and match pages. The YouTube embed and `/admin/streams` stay with the main developer. |
| D2 | Approve shared changes S1 to S8 (section 4). | Approve as written. |
| D3 | Confirm the GPL playing rules (section 6). | Use the defaults, changeable per tournament. |

If D1 says someone else is building Phase 4, this branch needs their match contract first. Only the pure scoring engine (milestone M1) could start without it.

## 2. What exists today
- **Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind, Zod, Firebase Auth, Firestore and Storage, Vitest.
- **No Cloud Functions.** They need the Blaze plan. Trusted writes use Route Handlers with the Admin SDK. Phase 5 follows this, so it adds no Cloud Functions.
- **Request path:** same-origin check, `requirePermission`, strict Zod schema, service (one transaction, audit entry inside), pure rules in `src/domain`.
- **Security:** all client writes denied; roles come from signed claims. App Check is initialised in the browser only; its enforcement is a Firebase console step. Server routes do not verify App Check tokens.
- **League data:** `seasons`, `tournaments` (format, overs, players per side, bowler limit, points, venues, participating teams), `teams`, `seasonTeams`, `players` with a private subdocument, `seasonPlayers`.
- **Eligibility:** `isEligible()` means approved and active; squad membership is `seasonPlayers.teamId`. Phase 5 reuses both.
- **Registration:** the public form and `/admin/registrations` are not built. `registrationStatus` is set through admin season enrolment. Phase 5 only reads it, so future registration work must write to `seasonPlayers`.
- **Match placeholders:** `paths.matches/match/balls`; a documented `seasons/{sid}/matches/{mid}` contract with `liveState` and `balls`; match rules and two indexes; `MatchStatus` and `MatchSummary` types; `MatchRow`, `LiveMatch` and `Scoreboard` components; homepage sample matches; `/matches` and `/live` "Not built yet" pages; admin nav entries for Matches and Live Scoring. There is no match service, repository or API route.

### Baseline on untouched `main`
| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` | Pass: 270 tests in 15 files |
| `npm run build` | Fails here only because Google Fonts is unreachable; passes with mocked font responses |
| `npm run test:rules` | **Not run:** the emulator download from `storage.googleapis.com` is blocked here |

## 3. Gaps and conflicts found
1. **Publishing cannot work under current rules.** Match documents and `balls` are `allow read: if true`, so an unpublished match would be readable.
2. **Ball events would leak internal fields.** The schema puts `idempotencyKey` on publicly readable `balls`; the rules comment says idempotency keys are private. Events also need `scorerId`.
3. **Scorer permissions differ from the brief.** Scorer has `matches:manage`, so would manage all matches. Editor has no commentary permission. Admin has no `scoring:write`.
4. **Scorer assignment needs a staff list.** Listing users requires Super Admin's `users:manage`. Phase 5 needs a narrow query returning only uid and display name of active scorers.
5. **Tournament edits could corrupt matches.** Overs and points stay editable while ongoing. Teams can be replaced while upcoming. Tournaments and seasons can be completed with no match check.
6. **Missing tournament settings:** balls per over, wide and no-ball values, free hit, last batter alone, minimum overs, Super Over, tie-break order, and which team is in which group.
7. **`/matches/[matchId]` has no season id,** but matches are nested under a season.
8. **Venues have no id.** A match must store a copy of the venue name.
9. **Existing test helper lacks `collectionGroup`.**
10. **For the main developer (not changed by Phase 5):** transfers close once a tournament is ongoing, but squad remove and add do not, so remove then add gets around the window.

## 4. Proposed shared changes (approval required)
| ID | Files | Change and effect on existing behaviour |
|---|---|---|
| **S1 Rules** | `firebase/firestore.rules`, `tests/rules/firestore.rules.test.ts` | Match document: `allow read: if resource.data.published == true;` (client list queries must filter on it). `balls`: `allow read: if false`. Update the existing test that expects any match to be public, and the one comment about `liveState`. Staff read through the server. Other new subcollections are unlisted, so already denied. |
| **S2 RBAC** | `domain/permissions.ts` and test, `lib/constants/roles.ts`, `lib/constants/admin-nav.ts`, role text in README and architecture doc | Remove `matches:manage` from scorer. Add `commentary:write` (admin, scorer, editor) and `scoring:override` (Super Admin only; reopens a finalised result). Scoring needs `scoring:write` **and** assignment to that match; Super Admin bypasses assignment. A scorer's commentary also needs assignment. Admin still cannot score. Auction Manager gets nothing. |
| **S3 Types** | `types/domain.ts` | Add `postponed` and `cancelled` to `MatchStatus`; add `match.*` audit actions and the `match` audit target. `MatchSummary` stays compatible. |
| **S4 Match contract** | `lib/firebase/paths.ts`, `docs/DATABASE_SCHEMA.md` | Extend the documented match model (section 5). Existing field names are kept. Event fields are expanded and idempotency keys move to `private`. No match code on `main` writes this data. Check the real project for hand-made documents before deploy. |
| **S5 Match settings** | new document `tournaments/{tid}/config/matchRules` | Holds the missing settings and group membership. The `Tournament` type and its forms do not change. |
| **S6 Guards** | `lib/services/tournaments.ts`, `lib/services/seasons.ts` | Block: removing a team that has fixtures; moving a tournament that has any match; completing or cancelling a tournament, or completing a season, while a match is live or at innings break. |
| **S7 Indexes** | `firebase/firestore.indexes.json` | Collection-group indexes for `matches.matchId`, published match lists by status and date, and `private.scorerUids`. Exact set finalised with the queries and checked against a real project. |
| **S8 Integration** | `lib/repositories/home.ts`, `data/dev-data.ts`, `app/sitemap.ts`, `components/public/{match-row,live-match,scoreboard}.tsx`, public tournament page, admin dashboard page, `tests/helpers/fake-firestore.ts` | Replace sample matches with real ones, add standings and match links, update the dashboard status, add `collectionGroup` to the fake. Other sample sections stay. |

No changes to authentication, session handling, middleware, Firebase client or Admin setup, Storage rules or `next.config.mjs`. No new npm dependency is expected.

## 5. Design

### Data model
One model, extending the existing paths. Players and teams are referenced by their existing ids.

| Path under `seasons/{sid}/matches/{mid}` | Contents | Client read |
|---|---|---|
| (match document) | Existing: `stage, venue, startsAt, teamAId, teamBId, status, tossWinnerId, liveState, result`. New: `matchId, seasonId, tournamentId, matchNumber, stageType, group, ground, published, oversPerInnings, rulesSnapshot, tossDecision, officials, schemaVersion` and the usual created/updated fields | Only if published |
| `balls/{eventId}` | Append-only scoring events | Denied |
| `private/assignment` | `scorerUids, seasonId, matchId` | Denied |
| `private/state` | Engine state, `version`, `lastSeq` | Denied |
| `private/idem_{key}` | Request hash and stored response | Denied |
| `lineups/{teamId}` | Playing XI, substitutes, captain, wicketkeeper, name snapshots | Server only |
| `innings/{n}` | Derived: batting, bowling, extras, fall of wickets, partnerships | Server only |
| `commentary/{id}` | Innings, delivery sequence, text, automatic or manual | Server only |

Also: `tournaments/{tid}/matchNumbers/{n}` (uniqueness lock) and `tournaments/{tid}/standings/current` (derived), both server only.

- `matchId` is globally unique, so `/matches/[matchId]` finds it with a collection-group query. Scorer uids stay off the public document.
- Stored statuses: `scheduled, live, innings_break, completed, abandoned, postponed, cancelled`. **Upcoming** is derived (published, scheduled, in the future), because no scheduled job exists to flip it.
- `liveState` keeps `innings, runs, wickets, legalBalls, strikerId, bowlerId, target` and adds non-striker, batter and bowler figures, recent overs, run rates, latest commentary, innings summaries and `version`.

### Fixtures and preparation
- The tournament must belong to the season. Both teams must be different, registered for the season and in the tournament.
- Match numbers are unique per tournament. The same pairing on the same date is refused unless an admin confirms it with a reason.
- XI players must be approved, active, in that team's season squad and active as players. No duplicates; size equals `playersPerSide` (any shorter-side exception must be an explicit setting). Captain and wicketkeeper must be in the XI.
- Starting requires an active season, an ongoing tournament and eligibility rechecked inside the transaction. Rules are then copied to `rulesSnapshot`.
- Pre-match XI corrections are audited. After the first ball, a change is an auditable scoring event.

### Events and scoring
- Event: `eventId, matchId, innings, seq, type, strikerId, nonStrikerId, bowlerId, runsOffBat, isBoundary, extras, deliveryType, wicket{type, playerOutId, fielderIds}, scorerId, createdAt`.
- Types: delivery, penalty, incoming batter, bowler selection, retirement, other non-delivery dismissal, innings start and end, match interruption or result, correction.
- One pure function, `apply(state, event, rules)`, is used for both live scoring and full replay.
- A request carries an idempotency key and `expectedVersion`. One transaction checks both and the assignment, validates, then writes event and snapshots together. A repeated key with the same body returns the first result; a different body or a stale version gets 409.
- **No full replay on every ball.** For 250 events that would be about 31,000 reads a match. Normal entry applies one event to `private/state`; correction and finalisation replay everything and compare.
- **Undo and correction** append an event that voids or replaces an earlier one, with a reason. Nothing is deleted, and a correction can itself be voided. The whole innings is replayed first. If later events become invalid (for example, changed strike makes a later "caught" name the non-striker), the correction is refused and the conflicts listed for fixing together.
- A correction that affects a finalised result needs `scoring:override`, reopens the match, and requires finalising and recalculating standings again.
- Ball events are their own history, so routine balls add no audit entry. Match changes, corrections and finalisation are audited.
- Scoring routes use their own wrapper, because `leagueMutation` clears the public league cache on every call.
- The console queues taps while online and sends one at a time. It shows error and reconnect states, blocks entry when disconnected and refetches state after a conflict. **No offline scoring.**

### Public pages and read cost
- Pages show only published matches through whitelisted fields. No scorer uid, registration status or private player data.
- Live view: one listener on the match document, with polling fallback. Full scorecard and older commentary are rendered by the server and cached.
- Estimate, assuming about 250 updates in a 20-over match: each viewer watching throughout costs about 250 reads, so **about 200 such viewers use the Spark plan's 50,000 daily reads.** For larger crowds, switch to cached server polling (reads no longer grow per viewer, but check Vercel limits) or use a paid plan.
- If an unpublished match is open, the listener loses access and the page says it is unavailable.
- Players who are inactive keep their name on past scorecards without a profile link. Please confirm.
- Design uses the existing tokens and components. The console is phone-first with large buttons.

### Results and standings
- Results: by runs, by wickets, tie, no result, abandoned.
- Standings are fully recalculated on the server from finalised league and group matches. Knockouts, postponed and cancelled matches are excluded. Completed seasons keep their tables.
- NRR: a side bowled out is charged its full over quota. No-result and abandoned matches and Super Overs are excluded. Overs are counted as balls.
- **No DLS.** Overs may be reduced equally before the first innings. If an interruption would need a revised target, the app records no result; it never invents one.

## 6. Cricket rules: confirm for GPL (D3)
| Setting | Proposed default |
|---|---|
| Overs, players per side, bowler limit, points | Existing tournament settings |
| Balls per over | 6 |
| Wide / no-ball penalty | 1 / 1 |
| Free hit after a no-ball | Off (common in limited-overs games, so please check) |
| Last batter may bat alone | Off |
| Retired-hurt batter may return | Yes |
| Minimum overs per side for a result | 5, or the full quota if shorter |
| Super Over | Off. If on, built last, as one over per side; still tied after it stays a tie unless you specify otherwise |
| Table order | Points, wins, NRR, head-to-head |

Core calculation rules:
- Wides and no-balls are not legal deliveries. Byes and leg-byes are legal unless the same delivery is a wide or no-ball (byes cannot be added to a wide separately).
- The bowler is charged runs off the bat, all wide runs and the no-ball penalty. Byes, leg-byes and penalty runs are not charged and do not break a maiden.
- Balls faced include no-balls, not wides. Fours and sixes count only when marked as boundaries, so four run is not a four.
- Bowler wickets: bowled, caught, LBW, stumped, hit wicket. Not run out, retired out, obstructing the field, hit the ball twice or timed out.
- On a wide: stumped, run out, hit wicket or obstructing. On a no-ball or enabled free hit: run out, obstructing or hit the ball twice.
- Strike is worked out from completed runs and over end. For a run out the scorer confirms who is out, runs completed and who takes which end. A catch does not leave the new batter's position to assumption.
- Retired hurt is not a wicket; retired out is.

## 7. Files
**New** (under `src/` unless shown):
- `domain/cricket/{types,rules,engine,replay,scorecard,commentary,result}.ts`, `domain/{match-rules,standings}.ts`
- `types/match.ts`, `lib/validation/{match,scoring}.ts`, `lib/api/match-route.ts`
- `lib/repositories/{matches,scoring,public-matches,standings}.ts`
- `lib/services/{matches,match-config,lineups,scoring,commentary,results,standings}.ts`
- `app/api/admin/matches/route.ts` and `[matchId]/**/route.ts`; `app/api/admin/tournaments/[id]/match-rules/route.ts`
- `app/admin/(protected)/matches/page.tsx`, `matches/[matchId]/page.tsx`, `matches/[matchId]/scoring/page.tsx`, `scoring/page.tsx` (a scorer's assigned matches)
- `app/(public)/matches/[matchId]/page.tsx`
- `components/admin/{matches,scoring}/*`, `components/public/matches/*`
- Tests next to the domain files and under `tests/unit/`, plus `tests/rules/matches.rules.test.ts`

**Replaced:** `app/(public)/matches/page.tsx`, `app/(public)/live/page.tsx`.

**Modified:** files listed in S1 to S8, and `README.md`, `docs/{DATABASE_SCHEMA,PROJECT_ARCHITECTURE,SECURITY,DEVELOPMENT_ROADMAP}.md`. Any other shared file will be raised first.

## 8. Milestones
| | Scope | Needs |
|---|---|---|
| M1 | Pure scoring engine, replay, results, standings maths and their tests | D1, D3 (new files only) |
| M2 | Match management, assignment, lineups, toss | S1 to S7 |
| M3 | Scoring service, corrections, console | M1, M2 |
| M4 | Public match, live and scorecard pages, commentary | M3, S8 |
| M5 | Finalisation, standings, Super Over if enabled | M3 |
| M6 | Regression, documentation, final report | All |

## 9. Testing
- **Scoring:** every delivery and wicket type, illegal combinations, strike rotation, over end, maidens, all-out, overs complete, chase, tie, abandoned, corrections, and replay equal to incremental results.
- **Security:** every new route against every role, anonymous and cross-origin; unassigned scorer; unauthorised correction; ineligible player; duplicate and stale requests.
- **Integration:** match creation through to standings, using the in-memory Firestore fake.
- **Limits:** the fake does not model transaction contention or indexes. Real concurrency, rules and indexes must pass on the emulator or a non-production Firebase project **before Phase 5 is called complete.** Phone and tablet review in a browser is also required.
- **Regression:** typecheck, lint, all existing tests and the build at every milestone.

## 10. Not in scope
Auction, Phase 6 or later, DLS, offline scoring, player career statistics, public registration, YouTube streams.
