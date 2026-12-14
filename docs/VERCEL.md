# Going live on Vercel (step by step)

Everything here is free (Vercel Hobby + Firebase Spark). Do the steps in order.

## 0. Before you start
- The code is on GitHub and `npm run build` works on your computer (run it once; it needs internet for the Google Fonts).
- Firebase project: `gpl-web-b84b0` (from `.firebaserc`).
- Never commit a `.env*` file or a service-account JSON. `.gitignore` already blocks them.

## 1. Firebase
1. **Firestore:** Build > Firestore Database > Create database > production mode. Pick a location near Bangladesh (for example `asia-southeast1` Singapore). It cannot be changed later.
2. **Authentication:** Build > Authentication > Get started > enable **Email/Password**.
3. **Web app config:** Project settings > General > Your apps > add a **Web** app (name "GPL web"). Copy `apiKey`, `appId`, `messagingSenderId`.
4. **Service account key:** Project settings > Service accounts > **Generate new private key**. Save the JSON somewhere private. It is a secret.
5. **Deploy the rules and indexes** (once, and again whenever `firebase/` changes):
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore --project gpl-web-b84b0
   ```
   Always `--only firestore` (this project does not use Storage). Indexes take a few minutes to build; check Firestore > Indexes shows "Enabled" before you test the admin audit filter.

## 2. Vercel
1. Vercel > Add New > Project > import the GitHub repo. Framework preset: **Next.js** (automatic). Do not change the build or install commands.
2. Open **Settings > Environment Variables** and paste the contents of [`vercel.env.template`](vercel.env.template) into the first Key box. Replace every `PASTE_...`.
3. The three `FIREBASE_ADMIN_*` lines: run this on your computer, and paste its output in place of the three template lines:
   ```bash
   npm run vercel:env -- ~/Downloads/gpl-web-b84b0-firebase-adminsdk-xxxx.json
   ```
   Then delete the JSON file. (It prints the private key on one line with `\n` escapes, which is the form this project expects. Quotes or real line breaks also work.)
4. `REGISTRATION_SECRET`: `openssl rand -hex 32` (or `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Set it once; **never change it later** (duplicate-application protection depends on it).
5. **Environments:** tick **Production** for all of them. For Preview deployments either leave them out or use a separate Firebase project: previews that share the production keys write into your real database. Keep `NEXT_PUBLIC_GA_ID` on Production only so test visits do not pollute analytics.
6. **Do not** add `ADMIN_UI_PREVIEW`. It shows the admin screens without a login.
7. Deploy. `NEXT_PUBLIC_*` values are baked in at build time, so after changing one you must **Redeploy**.

### Reading the build log
At the top of the build log you will see `[env] Environment check`, with `ok`, `warn` and `FAIL` lines (never any secret values). A `FAIL` means a variable is missing or wrong. By default the build continues so you can still see the site; add `ENV_CHECK_STRICT=1` to make a `FAIL` stop the build. You can also run `npm run check:env` locally (load your variables first, for example `node --env-file=.env.local scripts/env-check.mjs`).

If `NEXT_PUBLIC_SITE_URL` is empty the site uses the Vercel address automatically; set it once you add a custom domain.

## 3. After the first deploy
1. **Authorized domains:** Firebase > Authentication > Settings > Authorized domains > add your `*.vercel.app` domain and your custom domain. Without this, admin login and password reset fail.
2. **First Super Admin** (on your computer, with the same Firebase admin variables in `.env.local`):
   ```bash
   npm run admin:bootstrap -- you@example.com "Your Name"
   ```
   Then open `/admin/login`. Add the rest of the staff from **Users and Roles**.
3. Open **Admin > Settings**: check "System status" is all green, then fill in contact details, social links and the match-image follow message.
4. **Smoke test** (use dummy data): create a season, team, player registration (approve it), a match with live scoring, finalize it, then try *Download match info image* and *Post match news*. Open the public pages on your phone.
5. Google Analytics: open the site, then GA > Reports > Realtime. You should see yourself within a minute (ad blockers hide this, so test in a clean browser).
6. Optional but recommended: App Check (reCAPTCHA v3). Create the key, set `NEXT_PUBLIC_APPCHECK_SITE_KEY`, redeploy, confirm real applications still work, **then** set `REGISTRATION_REQUIRE_APPCHECK=true`.

## 4. Custom domain
Vercel > Settings > Domains > add it and follow the DNS instructions. Then set `NEXT_PUBLIC_SITE_URL` to it, add it to Firebase Authorized domains, and redeploy.

## Troubleshooting
| What you see | Cause and fix |
| --- | --- |
| Home page shows "sample" data | Firebase admin variables missing or wrong. Read the `[env]` block in the build log, fix, redeploy. |
| "Registration is temporarily unavailable" | `REGISTRATION_SECRET` missing or shorter than 32 characters. |
| Admin login fails | Domain not in Firebase Authorized domains, or no admin account yet (`npm run admin:bootstrap`). |
| Admin pages show "could not load" | Firestore rules/indexes not deployed, or the index is still building. |
| Build fails at "Failed to fetch Inter from Google Fonts" | Temporary network problem on the build machine: redeploy. |
| Analytics shows nothing | `NEXT_PUBLIC_GA_ID` not set on Production, not redeployed, or an ad blocker. |
| Images do not show | The image host is blocked by `NEXT_PUBLIC_IMAGE_HOSTS`, or the link is not https. |
| Everything looks fine locally but not online | A `NEXT_PUBLIC_*` value was changed without redeploying. |
