import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLES, type Role } from "@/types/domain";

const h = vi.hoisted(() => ({ session: vi.fn(), calls: [] as string[] }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/services/player-categories", () => ({
  createPlayerCategory: vi.fn(async () => { h.calls.push("create"); return { id: "gold" }; }),
  updatePlayerCategory: vi.fn(async () => { h.calls.push("update"); }),
}));

import * as create from "@/app/api/admin/player-categories/route";
import * as one from "@/app/api/admin/player-categories/[id]/route";

const HOST = "gpl.test";
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method, headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const ctx = { params: Promise.resolve({ id: "gold" }) };
const SETUP: Role[] = ["superAdmin", "admin"];

beforeEach(() => { h.calls.length = 0; h.session.mockReset(); });

describe("player category API authorization", () => {
  it("rejects anonymous callers", async () => {
    as(null);
    expect((await create.POST(req("POST", { name: "Gold", basePrice: 100 }))).status).toBe(401);
    expect((await one.PATCH(req("PATCH", { basePrice: 100 }), ctx)).status).toBe(401);
    expect(h.calls).toEqual([]);
  });
  for (const role of ROLES) {
    it(`${role}: ${SETUP.includes(role) ? "can" : "cannot"} manage categories`, async () => {
      as(role);
      const a = await create.POST(req("POST", { name: "Gold", basePrice: 100 }));
      const b = await one.PATCH(req("PATCH", { basePrice: 200 }), ctx);
      if (SETUP.includes(role)) { expect([a.status, b.status]).toEqual([201, 200]); expect(h.calls).toEqual(["create", "update"]); }
      else { expect([a.status, b.status]).toEqual([403, 403]); expect(h.calls).toEqual([]); }
    });
  }
  it("rejects invalid bodies and cross-site requests before touching the service", async () => {
    as("admin");
    expect((await create.POST(req("POST", { name: "Gold", basePrice: -5 }))).status).toBe(400);
    expect((await create.POST(req("POST", { name: "Gold", basePrice: 100, role: "superAdmin" }))).status).toBe(400);
    expect((await create.POST(req("POST", { name: "Gold", basePrice: 100 }, { origin: "https://evil.example" }))).status).toBe(403);
    expect(h.calls).toEqual([]);
  });
});
