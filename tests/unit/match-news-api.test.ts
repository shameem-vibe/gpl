import { beforeEach, describe, expect, it, vi } from "vitest";
import { can } from "@/domain/permissions";
import { ROLES, type Role } from "@/types/domain";

const h = vi.hoisted(() => ({ session: vi.fn(), calls: [] as string[] }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/services/match-news", () => ({ postMatchNews: vi.fn(async () => { h.calls.push("news"); return { id: "match-m1", created: true }; }), matchNewsId: (id: string) => `match-${id}` }));
vi.mock("@/lib/services/settings", () => ({ updateSiteSettings: vi.fn(async () => { h.calls.push("settings"); }) }));

import * as news from "@/app/api/admin/matches/[id]/news/route";
import * as settings from "@/app/api/admin/settings/route";

const HOST = "gpl.test";
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method, headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const ctx = { params: Promise.resolve({ id: "m1" }) };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]).toString("base64");
const newsBody = { title: "শিরোনাম", excerpt: "সারাংশ", body: "লেখা", status: "published", image: JPEG };

beforeEach(() => { h.calls.length = 0; h.session.mockReset(); });

describe("match news and settings API authorization", () => {
  it("rejects anonymous callers", async () => {
    as(null);
    expect((await news.POST(req("POST", newsBody), ctx)).status).toBe(401);
    expect((await settings.PATCH(req("PATCH", { tagline: "x" }))).status).toBe(401);
    expect(h.calls).toEqual([]);
  });
  for (const role of ROLES) {
    it(`${role}: news ${can(role, "content:manage") ? "allowed" : "denied"}, settings ${can(role, "settings:manage") ? "allowed" : "denied"}`, async () => {
      as(role);
      expect((await news.POST(req("POST", newsBody), ctx)).status).toBe(can(role, "content:manage") ? 201 : 403);
      expect((await settings.PATCH(req("PATCH", { tagline: "x" }))).status).toBe(can(role, "settings:manage") ? 200 : 403);
    });
  }
  it("rejects bad bodies and cross-site requests before the service runs", async () => {
    as("superAdmin");
    expect((await news.POST(req("POST", { ...newsBody, image: "aGVsbG8=".repeat(30) }), ctx)).status).toBe(400);
    expect((await news.POST(req("POST", newsBody, { origin: "https://evil.example" }), ctx)).status).toBe(403);
    expect((await settings.PATCH(req("PATCH", { facebookUrl: "javascript:alert(1)" }))).status).toBe(400);
    expect(h.calls).toEqual([]);
  });
});
