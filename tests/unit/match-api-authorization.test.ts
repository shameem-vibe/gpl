import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types/domain";

const h = vi.hoisted(() => ({ session: vi.fn(), revalidateTag: vi.fn(), calls: [] as string[] }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: h.revalidateTag, unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/services/matches", () => {
  const f = (n: string) => vi.fn(async () => { h.calls.push(n); return { id: "m1" }; });
  return { createMatch: f("create"), updateMatch: f("update"), changeMatchStatus: f("status"), setLineup: f("lineup"), setToss: f("toss"), startMatch: f("start") };
});
vi.mock("@/lib/services/scoring", () => {
  const f = (n: string) => vi.fn(async () => { h.calls.push(n); return { seq: 1, duplicate: false }; });
  return { submitScore: f("score"), undoLastBall: f("undo"), finalizeMatch: f("finalize"), reopenMatch: f("reopen"), addCommentary: f("commentary"), verifyScorecard: f("verify") };
});

import * as create from "@/app/api/admin/matches/route";
import * as one from "@/app/api/admin/matches/[id]/route";
import * as status from "@/app/api/admin/matches/[id]/status/route";
import * as start from "@/app/api/admin/matches/[id]/start/route";
import * as lineup from "@/app/api/admin/matches/[id]/lineup/route";
import * as toss from "@/app/api/admin/matches/[id]/toss/route";
import * as score from "@/app/api/admin/matches/[id]/score/route";
import * as undo from "@/app/api/admin/matches/[id]/undo/route";
import * as finalize from "@/app/api/admin/matches/[id]/finalize/route";
import * as reopen from "@/app/api/admin/matches/[id]/reopen/route";
import * as commentary from "@/app/api/admin/matches/[id]/commentary/route";
import * as verify from "@/app/api/admin/matches/[id]/verify/route";

const HOST = "gpl.test";
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method, headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const KEY = "k".repeat(24);

type Handler = (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>;
interface Route { name: string; call: Handler; body: unknown; roles: Role[]; method: string }
const ctx = (id = "m1") => ({ params: Promise.resolve({ id }) });
const ADMINS: Role[] = ["superAdmin", "admin"];
const ROUTES: Route[] = [
  { name: "create", method: "POST", call: ((r: Request) => create.POST(r)) as Handler, roles: ADMINS,
    body: { tournamentId: "cup", teamAId: "a", teamBId: "b", startsAt: "2026-12-05T09:00", venue: "Ground" } },
  { name: "update", method: "PATCH", call: one.PATCH, roles: ADMINS, body: { venue: "New ground" } },
  { name: "status", method: "POST", call: status.POST, roles: ADMINS, body: { action: "postpone", reason: "Rain" } },
  { name: "start", method: "POST", call: start.POST, roles: ["superAdmin", "admin", "scorer"], body: {} },
  { name: "lineup", method: "PUT", call: lineup.PUT, roles: ADMINS, body: { teamId: "a", xi: ["p1"], captainId: "p1", wicketkeeperId: "p1" } },
  { name: "toss", method: "PUT", call: toss.PUT, roles: ADMINS, body: { winnerTeamId: "a", decision: "bat" } },
  { name: "score", method: "POST", call: score.POST, roles: ["superAdmin", "admin", "scorer"], body: { idempotencyKey: KEY, expectedSeq: 0, event: { kind: "penalty", runs: 5 } } },
  { name: "undo", method: "POST", call: undo.POST, roles: ["superAdmin", "admin", "scorer"], body: { idempotencyKey: KEY, expectedSeq: 3, reason: "wrong runs" } },
  { name: "finalize", method: "POST", call: finalize.POST, roles: ADMINS, body: {} },
  { name: "reopen", method: "POST", call: reopen.POST, roles: ADMINS, body: { reason: "Scoring error" } },
  { name: "commentary", method: "POST", call: commentary.POST, roles: ["superAdmin", "admin", "scorer", "editor"], body: { text: "Great shot" } },
  { name: "verify", method: "POST", call: verify.POST, roles: ADMINS, body: {} },
];
const ALL: Role[] = ["superAdmin", "admin", "scorer", "editor", "auctionManager"];

beforeEach(() => { vi.clearAllMocks(); h.calls.length = 0; });

describe("match API: create accepts the exact body the browser sends", () => {
  it("a transformed (ISO with milliseconds) start time is not rejected", async () => {
    as("admin");
    const res = await create.POST(req("POST", { tournamentId: "cup", teamAId: "a", teamBId: "b", startsAt: "2026-12-05T03:00:00.000Z", venue: "Ground" }));
    expect(res.status).toBe(201);
  });
});

describe("match API: role matrix", () => {
  for (const r of ROUTES) {
    for (const role of ALL) {
      const ok = r.roles.includes(role);
      it(`${r.name}: ${role} is ${ok ? "allowed" : "denied"}`, async () => {
        as(role);
        const res = await r.call(req(r.method, r.body), ctx());
        expect(res.status).toBe(ok ? (r.name === "create" || r.name === "commentary" ? 201 : 200) : 403);
        expect(h.calls.length).toBe(ok ? 1 : 0);
      });
    }
  }
});

describe("match API: common protections", () => {
  for (const r of ROUTES) {
    it(`${r.name}: anonymous 401, cross-origin 403, preview 403, no service call`, async () => {
      as(null);
      expect((await r.call(req(r.method, r.body), ctx())).status).toBe(401);
      as("superAdmin");
      expect((await r.call(req(r.method, r.body, { origin: "https://evil.test" }), ctx())).status).toBe(403);
      h.session.mockResolvedValue({ uid: "preview", email: "p@x", role: "superAdmin", preview: true });
      expect((await r.call(req(r.method, r.body), ctx())).status).toBe(403);
      expect(h.calls).toHaveLength(0);
    });
  }
  it("rejects a malformed match id before any work", async () => {
    as("superAdmin");
    for (const r of ROUTES.filter((x) => x.name !== "create")) expect((await r.call(req(r.method, r.body), ctx("../etc"))).status).toBe(400);
    expect(h.calls).toHaveLength(0);
  });
  it("rejects unknown or forged body fields", async () => {
    as("superAdmin");
    expect((await create.POST(req("POST", { ...(ROUTES[0]!.body as object), scorerRole: "admin" }))).status).toBe(400);
    expect((await one.PATCH(req("PATCH", { status: "completed" }), ctx())).status).toBe(400); // status is not editable here
    expect((await one.PATCH(req("PATCH", { finalized: true }), ctx())).status).toBe(400);
    expect((await score.POST(req("POST", { idempotencyKey: KEY, expectedSeq: 0, event: { kind: "penalty", runs: 5 }, role: "superAdmin" }), ctx())).status).toBe(400);
    expect((await finalize.POST(req("POST", { outcome: "win" }), ctx())).status).toBe(400);
    expect(h.calls).toHaveLength(0);
  });
  it("validates scoring events at the edge: unknown kinds, absurd runs and weak idempotency keys", async () => {
    as("scorer");
    const bad = (b: unknown) => score.POST(req("POST", b), ctx());
    expect((await bad({ idempotencyKey: KEY, expectedSeq: 0, event: { kind: "explode" } })).status).toBe(400);
    expect((await bad({ idempotencyKey: KEY, expectedSeq: 0, event: { kind: "delivery", extra: null, runs: 99 } })).status).toBe(400);
    expect((await bad({ idempotencyKey: "short", expectedSeq: 0, event: { kind: "penalty", runs: 5 } })).status).toBe(400);
    expect((await bad({ idempotencyKey: KEY, expectedSeq: -1, event: { kind: "penalty", runs: 5 } })).status).toBe(400);
    expect((await bad({ idempotencyKey: "has spaces and / slash!!", expectedSeq: 0, event: { kind: "penalty", runs: 5 } })).status).toBe(400);
    expect(h.calls).toHaveLength(0);
  });
  it("invalidates public caches for management actions but NOT for per-ball scoring", async () => {
    as("superAdmin");
    await score.POST(req("POST", ROUTES.find((x) => x.name === "score")!.body), ctx());
    await undo.POST(req("POST", ROUTES.find((x) => x.name === "undo")!.body), ctx());
    await commentary.POST(req("POST", { text: "Nice one" }), ctx());
    expect(h.revalidateTag).not.toHaveBeenCalled();
    await finalize.POST(req("POST", {}), ctx());
    expect(h.revalidateTag).toHaveBeenCalledWith("league");
  });
});
