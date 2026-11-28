import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types/domain";

const m = vi.hoisted(() => {
  const fn = () => vi.fn(async () => ({ id: "new-id" }));
  return {
    getCurrentAdmin: vi.fn(), revalidateTag: vi.fn(),
    svc: {
      createSeason: fn(), updateSeason: fn(), changeSeasonStatus: fn(), setCurrentSeason: fn(),
      createTournament: fn(), updateTournament: fn(), setTournamentTeams: fn(),
      createTeam: fn(), updateTeam: fn(), registerTeamInSeason: fn(), updateSeasonTeamOwner: fn(), withdrawTeamFromSeason: fn(), setCaptains: fn(),
      createPlayer: fn(), updatePlayer: fn(), enrollPlayerInSeason: fn(), updateSeasonPlayer: fn(), applySquadChange: fn(),
      attachImage: fn(), removeImage: fn(), firebaseImageStore: vi.fn(() => ({})),
    },
  };
});
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => m.getCurrentAdmin(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: m.revalidateTag }));
vi.mock("@/lib/firebase/admin", () => ({ isStorageConfigured: () => true, storageBucketName: () => "b" }));
vi.mock("@/lib/services/seasons", () => m.svc);
vi.mock("@/lib/services/tournaments", () => m.svc);
vi.mock("@/lib/services/teams", () => m.svc);
vi.mock("@/lib/services/players", () => m.svc);
vi.mock("@/lib/services/squads", () => m.svc);
vi.mock("@/lib/services/uploads", () => m.svc);

import * as seasons from "@/app/api/admin/seasons/route";
import * as season from "@/app/api/admin/seasons/[id]/route";
import * as seasonStatus from "@/app/api/admin/seasons/[id]/status/route";
import * as seasonCurrent from "@/app/api/admin/seasons/[id]/current/route";
import * as seasonTeams from "@/app/api/admin/seasons/[id]/teams/route";
import * as seasonTeam from "@/app/api/admin/seasons/[id]/teams/[teamId]/route";
import * as captains from "@/app/api/admin/seasons/[id]/teams/[teamId]/captains/route";
import * as seasonPlayers from "@/app/api/admin/seasons/[id]/players/route";
import * as seasonPlayer from "@/app/api/admin/seasons/[id]/players/[playerId]/route";
import * as squad from "@/app/api/admin/seasons/[id]/squad/route";
import * as tournaments from "@/app/api/admin/tournaments/route";
import * as tournament from "@/app/api/admin/tournaments/[id]/route";
import * as tournamentTeams from "@/app/api/admin/tournaments/[id]/teams/route";
import * as teams from "@/app/api/admin/teams/route";
import * as team from "@/app/api/admin/teams/[id]/route";
import * as players from "@/app/api/admin/players/route";
import * as player from "@/app/api/admin/players/[id]/route";
import * as uploads from "@/app/api/admin/uploads/route";
import { __resetRateLimit } from "@/lib/security/rate-limit";
import { playerInput, seasonInput, teamInput } from "../helpers/league-env";

const HOST = "gpl.test";
const ctx = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });
const as = (role: Role | null, extra = {}) =>
  m.getCurrentAdmin.mockResolvedValue(role ? { uid: "actor", email: "a@b.co", displayName: "A", role, ...extra } : null);
const mk = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method, headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

type Case = { name: string; call: (r: Request) => Promise<Response>; method: string; body: unknown; allowed: Role[]; service: keyof typeof m.svc };
const WRITERS: Role[] = ["superAdmin", "admin"];
const params1 = ctx({ id: "season-1" });
const params2 = ctx({ id: "season-1", teamId: "team-1" });
const params3 = ctx({ id: "season-1", playerId: "player-1" });
const tournamentBody = { seasonId: "season-1", name: "Cup", format: "round_robin", numberOfTeams: 4, oversPerInnings: 10 };

const cases: Case[] = [
  { name: "POST seasons", call: (r) => seasons.POST(r), method: "POST", body: seasonInput, allowed: WRITERS, service: "createSeason" },
  { name: "PATCH season", call: (r) => season.PATCH(r, params1), method: "PATCH", body: { description: "x" }, allowed: WRITERS, service: "updateSeason" },
  { name: "POST season status", call: (r) => seasonStatus.POST(r, params1), method: "POST", body: { action: "archive" }, allowed: WRITERS, service: "changeSeasonStatus" },
  { name: "POST season current", call: (r) => seasonCurrent.POST(r, params1), method: "POST", body: {}, allowed: WRITERS, service: "setCurrentSeason" },
  { name: "POST season team", call: (r) => seasonTeams.POST(r, params1), method: "POST", body: { teamId: "team-1" }, allowed: WRITERS, service: "registerTeamInSeason" },
  { name: "PATCH season team", call: (r) => seasonTeam.PATCH(r, params2), method: "PATCH", body: { ownerName: "Z" }, allowed: WRITERS, service: "updateSeasonTeamOwner" },
  { name: "PUT captains", call: (r) => captains.PUT(r, params2), method: "PUT", body: { captainPlayerId: null, viceCaptainPlayerId: null }, allowed: WRITERS, service: "setCaptains" },
  { name: "POST season player", call: (r) => seasonPlayers.POST(r, params1), method: "POST", body: { playerId: "player-1" }, allowed: WRITERS, service: "enrollPlayerInSeason" },
  { name: "PATCH season player", call: (r) => seasonPlayer.PATCH(r, params3), method: "PATCH", body: { jerseyNumber: 5 }, allowed: WRITERS, service: "updateSeasonPlayer" },
  { name: "POST squad", call: (r) => squad.POST(r, params1), method: "POST", body: { action: "remove", playerId: "player-1" }, allowed: WRITERS, service: "applySquadChange" },
  { name: "POST tournaments", call: (r) => tournaments.POST(r), method: "POST", body: tournamentBody, allowed: WRITERS, service: "createTournament" },
  { name: "PATCH tournament", call: (r) => tournament.PATCH(r, params1), method: "PATCH", body: { name: "New" }, allowed: WRITERS, service: "updateTournament" },
  { name: "PUT tournament teams", call: (r) => tournamentTeams.PUT(r, params1), method: "PUT", body: { teamIds: ["team-1"] }, allowed: WRITERS, service: "setTournamentTeams" },
  { name: "POST teams", call: (r) => teams.POST(r), method: "POST", body: teamInput, allowed: WRITERS, service: "createTeam" },
  { name: "PATCH team", call: (r) => team.PATCH(r, params1), method: "PATCH", body: { status: "inactive" }, allowed: WRITERS, service: "updateTeam" },
  { name: "POST players", call: (r) => players.POST(r), method: "POST", body: { ...playerInput, email: "" }, allowed: WRITERS, service: "createPlayer" },
  { name: "PATCH player", call: (r) => player.PATCH(r, params1), method: "PATCH", body: { village: "Dhaka" }, allowed: WRITERS, service: "updatePlayer" },
];
const ROLES_ALL: Role[] = ["superAdmin", "admin", "scorer", "editor", "auctionManager"];

beforeEach(() => { vi.clearAllMocks(); __resetRateLimit(); });

describe.each(cases)("$name", (c) => {
  it("401 without a session", async () => {
    as(null);
    expect((await c.call(mk(c.method, c.body))).status).toBe(401);
    expect(m.svc[c.service]).not.toHaveBeenCalled();
  });
  for (const role of ROLES_ALL) {
    const allowed = c.allowed.includes(role);
    it(`${allowed ? "succeeds" : "403"} for ${role}`, async () => {
      as(role);
      const res = await c.call(mk(c.method, c.body));
      expect(res.status).toBe(allowed ? (c.method === "POST" && !c.name.includes("status") && !c.name.includes("current") && !c.name.includes("squad") ? 201 : 200) : 403);
      expect(m.svc[c.service]).toHaveBeenCalledTimes(allowed ? 1 : 0);
      if (allowed) expect(m.revalidateTag).toHaveBeenCalledWith("league");
      else expect(m.revalidateTag).not.toHaveBeenCalled();
    });
  }
  it("403 in UI-preview mode and for cross-origin requests", async () => {
    as("superAdmin", { preview: true });
    expect((await c.call(mk(c.method, c.body))).status).toBe(403);
    as("superAdmin");
    expect((await c.call(mk(c.method, c.body, { origin: "https://evil.com" }))).status).toBe(403);
    expect(m.svc[c.service]).not.toHaveBeenCalled();
  });
  it("400 on a malformed body and never reaches the service", async () => {
    as("superAdmin");
    const bad = c.body && typeof c.body === "object" && Object.keys(c.body).length ? { ...(c.body as object), unexpected: 1 } : { unexpected: 1 };
    expect((await c.call(mk(c.method, bad))).status).toBe(400);
    expect(m.svc[c.service]).not.toHaveBeenCalled();
  });
});

describe("path ids", () => {
  it("rejects path-traversal style ids before any work", async () => {
    as("superAdmin");
    expect((await season.PATCH(mk("PATCH", { description: "x" }), ctx({ id: "../etc" }))).status).toBe(400);
    expect((await squad.POST(mk("POST", { action: "remove", playerId: "p1" }), ctx({ id: "A B" }))).status).toBe(400);
    expect(m.svc.updateSeason).not.toHaveBeenCalled();
    expect(m.svc.applySquadChange).not.toHaveBeenCalled();
  });
  it("season-team PATCH: withdraw and owner edit go to different services; mixing them is rejected", async () => {
    as("admin");
    expect((await seasonTeam.PATCH(mk("PATCH", { status: "withdrawn" }), params2)).status).toBe(200);
    expect(m.svc.withdrawTeamFromSeason).toHaveBeenCalledOnce();
    expect((await seasonTeam.PATCH(mk("PATCH", { status: "withdrawn", ownerName: "x" }), params2)).status).toBe(400);
  });
});

describe("POST /api/admin/uploads", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const form = (kind: string, entityId = "team-1", file: Blob | string | null = new Blob([png], { type: "image/png" })) => {
    const f = new FormData();
    f.set("kind", kind); f.set("entityId", entityId);
    if (file !== null) f.set("file", file as Blob);
    return new Request(`https://${HOST}/api/admin/uploads`, { method: "POST", headers: { host: HOST, origin: `https://${HOST}` }, body: f });
  };
  it("checks the permission that belongs to the upload kind", async () => {
    as("editor");
    for (const kind of ["season-logo", "season-banner", "tournament-logo", "team-logo", "player-photo"]) expect((await uploads.POST(form(kind))).status).toBe(403);
    as("auctionManager");
    expect((await uploads.POST(form("player-photo"))).status).toBe(403);
    expect(m.svc.attachImage).not.toHaveBeenCalled();
    as("admin");
    expect((await uploads.POST(form("team-logo"))).status).toBe(201);
    expect(m.svc.attachImage).toHaveBeenCalledOnce();
  });
  it("401 anonymous, 403 cross-origin, 400 for unknown kind or a missing/non-file field", async () => {
    as(null);
    expect((await uploads.POST(form("team-logo"))).status).toBe(401);
    as("admin");
    const cross = form("team-logo");
    expect((await uploads.POST(new Request(cross, { headers: { host: HOST, origin: "https://evil.com" } }))).status).toBe(403);
    expect((await uploads.POST(form("avatar"))).status).toBe(400);
    expect((await uploads.POST(form("team-logo", "team-1", null))).status).toBe(400);
    expect((await uploads.POST(form("team-logo", "team-1", "just a string"))).status).toBe(400);
  });
  it("DELETE is permission-checked per kind too", async () => {
    const del = (kind: string) => new Request(`https://${HOST}/x`, { method: "DELETE", headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}` }, body: JSON.stringify({ kind, entityId: "team-1" }) });
    as("scorer");
    expect((await uploads.DELETE(del("team-logo"))).status).toBe(403);
    as("admin");
    expect((await uploads.DELETE(del("team-logo"))).status).toBe(200);
  });
});
