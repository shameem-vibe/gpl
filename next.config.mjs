const isProd = process.env.NODE_ENV === "production";

// Images are links to pictures hosted elsewhere (no Firebase Storage). By default any https image host is allowed in
// img-src. Set NEXT_IMAGE_HOSTS="res.cloudinary.com,i.imgur.com" to restrict images to those hosts (the same list
// is enforced when a link is saved, see src/lib/validation/image-url.ts).
const imageHosts = (process.env.NEXT_IMAGE_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
const imgSrc = imageHosts.length ? imageHosts.map((h) => `https://${h} https://*.${h}`).join(" ") : "https:";

// Google Analytics (optional). The policy is only widened when NEXT_GA_ID is set, so a site without analytics keeps the strict one.
const ga = /^G-[A-Z0-9]{4,14}$/.test((process.env.NEXT_GA_ID ?? "").trim());
const gaScript = ga ? " https://www.googletagmanager.com" : "";
const gaConnect = ga ? " https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com" : "";
const gaImg = ga ? " https://*.google-analytics.com https://*.googletagmanager.com" : "";

// NOTE: 'unsafe-inline' for scripts is required until we add nonce-based CSP (tracked in docs/SECURITY.md).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isProd ? "" : "'unsafe-eval'"} https://www.google.com https://www.gstatic.com https://apis.google.com${gaScript}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: https://i.ytimg.com ${imgSrc}${gaImg}`,
  "font-src 'self' data:",
  `connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com${gaConnect}`,
  "frame-src https://www.youtube-nocookie.com https://www.google.com https://recaptcha.google.com https://*.firebaseapp.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// The browser can only read environment variables that Next.js is told to put into the page code. Next does that on its own
// for names starting with NEXT_PUBLIC_, but this project names its public settings NEXT_* (for example
// NEXT_FIREBASE_API_KEY), so they are listed here. Without this the admin login says "Firebase is not configured".
// Only these public identifiers are listed; secrets (FIREBASE_ADMIN_*, REGISTRATION_SECRET) must never be added here.
// Values are read when the site is built, so after changing one in Vercel you must Redeploy.
const PUBLIC_ENV_NAMES = [
  "NEXT_SITE_URL", "NEXT_FIREBASE_API_KEY", "NEXT_FIREBASE_AUTH_DOMAIN", "NEXT_FIREBASE_PROJECT_ID", "NEXT_FIREBASE_APP_ID",
  "NEXT_FIREBASE_STORAGE_BUCKET", "NEXT_FIREBASE_MESSAGING_SENDER_ID", "NEXT_APPCHECK_SITE_KEY", "NEXT_IMAGE_HOSTS", "NEXT_GA_ID",
];
const publicEnv = Object.fromEntries(PUBLIC_ENV_NAMES.map((k) => [k, (process.env[k] ?? "").trim()]).filter(([, v]) => v !== ""));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: publicEnv,
  poweredByHeader: false,
  images: { remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }] },
  async redirects() {
    return [
      { source: "/register", destination: "/register-player", permanent: true },
      // The Phase 1 menu pointed at /admin/auction; the module lives at /admin/auctions.
      { source: "/admin/auction", destination: "/admin/auctions", permanent: true },
    ];
  },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }];
  },
};
export default nextConfig;