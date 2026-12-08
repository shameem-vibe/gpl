import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLES, type Role } from "@/types/domain";

const h = vi.hoisted(() => ({ session: vi.fn(), calls: [] as unknown[] }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/services/match-awards", () => ({ setMatchAwards: vi.fn(async (...a: unknown[]) => { h.calls.push(a); return { manOfTheMatch: null, mvp: null, note: "", updatedAt: null }; }) }));

import * as awards from "@/app/api/admin/matches/[id]/awards/route";

const HOST = "gpl.test";
const req = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method: "POST", headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const ctx = (id = "m1") => ({ params: Promise.resolve({ id }) });
const ok = { manOfTheMatchId: "p1", mvpId: "p2", note: "Great knock" };
beforeEach(() => { h.calls.length = 0; h.session.mockReset(); });

describe("POST /api/admin/matches/[id]/awards", () => {
  it("rejects anonymous callers", async () => { as(null); expect((await awards.POST(req(ok), ctx())).status).toBe(401); expect(h.calls).toEqual([]); });
  it.each(ROLES)("role %s", async (role) => {
    as(role);
    const res = await awards.POST(req(ok), ctx());
    const allowed = role === "superAdmin" || role === "admin";
    expect(res.status).toBe(allowed ? 200 : 403);
    expect(h.calls.length).toBe(allowed ? 1 : 0);
  });
  it("blocks cross-origin requests", async () => { as("admin"); expect((await awards.POST(req(ok, { origin: "https://evil.example" }), ctx())).status).toBe(403); expect(h.calls).toEqual([]); });
  it("validates the match id and the body strictly", async () => {
    as("admin");
    expect((await awards.POST(req(ok), ctx("../x"))).status).toBe(400);
    expect((await awards.POST(req({ ...ok, extra: 1 }), ctx())).status).toBe(400);
    expect((await awards.POST(req({ manOfTheMatchId: "p1" }), ctx())).status).toBe(400);
    expect((await awards.POST(req({ ...ok, note: "x".repeat(301) }), ctx())).status).toBe(400);
    expect((await awards.POST(req({ ...ok, manOfTheMatchId: 5 }), ctx())).status).toBe(400);
    expect(h.calls).toEqual([]);
  });
  it("accepts clearing both awards", async () => {
    as("superAdmin");
    expect((await awards.POST(req({ manOfTheMatchId: null, mvpId: null }), ctx())).status).toBe(200);
  });
});
