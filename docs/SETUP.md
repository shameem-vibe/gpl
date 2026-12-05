# Setup (all free)

1. **Firebase (Spark plan, no card).** console.firebase.google.com -> create project -> add a Web app -> copy config into `.env.local` (`NEXT_PUBLIC_FIREBASE_*`).
2. Enable **Authentication -> Email/Password** and create **Firestore** (production mode, region `asia-south1` or nearest).
3. **Admin credentials.** Project settings -> Service accounts -> Generate new private key. Copy `project_id`, `client_email`, `private_key` into the three `FIREBASE_ADMIN_*` variables. Never commit the JSON; keep `\n` escapes in the key.
4. **App Check.** Register a reCAPTCHA v3 site key, add it in App Check, set `NEXT_PUBLIC_APPCHECK_SITE_KEY`. Enforce on Firestore only after verifying traffic.
4b. **Images are links, not uploads.** This project does not use Firebase Storage (it would need the paid Blaze plan). Logos, banners and player photographs are optional https links to pictures hosted elsewhere (for example Cloudinary, Imgur or your own site). By default any https image host is accepted. To accept only hosts you trust, set `NEXT_PUBLIC_IMAGE_HOSTS` (comma-separated, subdomains included), e.g. `NEXT_PUBLIC_IMAGE_HOSTS=res.cloudinary.com,i.imgur.com`. The same list is enforced when a link is saved and in the Content-Security-Policy, so changing it needs a redeploy.
5. `.firebaserc` already points to `gpl-web-b84b0`. Deploy rules and indexes: `npx firebase-tools login && npx firebase-tools deploy --only firestore`.
6. **Create the first Super Admin** (once, on your own machine, with `.env.local` filled including the `FIREBASE_ADMIN_*` values):
   `npm run admin:bootstrap -- you@example.com "Your Name"` and enter a password (12+ characters) when prompted. It refuses to run if a Super Admin already exists. Then sign in at `/admin/login` and create other administrators from **Users and Roles**.
7. Run locally: `npm install && npm run dev`. Admin UI preview: `ADMIN_UI_PREVIEW=true` (dev only).
8. Tests: `npm test` (unit), `npm run test:rules` (needs Java and network access to download the Firestore and Storage emulators; the Storage test only checks that the default deny-all rules stay in place).

Authorized domains: Firebase console -> Authentication -> Settings -> Authorized domains must include your Vercel domain, or password-reset links will not work.

After the first deploy of `firestore.indexes.json`, wait until the three new `players` indexes show "Enabled" (Firestore -> Indexes). Until then the Players list with a filter or search shows an error.

Cloudflare Turnstile is used by the public registration form (not built yet); keys are documented when it ships.

## Player registration (Phase 4)
1. **`REGISTRATION_SECRET`** (required in production): at least 32 random characters, e.g. `openssl rand -hex 32`. Set it in Vercel. It peppers IP and duplicate-application hashes. **Do not change it once applications exist**: the duplicate-application locks of live applications are derived from it, so a new value would let those people apply a second time. If it is missing in production, registration shows "temporarily unavailable" and the API returns 503 (it fails closed).
2. **Deploy indexes** (`npx firebase-tools deploy --only firestore`): nine new composite indexes on `registrations` plus a collection-group field override on `private.phoneNumber` (used to find an existing player with the same mobile number during approval). Wait until they show "Enabled".
   **Symptom if this step is skipped:** the application page shows "The duplicate-player check needs a Firestore index..." and the Approve button is disabled (the server log shows `FAILED_PRECONDITION ... requires a COLLECTION_GROUP_ASC index for collection private and field phoneNumber`). The same applies to the registrations list with filters ("This could not be loaded"). Fix: run `npx firebase-tools deploy --only firestore:indexes` (the CLI may ask whether to delete indexes that are in the console but not in `firestore.indexes.json`: answer No unless you know you want that), or click the link in the log to create the single-field exemption in the console. Approval resumes as soon as the index shows "Enabled" (a few minutes). The app deliberately refuses to approve without this check, because approving blind could create a duplicate player.
3. **TTL policy for rate-limit counters** (free, console only): Firestore -> TTL -> create a policy on collection group `rateLimits`, field `expiresAt`. Without it the small counter documents accumulate (harmless, but they are never cleaned up).
4. **Firebase App Check (recommended):** register a reCAPTCHA v3 key in App Check, set `NEXT_PUBLIC_APPCHECK_SITE_KEY`, deploy, confirm the site works, THEN set `REGISTRATION_REQUIRE_APPCHECK=true`. Turn it on only after checking in the App Check console that your site is sending valid tokens, otherwise real applicants are refused.
5. **Open registration:** Admin -> Seasons -> a season -> Player registration -> Open registration. Both the switch and the season's registration dates must allow it.
6. **Photographs are optional links** typed into the form; nothing is uploaded, so registration works on the free Spark plan with no Storage bucket. Applicants should use a direct link that opens the picture itself.

## Phase 5 (matches, live scoring, news, videos, sponsors, streams)
1. **Deploy rules and indexes** (`npx firebase-tools deploy --only firestore`). The rules now cover the top-level `matches` collection and its `balls`, `snapshots` and `commentary` subcollections, and sponsors are published-only. Match queries need **no new index**. The unused `matches (status, startsAt)` index from Phase 1 is removed from the file (the CLI may ask whether to delete indexes that are in the console but not in the file; answering Yes for that one is correct, or just leave it).
2. **Client Firebase config** (`NEXT_PUBLIC_FIREBASE_*`) enables instant live updates in the browser. Without it the match page still works by polling every 15 seconds.
3. **Set up a match:** Tournaments (set overs and scoring rules; status Upcoming with teams) -> Matches -> New match -> assign a scorer (an active Scorer, Admin or Super Admin account) -> Playing XI for both teams (squads must be built first) -> Toss -> Published -> Start match. The scorer opens **Matches -> My matches -> Open scoring console**.
4. **Finish a match:** when both innings are complete an Admin opens the match and chooses **Finalize result**. Points and the table update at once. Use **Reopen for correction** (Admin or Super Admin) if a mistake is found later.
5. **Streams:** Live streams -> New stream -> paste the YouTube link, pick the match and switch it to Live; it appears on that match page while the match is in play.
6. Run `npm run test:rules` (needs Java and the emulator download) to check the new rules.
