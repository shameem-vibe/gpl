# Setup (all free)

1. **Firebase (Spark plan, no card).** console.firebase.google.com -> create project -> add a Web app -> copy config into `.env.local` (`NEXT_PUBLIC_FIREBASE_*`).
2. Enable **Authentication -> Email/Password** and create **Firestore** (production mode, region `asia-south1` or nearest).
3. **Admin credentials.** Project settings -> Service accounts -> Generate new private key. Copy `project_id`, `client_email`, `private_key` into the three `FIREBASE_ADMIN_*` variables. Never commit the JSON; keep `\n` escapes in the key.
4. **App Check.** Register a reCAPTCHA v3 site key, add it in App Check, set `NEXT_PUBLIC_APPCHECK_SITE_KEY`. Enforce on Firestore only after verifying traffic.
4b. **Cloud Storage (for images) needs the Blaze plan.** Firebase now requires the pay-as-you-go Blaze plan (billing account) to create a Storage bucket, even though a no-cost usage tier applies and small usage is typically free. Set a budget alert. In the console: Build -> Storage -> Get started, then copy the bucket name (like `your-project.firebasestorage.app`) into `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`. **Without a bucket, the site works fully; only image upload is disabled** and the admin UI says so. Choose a bucket location in a free-tier region.
5. `.firebaserc` already points to `gpl-web-b84b0`. Deploy rules and indexes: `npx firebase-tools login && npx firebase-tools deploy --only firestore,storage`. (If Storage is not enabled for the project yet, deploy `--only firestore` first.)
6. **Create the first Super Admin** (once, on your own machine, with `.env.local` filled including the `FIREBASE_ADMIN_*` values):
   `npm run admin:bootstrap -- you@example.com "Your Name"` and enter a password (12+ characters) when prompted. It refuses to run if a Super Admin already exists. Then sign in at `/admin/login` and create other administrators from **Users and Roles**.
7. Run locally: `npm install && npm run dev`. Admin UI preview: `ADMIN_UI_PREVIEW=true` (dev only).
8. Tests: `npm test` (unit), `npm run test:rules` (needs Java and network access to download the Firestore and Storage emulators).

Authorized domains: Firebase console -> Authentication -> Settings -> Authorized domains must include your Vercel domain, or password-reset links will not work.

After the first deploy of `firestore.indexes.json`, wait until the three new `players` indexes show "Enabled" (Firestore -> Indexes). Until then the Players list with a filter or search shows an error.

Cloudflare Turnstile is used by the public registration form (not built yet); keys are documented when it ships.
