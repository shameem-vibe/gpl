import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regression guard. Browser code only sees an environment variable when next.config.mjs lists it (this project names its
 * public settings NEXT_*, not NEXT_PUBLIC_*). A name used in src/ but missing from the list silently becomes `undefined` in the
 * browser, which is exactly how the admin login once showed "Firebase is not configured".
 */
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : []; });
const INTERNAL = new Set(["NEXT_RUNTIME", "NEXT_PHASE"]); // set by Next.js itself

describe("public environment variables", () => {
  const config = readFileSync("next.config.mjs", "utf8");
  const listed = new Set([...(/PUBLIC_ENV_NAMES = \[([^\]]*)\]/.exec(config)?.[1] ?? "").matchAll(/"(NEXT_[A-Z0-9_]+)"/g)].map((m) => m[1]!));
  const used = new Set(walk("src").flatMap((f) => [...readFileSync(f, "utf8").matchAll(/process\.env\.(NEXT_[A-Z0-9_]+)/g)].map((m) => m[1]!)).filter((n) => !INTERNAL.has(n)));

  it("lists every NEXT_* variable the code reads", () => {
    expect(used.size).toBeGreaterThan(5);
    expect([...used].filter((n) => !listed.has(n))).toEqual([]);
  });
  it("never lists a secret", () => {
    for (const n of listed) expect(n).not.toMatch(/ADMIN|SECRET|PRIVATE|PASSWORD|TOKEN/);
    expect(config).toContain("env: publicEnv");
  });
});
