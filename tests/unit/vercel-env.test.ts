import { describe, expect, it } from "vitest";
import { checkEnv } from "../../scripts/env-check.mjs";
import { formatServiceAccount } from "../../scripts/vercel-env.mjs";
import { resolveSiteUrl } from "@/lib/env/site-url";
import { normalizePrivateKey } from "@/lib/firebase/private-key";

const KEY = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\nabc123\n-----END PRIVATE KEY-----\n";
const GOOD = {
  NEXT_PUBLIC_SITE_URL: "https://gpl.example-league.org", NEXT_PUBLIC_FIREBASE_API_KEY: "AIzaSyA1234567890abcdefghijklmnopqrstu", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "gpl-web-b84b0.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "gpl-web-b84b0", NEXT_PUBLIC_FIREBASE_APP_ID: "1:123456789012:web:abcdef0123456789", NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "123456789012",
  FIREBASE_ADMIN_PROJECT_ID: "gpl-web-b84b0", FIREBASE_ADMIN_CLIENT_EMAIL: "firebase-adminsdk-abc@gpl-web-b84b0.iam.gserviceaccount.com", FIREBASE_ADMIN_PRIVATE_KEY: KEY.replace(/\n/g, "\\n"),
  REGISTRATION_SECRET: "a".repeat(64), NEXT_PUBLIC_GA_ID: "G-C8LN5CW1XT", NEXT_PUBLIC_APPCHECK_SITE_KEY: "6Lc-site-key",
};

describe("checkEnv", () => {
  it("passes a complete production setup", () => {
    const r = checkEnv(GOOD, { production: true });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
  it("reports every missing required variable in production, without printing any value", () => {
    const r = checkEnv({}, { production: true });
    expect(r.errors.length).toBeGreaterThanOrEqual(8);
    expect(r.errors.join(" ")).toContain("FIREBASE_ADMIN_PRIVATE_KEY");
    expect(r.errors.join(" ")).toContain("REGISTRATION_SECRET");
  });
  it("flags placeholders, mismatched projects, a broken key and bad URLs", () => {
    const r = checkEnv({ ...GOOD, NEXT_PUBLIC_FIREBASE_API_KEY: "PASTE_FROM_FIREBASE_CONSOLE", FIREBASE_ADMIN_PROJECT_ID: "other-project", FIREBASE_ADMIN_PRIVATE_KEY: "not a key", NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }, { production: true });
    const t = r.errors.join("\n");
    expect(t).toMatch(/NEXT_PUBLIC_FIREBASE_API_KEY still contains a placeholder/);
    expect(t).toMatch(/different projects/);
    expect(t).toMatch(/not a complete private key/);
    expect(t).toMatch(/NEXT_PUBLIC_SITE_URL must be your real https/);
  });
  it("treats the dangerous switches as errors in production only", () => {
    expect(checkEnv({ ...GOOD, ADMIN_UI_PREVIEW: "true" }, { production: true }).errors.join()).toMatch(/ADMIN_UI_PREVIEW/);
    expect(checkEnv({ ...GOOD, ADMIN_UI_PREVIEW: "true" }, { production: false }).errors).toEqual([]);
    expect(checkEnv({ ...GOOD, REGISTRATION_REQUIRE_APPCHECK: "true", NEXT_PUBLIC_APPCHECK_SITE_KEY: "" }, { production: true }).errors.join()).toMatch(/every registration would be refused/);
    expect(checkEnv({ ...GOOD, REGISTRATION_SECRET: "short" }, { production: true }).errors.join()).toMatch(/REGISTRATION_SECRET/);
    expect(checkEnv({ ...GOOD, REGISTRATION_SECRET: "short" }, { production: false }).errors).toEqual([]);
  });
  it("accepts the Vercel address when no site URL is set, and tolerates quotes and a stray space", () => {
    const { NEXT_PUBLIC_SITE_URL: _drop, ...rest } = GOOD; void _drop;
    expect(checkEnv({ ...rest, VERCEL_PROJECT_PRODUCTION_URL: "gpl.vercel.app" }, { production: true }).errors).toEqual([]);
    const r = checkEnv({ ...GOOD, FIREBASE_ADMIN_PRIVATE_KEY: `"${KEY.replace(/\n/g, "\\n")}"`, NEXT_PUBLIC_GA_ID: " G-C8LN5CW1XT" }, { production: true });
    expect(r.errors).toEqual([]);
    expect(r.warnings.join()).toMatch(/quotes/);
    expect(r.warnings.join()).toMatch(/space/);
  });
  it("rejects a GA id that is not GA4", () => expect(checkEnv({ ...GOOD, NEXT_PUBLIC_GA_ID: "UA-1234-1" }, { production: true }).errors.join()).toMatch(/GA4/));
});

describe("resolveSiteUrl", () => {
  it("prefers the explicit address, then Vercel's, then localhost, and drops trailing slashes", () => {
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://gpl.org/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://gpl.org");
    expect(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "gpl.vercel.app" })).toBe("https://gpl.vercel.app");
    expect(resolveSiteUrl({})).toBe("http://localhost:3000");
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "  " })).toBe("http://localhost:3000");
  });
});

describe("normalizePrivateKey", () => {
  it("accepts escaped newlines, real newlines and accidental quotes", () => {
    const pem = (v: string | undefined) => v?.trim();
    expect(pem(normalizePrivateKey(KEY.replace(/\n/g, "\\n")))).toBe(KEY.trim());
    expect(pem(normalizePrivateKey(KEY))).toBe(KEY.trim());
    expect(pem(normalizePrivateKey(`"${KEY.replace(/\n/g, "\\n")}"`))).toBe(KEY.trim());
    expect(normalizePrivateKey(undefined)).toBeUndefined();
  });
});

describe("formatServiceAccount", () => {
  it("prints the three variables with the key on one line", () => {
    const out = formatServiceAccount({ project_id: "gpl-web-b84b0", client_email: "a@gpl-web-b84b0.iam.gserviceaccount.com", private_key: KEY });
    const lines = out.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe(`FIREBASE_ADMIN_PRIVATE_KEY=${KEY.trim().replace(/\n/g, "\\n")}`);
    expect(normalizePrivateKey(lines[2]!.replace("FIREBASE_ADMIN_PRIVATE_KEY=", ""))?.trim()).toBe(KEY.trim());
  });
  it("refuses an incomplete file with a clear message", () => {
    expect(() => formatServiceAccount({ project_id: "x" })).toThrow(/client_email, private_key/);
  });
});
