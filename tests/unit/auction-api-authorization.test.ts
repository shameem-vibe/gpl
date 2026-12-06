import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLES, type Role } from "@/types/domain";

const h = vi.hoisted(() => ({ session: vi.fn(), calls: [] as string[] }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/services/auctions", () => {
  const f = (n: string) => vi.fn(async () => { h.calls.push(n); return { id: "a1", added: [], skipped: [] }; });
  return { createAuction: f("create"), updateAuction: f("update"), changeAuctionStatus: f("status"), addAuctionTeam: f("addTeam"), setTeamPurse: f("setPurse"), removeAuctionTeam: f("removeTeam"), adjustPurse: f("adjust"), addPoolPlayers: f("addPlayers"), updatePoolPlayer: f("updatePlayer"), removePoolPlayer: f("removePlayer") };
});
vi.mock("@/lib/services/bidding", () => {
  const f = (n: string) => vi.fn(async () => { h.calls.push(n); return { ok: true }; });
  return { controlAuction: f("control"), selectLot: f("select"), openBidding: f("open"), placeBid: f("bid"), sellLot: f("sell"), undoSale: f("undoSale"), markUnsold: f("unsold"), cancelRound: f("cancel"), reopenUnsold: f("reopen") };
});
vi.mock("@/lib/repositories/auction-views", () => ({
  getAdminState: vi.fn(async () => ({ auction: { id: "a1" }, teams: [], players: [] })), getEventSeq: vi.fn(async () => 7),
  getAuctionExport: vi.fn(async () => ({ filename: "x.csv", csv: "a,b" })), getEligibleCandidates: vi.fn(async () => []),
}));
vi.mock("@/lib/repositories/auctions", () => ({ getAuction: vi.fn(async () => ({ id: "a1", seasonId: "s1" })), listAuctionPlayers: vi.fn(async () => []) }));

import * as create from "@/app/api/admin/auctions/route";
import * as one from "@/app/api/admin/auctions/[id]/route";
import * as status from "@/app/api/admin/auctions/[id]/status/route";
import * as control from "@/app/api/admin/auctions/[id]/control/route";
import * as teams from "@/app/api/admin/auctions/[id]/teams/route";
import * as team from "@/app/api/admin/auctions/[id]/teams/[teamId]/route";
import * as purse from "@/app/api/admin/auctions/[id]/teams/[teamId]/purse/route";
import * as players from "@/app/api/admin/auctions/[id]/players/route";
import * as player from "@/app/api/admin/auctions/[id]/players/[playerId]/route";
import * as select from "@/app/api/admin/auctions/[id]/live/select/route";
import * as open from "@/app/api/admin/auctions/[id]/live/open/route";
import * as bid from "@/app/api/admin/auctions/[id]/live/bid/route";
import * as sell from "@/app/api/admin/auctions/[id]/live/sell/route";
import * as unsold from "@/app/api/admin/auctions/[id]/live/unsold/route";
import * as cancel from "@/app/api/admin/auctions/[id]/live/cancel/route";
import * as reopen from "@/app/api/admin/auctions/[id]/live/reopen/route";
import * as undoSale from "@/app/api/admin/auctions/[id]/live/undo-sale/route";
import * as candidates from "@/app/api/admin/auctions/[id]/candidates/route";
import * as state from "@/app/api/admin/auctions/[id]/state/route";
import * as exp from "@/app/api/admin/auctions/[id]/export/route";

const HOST = "gpl.test";
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method, headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const ctx = { params: Promise.resolve({ id: "a1", teamId: "t1", playerId: "p1" }) };
const KEY = "k".repeat(24);

const SETUP: Role[] = ["superAdmin", "admin"], MANAGE: Role[] = ["superAdmin", "auctionManager"], READ: Role[] = ["superAdmin", "admin", "auctionManager"];
type Call = (r: Request, c: typeof ctx) => Promise<Response>;
const ROUTES: { name: string; call: Call; method: string; body?: unknown; roles: Role[]; ok: number }[] = [
  { name: "create", call: ((r: Request) => create.POST(r)) as Call, method: "POST", body: { name: "GPL Auction", seasonId: "s1" }, roles: SETUP, ok: 201 },
  { name: "update", call: one.PATCH as Call, method: "PATCH", body: { venue: "Ground" }, roles: SETUP, ok: 200 },
  { name: "status", call: status.POST as Call, method: "POST", body: { to: "ready" }, roles: SETUP, ok: 200 },
  { name: "control", call: control.POST as Call, method: "POST", body: { action: "start" }, roles: MANAGE, ok: 200 },
  { name: "add team", call: teams.POST as Call, method: "POST", body: { teamId: "t1" }, roles: SETUP, ok: 201 },
  { name: "set purse", call: team.PATCH as Call, method: "PATCH", body: { initialPurse: 50000 }, roles: SETUP, ok: 200 },
  { name: "remove team", call: team.DELETE as Call, method: "DELETE", body: {}, roles: SETUP, ok: 200 },
  { name: "adjust purse", call: purse.POST as Call, method: "POST", body: { delta: 1000, reason: "Top-up from sponsor" }, roles: SETUP, ok: 200 },
  { name: "add players", call: players.POST as Call, method: "POST", body: { playerIds: ["p1"] }, roles: SETUP, ok: 201 },
  { name: "update player", call: player.PATCH as Call, method: "PATCH", body: { priority: true }, roles: SETUP, ok: 200 },
  { name: "remove player", call: player.DELETE as Call, method: "DELETE", body: {}, roles: SETUP, ok: 200 },
  { name: "select lot", call: select.POST as Call, method: "POST", body: { playerId: "p1" }, roles: MANAGE, ok: 200 },
  { name: "open bidding", call: open.POST as Call, method: "POST", body: { playerId: "p1", round: 1 }, roles: MANAGE, ok: 200 },
  { name: "bid", call: bid.POST as Call, method: "POST", body: { playerId: "p1", round: 1, teamId: "t1", amount: 5000, requestKey: KEY }, roles: MANAGE, ok: 200 },
  { name: "sell", call: sell.POST as Call, method: "POST", body: { playerId: "p1", round: 1, expectedBidCount: 1, teamId: "t1", amount: 5000 }, roles: MANAGE, ok: 200 },
  { name: "unsold", call: unsold.POST as Call, method: "POST", body: { playerId: "p1", round: 1 }, roles: MANAGE, ok: 200 },
  { name: "cancel round", call: cancel.POST as Call, method: "POST", body: { playerId: "p1", round: 1, reason: "Wrong player" }, roles: MANAGE, ok: 200 },
  { name: "undo sale", call: undoSale.POST as Call, method: "POST", body: { playerId: "p1", round: 1, reason: "Sold to the wrong team" }, roles: MANAGE, ok: 200 },
  { name: "reopen", call: reopen.POST as Call, method: "POST", body: { playerId: "p1" }, roles: MANAGE, ok: 200 },
  { name: "candidates", call: candidates.GET as Call, method: "GET", roles: SETUP, ok: 200 },
  { name: "state", call: state.GET as Call, method: "GET", roles: READ, ok: 200 },
  { name: "export", call: exp.GET as Call, method: "GET", roles: READ, ok: 200 },
];

beforeEach(() => { h.calls.length = 0; h.session.mockReset(); });

describe.each(ROUTES)("auction route: $name", (r) => {
  it("rejects anonymous callers without running anything", async () => {
    as(null);
    expect((await r.call(req(r.method, r.body), ctx)).status).toBe(401);
    expect(h.calls).toEqual([]);
  });
  it.each(ROLES)("role %s", async (role) => {
    as(role);
    const res = await r.call(req(r.method, r.body), ctx);
    expect(res.status).toBe(r.roles.includes(role) ? r.ok : 403);
    expect(h.calls.length > 0 || r.method === "GET").toBe(r.roles.includes(role) || r.method === "GET" ? true : false);
    if (!r.roles.includes(role)) expect(h.calls).toEqual([]);
  });
  if (r.method !== "GET") {
    it("blocks cross-origin requests", async () => {
      as("superAdmin");
      expect((await r.call(req(r.method, r.body, { origin: "https://evil.example" }), ctx)).status).toBe(403);
      expect(h.calls).toEqual([]);
    });
  }
  it("rejects a malformed id before doing any work", async (ctxt) => {
    if (r.name === "create") return ctxt.skip();
    as("superAdmin");
    const bad = { params: Promise.resolve({ id: "../etc", teamId: "t1", playerId: "p1" }) };
    expect((await r.call(req(r.method, r.body), bad)).status).toBe(400);
  });
});

describe("input validation", () => {
  it("rejects unknown fields, bad amounts and weak request keys", async () => {
    as("superAdmin");
    const b = { playerId: "p1", round: 1, teamId: "t1", amount: 5000, requestKey: KEY };
    expect((await bid.POST(req("POST", { ...b, role: "superAdmin" }), ctx)).status).toBe(400);
    expect((await bid.POST(req("POST", { ...b, amount: -5 }), ctx)).status).toBe(400);
    expect((await bid.POST(req("POST", { ...b, amount: 10.5 }), ctx)).status).toBe(400);
    expect((await bid.POST(req("POST", { ...b, amount: "5000" }), ctx)).status).toBe(400);
    expect((await bid.POST(req("POST", { ...b, requestKey: "short" }), ctx)).status).toBe(400);
    expect(h.calls).toEqual([]);
  });
  it("requires a reason for purse adjustments and rejects zero", async () => {
    as("admin");
    expect((await purse.POST(req("POST", { delta: 500, reason: "" }), ctx)).status).toBe(400);
    expect((await purse.POST(req("POST", { delta: 0, reason: "No change at all" }), ctx)).status).toBe(400);
    expect((await purse.POST(req("POST", { delta: 500 }), ctx)).status).toBe(400);
  });
  it("does not let a client choose its own role or status through the create route", async () => {
    as("admin");
    expect((await create.POST(req("POST", { name: "GPL Auction", seasonId: "s1", status: "live" }))).status).toBe(400);
    expect((await status.POST(req("POST", { to: "live" }), ctx)).status).toBe(400);
  });
  it("serves the pulse without reading the whole pool when nothing changed", async () => {
    as("auctionManager");
    const res = await state.GET(new Request(`https://${HOST}/api/x?since=7`, { headers: { host: HOST } }), ctx);
    expect(await res.json()).toEqual({ unchanged: true, eventSeq: 7 });
  });
  it("returns CSV with a safe content type", async () => {
    as("admin");
    const res = await exp.GET(new Request(`https://${HOST}/api/x?report=teams`, { headers: { host: HOST } }), ctx);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await exp.GET(new Request(`https://${HOST}/api/x?report=../../etc`, { headers: { host: HOST } }), ctx)).status).toBe(400);
  });
});
