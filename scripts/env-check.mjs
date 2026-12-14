#!/usr/bin/env node
/**
 * Checks the environment variables before a build (it runs automatically as `prebuild`, so the report appears at the top of
 * the Vercel build log) or on demand: `npm run check:env`.
 *
 * It only REPORTS by default: a deploy is never blocked, because the site still builds (and shows sample data) without
 * Firebase. To make errors fail the build, set ENV_CHECK_STRICT=1 in Vercel. It never prints a secret value.
 */
import { pathToFileURL } from "node:url";

const PLACEHOLDER = /(^|_)PASTE(_|$)|^YOUR[_-]|^CHANGE[_-]?ME|^xxx+$|example\.com$/i;
const clean = (v) => (v ?? "").trim();
const unquote = (v) => (v.length > 1 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) ? v.slice(1, -1) : v);

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ production?: boolean }} [opts] production defaults to VERCEL_ENV === "production"
 * @returns {{ errors: string[]; warnings: string[]; ok: string[] }}
 */
export function checkEnv(env, opts = {}) {
  const production = opts.production ?? env.VERCEL_ENV === "production";
  const errors = [], warnings = [], ok = [];
  const bad = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);
  const good = (m) => ok.push(m);
  const get = (k) => clean(env[k]);
  const required = (k, why, test, hint) => {
    const v = get(k);
    if (!v) return bad(`${k} is missing. ${why}`), false;
    if (PLACEHOLDER.test(v)) return bad(`${k} still contains a placeholder. Replace it with the real value.`), false;
    if (test && !test(v)) return bad(`${k} does not look right. ${hint ?? ""}`.trim()), false;
    good(k);
    return true;
  };

  // --- Firebase (browser side)
  required("NEXT_PUBLIC_FIREBASE_API_KEY", "Firebase console > Project settings > Your apps (Web).", (v) => /^AIza[\w-]{20,}$/.test(v), "It should start with AIza.");
  required("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "Usually <project-id>.firebaseapp.com.", (v) => !/^https?:\/\//.test(v) && v.includes("."), "Write the domain only, without https://.");
  const pid = required("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "Firebase console > Project settings.", (v) => /^[a-z][a-z0-9-]{4,29}$/.test(v)) ? get("NEXT_PUBLIC_FIREBASE_PROJECT_ID") : "";
  required("NEXT_PUBLIC_FIREBASE_APP_ID", "Firebase console > Project settings > Your apps (Web).", (v) => /^\d+:\d+:web:[0-9a-f]+$/.test(v), "It looks like 1:1234567890:web:abcdef123456.");
  if (get("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID") && !/^\d+$/.test(get("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"))) warn("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID should be digits only.");

  // --- Firebase Admin (server side)
  required("FIREBASE_ADMIN_PROJECT_ID", "From the service-account JSON (project_id).");
  if (pid && get("FIREBASE_ADMIN_PROJECT_ID") && get("FIREBASE_ADMIN_PROJECT_ID") !== pid) bad("FIREBASE_ADMIN_PROJECT_ID and NEXT_PUBLIC_FIREBASE_PROJECT_ID are different projects. They must match.");
  required("FIREBASE_ADMIN_CLIENT_EMAIL", "From the service-account JSON (client_email).", (v) => /@[\w-]+\.iam\.gserviceaccount\.com$/.test(v), "It ends with .iam.gserviceaccount.com.");
  const rawKey = get("FIREBASE_ADMIN_PRIVATE_KEY");
  if (!rawKey) bad("FIREBASE_ADMIN_PRIVATE_KEY is missing. From the service-account JSON (private_key). `npm run vercel:env -- file.json` prints it correctly.");
  else if (PLACEHOLDER.test(rawKey)) bad("FIREBASE_ADMIN_PRIVATE_KEY still contains a placeholder.");
  else {
    const key = unquote(rawKey).replace(/\\n/g, "\n");
    if (!/-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/.test(key)) bad("FIREBASE_ADMIN_PRIVATE_KEY is not a complete private key (it must start with -----BEGIN PRIVATE KEY----- and end with -----END PRIVATE KEY-----).");
    else { good("FIREBASE_ADMIN_PRIVATE_KEY"); if (unquote(rawKey) !== rawKey) warn("FIREBASE_ADMIN_PRIVATE_KEY is wrapped in quotes. They are removed automatically, but it is cleaner without them."); }
  }

  // --- Registration protection
  const secret = get("REGISTRATION_SECRET");
  if (!secret || secret.length < 32 || PLACEHOLDER.test(secret)) {
    (production ? bad : warn)("REGISTRATION_SECRET must be a random string of at least 32 characters (run: openssl rand -hex 32). Without it public registration is switched off.");
  } else good("REGISTRATION_SECRET");
  const requireAc = get("REGISTRATION_REQUIRE_APPCHECK") === "true";
  if (requireAc && !get("NEXT_PUBLIC_APPCHECK_SITE_KEY")) bad("REGISTRATION_REQUIRE_APPCHECK=true but NEXT_PUBLIC_APPCHECK_SITE_KEY is empty: every registration would be refused.");
  else if (!get("NEXT_PUBLIC_APPCHECK_SITE_KEY")) warn("App Check is not set up. Registration is still protected by rate limits and a honeypot, but App Check is recommended (docs/SETUP.md).");
  else good("NEXT_PUBLIC_APPCHECK_SITE_KEY");

  // --- Website address
  const site = get("NEXT_PUBLIC_SITE_URL");
  if (site) {
    if (PLACEHOLDER.test(site)) bad("NEXT_PUBLIC_SITE_URL still contains a placeholder.");
    else if (production && (!/^https:\/\//.test(site) || /localhost|127\.0\.0\.1/.test(site))) bad("NEXT_PUBLIC_SITE_URL must be your real https:// address in production (it is used in the sitemap and share links).");
    else { good("NEXT_PUBLIC_SITE_URL"); if (site.endsWith("/")) warn("NEXT_PUBLIC_SITE_URL ends with a slash. It is removed automatically."); }
  } else if (get("VERCEL_PROJECT_PRODUCTION_URL")) good("NEXT_PUBLIC_SITE_URL (not set: using the Vercel address " + get("VERCEL_PROJECT_PRODUCTION_URL") + ", set it when you add a custom domain)");
  else (production ? bad : warn)("NEXT_PUBLIC_SITE_URL is not set. Set it to your public https:// address.");

  // --- Safety switches
  if (get("ADMIN_UI_PREVIEW")) (production ? bad : warn)("ADMIN_UI_PREVIEW is set. It shows the admin screens without logging in: it must NOT be set on Vercel.");

  // --- Analytics and images
  const ga = env.NEXT_PUBLIC_GA_ID;
  if (clean(ga)) {
    if (!/^G-[A-Z0-9]{4,14}$/.test(clean(ga))) bad("NEXT_PUBLIC_GA_ID is not a GA4 measurement ID (it looks like G-ABC123XYZ). Analytics stays off until it is fixed.");
    else { good("NEXT_PUBLIC_GA_ID"); if (ga !== clean(ga)) warn("NEXT_PUBLIC_GA_ID has a space around it. It is ignored automatically, but remove it."); }
  } else warn("NEXT_PUBLIC_GA_ID is not set: Google Analytics is off.");
  for (const h of get("NEXT_PUBLIC_IMAGE_HOSTS").split(",").map(clean).filter(Boolean)) if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h)) warn(`NEXT_PUBLIC_IMAGE_HOSTS contains "${h}", which is not a host name (write only the domain, e.g. res.cloudinary.com).`);

  return { errors, warnings, ok };
}

function main() {
  if (process.argv.includes("--vercel-only") && !process.env.VERCEL) return; // local builds stay quiet; run `npm run check:env` yourself
  const production = process.argv.includes("--production") || process.env.VERCEL_ENV === "production";
  const strict = process.argv.includes("--strict") || process.env.ENV_CHECK_STRICT === "1";
  if (process.env.SKIP_ENV_CHECK === "1") return console.log("[env] check skipped (SKIP_ENV_CHECK=1)");
  const { errors, warnings, ok } = checkEnv(process.env, { production });
  const where = process.env.VERCEL_ENV ? `Vercel ${process.env.VERCEL_ENV}` : production ? "production" : "local";
  console.log(`\n[env] Environment check (${where})`);
  for (const m of ok) console.log(`  ok    ${m}`);
  for (const m of warnings) console.log(`  warn  ${m}`);
  for (const m of errors) console.log(`  FAIL  ${m}`);
  console.log(`[env] ${ok.length} ok, ${warnings.length} warnings, ${errors.length} problems.\n`);
  if (errors.length && strict) { console.error("[env] Failing the build because ENV_CHECK_STRICT=1. Fix the problems above."); process.exit(1); }
  if (errors.length) console.log("[env] The build continues (site shows sample data or limited features until this is fixed). Set ENV_CHECK_STRICT=1 to fail the build instead.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
