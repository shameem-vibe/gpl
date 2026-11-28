# Roadmap and status

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Setup, design system, public layout + homepage, admin shell, Firebase modules, rules draft, docs | **Implemented and build-verified in Phase 2** |
| 2 Auth and RBAC | Firebase Auth login, session cookie API, custom claims, user management, audit logs, rules tests per role | **Implemented. Build, typecheck, lint and 60 unit tests pass; emulator rules tests written but not run (see below)** |
| 3 Core data | Seasons, tournaments, teams, players, squads, image uploads, public league pages (**done, see below**). Still planned: public registration, news/videos/sponsors admin | **League management implemented. Typecheck, lint, 270 unit tests and production build pass; emulator and real-Firebase checks pending (see below)** |
| 4 Matches | Fixtures, points table, match pages, YouTube stream embed | Planned |
| 5 Live scoring | Scoring engine + tests, scorer console, live page, scorecards | Planned |
| 6 Auction | Lots, transactional bidding, purses, live room | Planned |
| 7 Stats and history | Career stats, season archive, leaderboards | Planned |
| 8 Hardening | SEO, performance, accessibility audit, nonce CSP, load tests | Planned |

## Phase 1 detail
- Implemented: public pages (non-Home pages are honest "Not built yet" placeholders), design system, admin shell.
- Phase 2 verification found and fixed one Phase 1 defect: `globals.css` used `@apply font-display` inside a `.font-display` rule (circular), which broke `next build`.
- Placeholder data: `src/data/dev-data.ts` (badged "Sample data"). Contact details and social links in `src/lib/constants/site.ts` are placeholders. Logo is a temporary mark.

## Phase 2 detail
- Implemented: login, logout, password reset, session cookie, RBAC, bootstrap script, admin user management (list, search, details, create, role change, deactivate/reactivate, reset link, last-Super-Admin protection), audit logs, dashboard integration, Firestore + Storage rules, Zod validation, CSRF/origin checks, rate limit on login.
- Verified here: `tsc --noEmit`, `next lint`, `next build` (fonts mocked: sandbox has no Google access), 60 unit tests (permissions matrix, account rules, validation, route authorization for every role, service logic including rollback), and HTTP smoke tests against the production server (unauthenticated and forged-cookie access, CSRF, malformed input).
- **Not verified (needs your environment):** (1) Firestore/Storage rules tests (`npm run test:rules`) need the emulator JARs, which the authoring sandbox could not download. (2) The full login -> cookie -> dashboard path against your real Firebase project needs the service-account key and the bootstrap run. (3) Password-reset email delivery. (4) App Check is wired (client init when `NEXT_PUBLIC_APPCHECK_SITE_KEY` is set) but enforcement is a console step.
- Not implemented: MFA, per-session revocation, shared rate-limit store, Firebase Analytics (the `measurementId` was intentionally not added).

## Phase 3 detail (seasons, tournaments, teams, players, squads)
- **Implemented:** season lifecycle and current-season rule; tournaments (4 formats, rules, points, venues, participating teams); permanent teams plus per-season participation (owner, captain, vice-captain, squad); permanent players (private/public split) plus per-season participation; squad add/remove/transfer with eligibility, jersey, captain and transfer-window rules; append-only squad history; image uploads (Firebase Storage); admin modules (list, search, filter, create, edit, detail, confirmations, permission-aware actions, loading/empty/error states); public pages (seasons archive, season, tournaments, tournament, teams, team, players, player); homepage now shows real season, teams and players; dynamic sitemap; audit logging for every mutation; rules, indexes, docs.
- **Verified here:** `tsc --noEmit`, `next lint`, `next build` (fonts mocked: sandbox has no Google access), 270 unit tests: pure rules, validation, route authorisation (every new route x every role, anonymous, cross-origin, preview, unknown fields), image sniffing, service logic against an in-memory Firestore fake (season lifecycle, one current season, duplicate prevention, season-specific squads, captain validation, jersey rules, transfer window, locked seasons, history preserved after profile edits, upload cleanup), and public/private data separation.
- **NOT verified (needs your environment):** (1) `npm run test:rules` (Firestore and Storage rules tests, including the new `league.rules.test.ts`). (2) Anything against your real Firebase project: first deploy of rules and the new indexes, a real upload to Cloud Storage, the real transaction behaviour under contention. (3) Visual and responsive review in a browser: layouts were written to the existing design system but not viewed. (4) The Blaze plan requirement for Cloud Storage (see SETUP).
- **Decisions to confirm:** player in two teams of one season is not supported (see PROJECT_ARCHITECTURE); captains live on the season team, not the permanent team; Auction Manager is read-only on league data; completed seasons are fully locked (no reopening).
- **Not implemented (by design):** deleting seasons, teams or players; reopening a completed season; match scheduling and scoring; public player registration (still a placeholder page); season-wise player statistics (shown as "available after scoring").
- **Known behaviour:** unknown public ids (e.g. `/teams/nope`) render the not-found page with `noindex`, but the HTTP status is 200 because the root `loading.tsx` has already started streaming (same cause as the Phase 2 note on redirects). Search engines are told not to index them. Removing this needs a route-level loading boundary strategy; scheduled for Phase 8 (SEO hardening).
