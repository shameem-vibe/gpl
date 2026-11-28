# Security

## Implemented in Phase 1
- Firestore rules: default deny, all client writes denied, private paths unlisted (`firebase/firestore.rules`). Rules tests: `npm run test:rules`.
- RBAC map in `src/domain/permissions.ts` (unit tested). `requirePermission()` in `src/lib/auth/guard.ts` is the server-side check for every future mutation.
- Admin session design: Admin SDK `verifySessionCookie` (with revocation check) in the protected layout; roles read from signed custom claims only; fails closed.
- Middleware pre-gate for `/admin` (no cookie -> login). Not trusted for authorization.
- Security headers and CSP in `next.config.mjs`. `ADMIN_UI_PREVIEW` is ignored when `NODE_ENV=production`.
- No secrets in client code; `server-only` guards the Admin SDK module.

## Implemented in Phase 2
- Real Firebase email/password sign-in. ID token -> `/api/auth/session` -> httpOnly, Secure (prod), SameSite=Lax session cookie (5 days). The client SDK uses in-memory persistence and signs out right after the exchange: no tokens or passwords in localStorage/IndexedDB.
- Password reset through Firebase (`sendPasswordResetEmail`); the UI never reveals whether an account exists. Locked-out admins can also get a one-time link from a Super Admin (audited, never stored).
- Server-side authorization on every page (`requirePagePermission`) and every mutation (`requirePermission`). Roles come only from signed custom claims plus a matching active `users/{uid}` record. Unknown role strings are denied.
- Immediate revocation: role change or deactivation sets claims / `disabled` and calls `revokeRefreshTokens`; sessions are verified with `checkRevoked`.
- Super Admin bootstrap: `npm run admin:bootstrap`, run locally with service-account credentials, refuses to run if a Super Admin exists. No public path can create staff.
- Last-active-Super-Admin protection inside a Firestore transaction; nobody can change their own role or status.
- CSRF: SameSite=Lax cookie plus Origin/Sec-Fetch-Site check on every mutating route. Open-redirect-safe `?next=`.
- Zod validation on every request body (unknown fields rejected on updates, no mass assignment). Errors are mapped to safe messages; internals are never returned.
- Audit log: server-written with server timestamps, append-only from the app, readable only by Super Admin in rules and UI.
- Firestore rules: default deny; no client writes anywhere; audit logs and users cannot be created/edited/deleted by clients. Storage rules: default deny.
- Best-effort rate limit on `/api/auth/session` (10/min/IP).

### Registration submissions
The Phase 2 brief asks that the public can "submit permitted registration requests". Rules deliberately deny direct client writes to `registrations`: a rules-level `create` would bypass server validation, Turnstile and per-IP limits. Public registration will go through a server route in Phase 3 (listed below).

## Implemented in Phase 3
- **Authorisation.** Every league mutation goes through `leagueMutation()`: same-origin check, `requirePermission()` (server-side, fails closed, refuses UI-preview sessions), strict Zod body, then the service. Path ids are validated against the id pattern before any work (no path traversal into Firestore paths). Route authorisation is tested for every new route against every role, for anonymous callers, cross-origin requests, preview mode and unknown fields.
- **Least privilege.** Seasons/tournaments/teams/players have separate permissions. Read-only roles (Scorer, Editor, Auction Manager) get `league:read` only; private player details are fetched server-side only for `players:manage` (not merely hidden in the UI). Auction Manager lost `players:manage`.
- **Public/private data separation.** Phone, email, address and date of birth live only in `players/{id}/private/profile` (no rule matches, so no client can read it, including Super Admin). The public site uses whitelist mappers, shows only active/retired players, non-draft tournaments, and never registration statuses. `seasonPlayers` and squad history are server-only. Audit entries record THAT a private field changed, never its value. Tests assert no private or administrative field appears in any public response.
- **Rules.** Default deny preserved. All client writes denied to every role. New read rules: players (active/retired), tournaments (non-draft), seasonTeams. Emulator tests in `tests/rules/league.rules.test.ts`.
- **Uploads.** Magic-byte type detection (SVG, GIF, HTML and executables rejected; filename and client Content-Type ignored), size limits per kind (2 to 4 MB, under Vercel's 4.5 MB body limit), server-chosen random object names, per-user rate limit, permission per kind, entity-existence and lock checks, orphan cleanup if the database update is refused, old object deleted on replace. Storage rules: `public/**` readable by exact path only (no listing), every client write denied, everything else denied. Images render only if the URL is on the Firebase Storage origin.
- **Integrity.** Transactions for every multi-document change; deterministic participation ids prevent duplicates; the current-season lock document prevents two current seasons under concurrency; history subcollection is append-only; completed and archived seasons reject structural changes.
- **Audit.** Every league mutation writes an audit entry in the same transaction (actor from the verified session, server timestamp).

## Planned (by phase)
- P2 follow-ups: shared rate-limit store; MFA for Super Admins (Firebase Auth multi-factor requires Identity Platform, check pricing).
- P3 remaining (registration/news/sponsors): public registration endpoint with Zod, honeypot + Turnstile, per-IP limits, HTML sanitisation for news. (League data and image uploads shipped in Phase 3; uploads use Firebase Storage, not Cloudinary.)
- P5: scoring events validated server-side, idempotency keys, optimistic version checks.
- P6: bids in Firestore transactions (lot status, min increment, purse, squad limit, audit entry).
- P8: nonce-based CSP (remove `unsafe-inline`), dependency audit, load and abuse tests.

## Known limitations
- App Check enforcement is configured in the Firebase console after the site key exists.
- Vercel Hobby has no WAF; rate limiting is application-level and in-memory per serverless instance (best effort, not a hard guarantee). Firebase Auth throttles password attempts independently.
- The Firebase web API key in client config is a public identifier, not a secret. Restrict it to your domains (Google Cloud Console -> Credentials -> HTTP referrers) and enable App Check.
- Firebase password-reset emails use Firebase's default sender and template; they may land in spam until a custom domain/template is configured.
- Session cookies are not bound to a device. Revocation is per user (all sessions), not per session.
- Firestore rules and Storage rules tests are written but need the emulators; see README for how to run them. They were NOT executed during Phase 2 authoring (no emulator download access).
- Phase 3 emulator tests (`tests/rules/league.rules.test.ts`, extended `storage.rules.test.ts`) are written but were NOT executed during authoring (no emulator download access). Service logic was tested against an in-memory Firestore fake that enforces reads-before-writes and rejects `undefined`; it does not model composite-index requirements or transaction contention retries.
- Cloud Storage requires the Firebase Blaze (pay-as-you-go) plan for new projects, which needs a billing account. Everything except image upload works without it; uploads show a clear "not configured" message.
- `createdBy`/`updatedBy` (an opaque admin uid, no email) sit on public documents such as teams and seasons. A uid grants nothing, but a direct Firestore read from a browser would show it. Public pages never output it.
- Player search is a name-prefix match, not substring (Firestore limitation). Phone numbers are not unique (families share phones), so duplicate players are possible; check by name before creating.
- Upload type checking identifies the format, not that the image is well-formed or free of unusual metadata. Files are served from a separate origin with `nosniff` and are only ever used in `<img>`.
