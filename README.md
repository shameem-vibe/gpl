# Gobindapur Premier League (GPL)

Website and admin platform for the GPL village cricket league. Free-tier stack: Next.js on Vercel (Hobby), Firebase Spark (Auth + Firestore). There is no Firebase Storage and no file upload: every image (team and tournament logos, season logo and banner, player photographs) is an optional **link** to a picture hosted elsewhere.

**Status:** Phase 4 (player registration and application management, on top of Phase 3 league management). See `docs/DEVELOPMENT_ROADMAP.md` for what is implemented and what is planned.

## Quick start
```bash
npm install
cp .env.example .env.local     # fill values, see docs/SETUP.md
npm run dev                    # http://localhost:3000
```

### First administrator
1. Fill `.env.local` (public `NEXT_PUBLIC_FIREBASE_*` values and the server-only `FIREBASE_ADMIN_*` service-account values).
2. Enable **Authentication -> Email/Password** and create Firestore in the Firebase console.
3. `npm run admin:bootstrap -- you@example.com "Your Name"` (one-time; refuses if a Super Admin exists).
4. Deploy rules and indexes: `npx firebase-tools deploy --only firestore`.
5. Sign in at `/admin/login`. Manage staff under **Users and Roles**.

`ADMIN_UI_PREVIEW=true` (development only, ignored in production) shows the admin layout without signing in; every action is refused in this mode.

### Roles
Super Admin (everything), Admin (content, teams, players, matches, registrations), Scorer (matches and live scoring), Editor (news, videos, streams, sponsors), Auction Manager (auction and players). Full matrix: `docs/PROJECT_ARCHITECTURE.md`.

## Player registration (Phase 4)
Public form: `/register-player`. Tracking: `/track-application`. Admin: `/admin/registrations`. Registration is **off for every season until an administrator opens it** on the season page. Required in production: `REGISTRATION_SECRET` (see `.env.example`); without it registration switches itself off. Photo cleanup: `npm run registrations:cleanup`.

## Scripts
`dev`, `build`, `lint`, `typecheck`, `test` (unit), `test:rules` (Firestore + Storage rules on the emulators), `emulators`, `admin:bootstrap`.

## Docs
`docs/PROJECT_ARCHITECTURE.md` · `docs/DATABASE_SCHEMA.md` · `docs/SECURITY.md` · `docs/SETUP.md` · `docs/DEPLOYMENT.md` · `docs/DEVELOPMENT_ROADMAP.md`
