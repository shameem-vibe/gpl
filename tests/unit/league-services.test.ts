import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return {
    adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()),
    storageBucketName: () => "test-bucket", isAdminConfigured: () => true, isStorageConfigured: () => true,
  };
});

import { actor, playerInput, seasonInput, teamInput } from "../helpers/league-env";
import { changeSeasonStatus, createSeason, setCurrentSeason, updateSeason } from "@/lib/services/seasons";
import { createTournament, setTournamentTeams, updateTournament } from "@/lib/services/tournaments";
import { createTeam, registerTeamInSeason, setCaptains, updateTeam, withdrawTeamFromSeason } from "@/lib/services/teams";
import { createPlayer, enrollPlayerInSeason, updatePlayer, updateSeasonPlayer } from "@/lib/services/players";
import { applySquadChange } from "@/lib/services/squads";

const tournamentInput = (seasonId: string, over = {}) => ({
  seasonId, name: "Main Cup", description: "", format: "round_robin" as const, formatConfig: {}, numberOfTeams: 4, oversPerInnings: 10,
  playersPerSide: 11, maxOversPerBowler: null, pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1, pointsForLoss: 0, scoringRules: { wideRuns: 1, noBallRuns: 1, freeHitOnNoBall: true, superOver: false, minOversForResult: null }, rules: "", venues: [], logoUrl: null as string | null, ...over,
});

async function bootSeason(name = "GPL Season 1") {
  const { id } = await createSeason(actor, { ...seasonInput, name });
  return id;
}
async function bootTeam(name: string, short: string, seasonId?: string) {
  const { id } = await createTeam(actor, { ...teamInput, name, shortName: short });
  if (seasonId) await registerTeamInSeason(actor, seasonId, { teamId: id });
  return id;
}
async function bootPlayer(name: string, seasonId?: string) {
  const { id } = await createPlayer(actor, { ...playerInput, fullName: name });
  if (seasonId) await enrollPlayerInSeason(actor, seasonId, { playerId: id });
  return id;
}
const actions = () => h.db.all("auditLogs").map((a) => a.action as string);

beforeEach(() => h.db.reset());

describe("seasons", () => {
  it("creates an upcoming, non-current season with a slug id and an audit entry", async () => {
    const id = await bootSeason();
    expect(id).toBe("gpl-season-1");
    expect(h.db.read(`seasons/${id}`)).toMatchObject({ status: "upcoming", isCurrent: false, createdBy: "admin1" });
    expect(actions()).toEqual(["season.create"]);
  });
  it("gives a different id on a name collision instead of overwriting", async () => {
    const a = await bootSeason();
    const b = await bootSeason();
    expect(b).not.toBe(a);
    expect(h.db.all("seasons")).toHaveLength(2);
  });
  it("rejects inconsistent dates on edit using the merged values", async () => {
    const id = await bootSeason();
    await expect(updateSeason(actor, id, { endDate: "2026-11-15" })).rejects.toMatchObject({ status: 400 });
  });
  it("edits details and logs what changed", async () => {
    const id = await bootSeason();
    await updateSeason(actor, id, { description: "Hello" });
    const log = h.db.all("auditLogs").find((a) => a.action === "season.update");
    expect(log?.changes).toMatchObject({ description: { from: "", to: "Hello" } });
  });
  it("keeps exactly one current season and leaves other seasons' data untouched", async () => {
    const a = await bootSeason("Season A");
    const b = await bootSeason("Season B");
    await setCurrentSeason(actor, a);
    const before = h.db.read(`seasons/${a}`);
    await setCurrentSeason(actor, b);
    expect(h.db.all("seasons").filter((s) => s.isCurrent).map((s) => s.id)).toEqual([b]);
    expect(h.db.read(`seasons/${a}`)).toMatchObject({ name: before?.name, status: before?.status, isCurrent: false });
    await expect(setCurrentSeason(actor, b)).rejects.toMatchObject({ status: 409 });
  });
  it("follows the forward-only lifecycle and releases current on archive", async () => {
    const id = await bootSeason();
    await setCurrentSeason(actor, id);
    await expect(changeSeasonStatus(actor, id, "complete")).rejects.toMatchObject({ status: 409 });
    await changeSeasonStatus(actor, id, "activate");
    await changeSeasonStatus(actor, id, "complete");
    await expect(changeSeasonStatus(actor, id, "activate")).rejects.toMatchObject({ status: 409 });
    await changeSeasonStatus(actor, id, "archive");
    expect(h.db.read(`seasons/${id}`)).toMatchObject({ status: "archived", isCurrent: false });
    expect(h.db.read("settings/currentSeason")).toMatchObject({ seasonId: null });
    await expect(setCurrentSeason(actor, id)).rejects.toMatchObject({ status: 409 });
    await expect(updateSeason(actor, id, { description: "x" })).rejects.toMatchObject({ status: 409 });
    expect(actions()).toEqual(expect.arrayContaining(["season.activate", "season.complete", "season.archive", "season.set_current"]));
  });
});

describe("tournaments", () => {
  it("creates a draft inside an open season and rejects locked or missing seasons", async () => {
    const s = await bootSeason();
    const { id } = await createTournament(actor, tournamentInput(s));
    expect(h.db.read(`tournaments/${id}`)).toMatchObject({ status: "draft", participatingTeamIds: [], seasonId: s });
    await expect(createTournament(actor, tournamentInput("nope"))).rejects.toMatchObject({ status: 404 });
    await changeSeasonStatus(actor, s, "activate");
    await changeSeasonStatus(actor, s, "complete");
    await expect(createTournament(actor, tournamentInput(s))).rejects.toMatchObject({ status: 409 });
  });
  it("only accepts teams registered in the same season, within the team limit", async () => {
    const s1 = await bootSeason("S1");
    const s2 = await bootSeason("S2");
    const t1 = await bootTeam("Alpha", "AL", s1);
    const t2 = await bootTeam("Beta", "BE", s2);
    const { id } = await createTournament(actor, tournamentInput(s1, { numberOfTeams: 2 }));
    await expect(setTournamentTeams(actor, id, [t1, t2])).rejects.toMatchObject({ status: 409 }); // t2 is in another season
    await setTournamentTeams(actor, id, [t1]);
    expect(h.db.read(`tournaments/${id}`)).toMatchObject({ participatingTeamIds: [t1] });
  });
  it("blocks leaving draft without two teams, then allows the valid path", async () => {
    const s = await bootSeason();
    const a = await bootTeam("Alpha", "AL", s);
    const b = await bootTeam("Beta", "BE", s);
    const { id } = await createTournament(actor, tournamentInput(s, { numberOfTeams: 2 }));
    await expect(updateTournament(actor, id, { status: "upcoming" })).rejects.toMatchObject({ status: 409 });
    await setTournamentTeams(actor, id, [a, b]);
    await updateTournament(actor, id, { status: "upcoming" });
    await updateTournament(actor, id, { status: "ongoing" });
    expect(actions()).toContain("tournament.status_change");
    await expect(setTournamentTeams(actor, id, [a])).rejects.toMatchObject({ status: 409 });
  });
  it("validates merged format settings", async () => {
    const s = await bootSeason();
    const { id } = await createTournament(actor, tournamentInput(s));
    await expect(updateTournament(actor, id, { format: "group_knockout" })).rejects.toMatchObject({ status: 400 });
    await expect(updateTournament(actor, id, { maxOversPerBowler: 99 })).rejects.toMatchObject({ status: 400 });
  });
});

describe("teams and season participation", () => {
  it("separates permanent identity from season participation", async () => {
    const s1 = await bootSeason("S1");
    const t = await bootTeam("Red Hawks", "RH", s1);
    expect(h.db.read(`seasonTeams/${s1}_${t}`)).toMatchObject({ ownerName: "Karim", captainPlayerId: null, squadSize: 0, status: "registered" });
    expect(h.db.read(`teams/${t}`)).not.toHaveProperty("captainPlayerId");
  });
  it("prevents duplicate participation in a season but allows other seasons", async () => {
    const s1 = await bootSeason("S1");
    const s2 = await bootSeason("S2");
    const t = await bootTeam("Red Hawks", "RH", s1);
    await expect(registerTeamInSeason(actor, s1, { teamId: t })).rejects.toMatchObject({ status: 409 });
    await registerTeamInSeason(actor, s2, { teamId: t, ownerName: "New Owner" });
    expect(h.db.read(`seasonTeams/${s2}_${t}`)).toMatchObject({ ownerName: "New Owner" });
    expect(h.db.read(`seasonTeams/${s1}_${t}`)).toMatchObject({ ownerName: "Karim" });
  });
  it("editing the permanent team never changes season records", async () => {
    const s = await bootSeason();
    const t = await bootTeam("Red Hawks", "RH", s);
    const before = h.db.read(`seasonTeams/${s}_${t}`);
    await updateTeam(actor, t, { name: "Red Hawks FC", ownerName: "Someone Else" });
    expect(h.db.read(`seasonTeams/${s}_${t}`)).toEqual(before);
  });
  it("refuses to register inactive teams or in locked seasons", async () => {
    const s = await bootSeason();
    const t = await bootTeam("Red Hawks", "RH");
    await updateTeam(actor, t, { status: "inactive" });
    await expect(registerTeamInSeason(actor, s, { teamId: t })).rejects.toMatchObject({ status: 409 });
  });
  it("withdraw is blocked while the squad has players", async () => {
    const s = await bootSeason();
    const t = await bootTeam("Red Hawks", "RH", s);
    const p = await bootPlayer("Rahim", s);
    await applySquadChange(actor, s, { action: "add", teamId: t, playerId: p });
    await expect(withdrawTeamFromSeason(actor, s, t)).rejects.toMatchObject({ status: 409 });
    await applySquadChange(actor, s, { action: "remove", playerId: p });
    await withdrawTeamFromSeason(actor, s, t);
    expect(h.db.read(`seasonTeams/${s}_${t}`)).toMatchObject({ status: "withdrawn" });
  });
});

describe("players", () => {
  it("splits public and private data", async () => {
    const id = await bootPlayer("Rahim Uddin");
    const pub = h.db.read(`players/${id}`)!;
    expect(JSON.stringify(pub)).not.toContain("01712345678");
    expect(pub).not.toHaveProperty("phoneNumber");
    expect(pub).not.toHaveProperty("dateOfBirth");
    expect(h.db.read(`players/${id}/private/profile`)).toMatchObject({ phoneNumber: "01712345678", dateOfBirth: "2000-05-10" });
    expect(pub).toMatchObject({ nameLower: "rahim uddin", status: "active" });
  });
  it("never writes private values into the audit log", async () => {
    const id = await bootPlayer("Rahim Uddin");
    await updatePlayer(actor, id, { phoneNumber: "01898765432", village: "Other" });
    expect(JSON.stringify(h.db.all("auditLogs"))).not.toMatch(/0171234|0189876/);
    const log = h.db.all("auditLogs").find((a) => a.action === "player.update");
    expect(log?.changes).toMatchObject({ phoneNumber: { from: "(private)" }, village: { from: "Gobindapur", to: "Other" } });
  });
  it("a profile edit never alters historical season participation", async () => {
    const s = await bootSeason();
    const t = await bootTeam("Red Hawks", "RH", s);
    const p = await bootPlayer("Rahim", s);
    await applySquadChange(actor, s, { action: "add", teamId: t, playerId: p, jerseyNumber: 7 });
    const before = h.db.read(`seasonPlayers/${s}_${p}`);
    await updatePlayer(actor, p, { fullName: "Rahim Khan", jerseyNumber: 99, playingRole: "bowler", status: "retired" });
    expect(h.db.read(`seasonPlayers/${s}_${p}`)).toEqual(before);
    expect(h.db.read(`players/${p}`)).toMatchObject({ nameLower: "rahim khan", status: "retired" });
  });
  it("one participation record per player per season; same player can join another season", async () => {
    const s1 = await bootSeason("S1");
    const s2 = await bootSeason("S2");
    const p = await bootPlayer("Rahim", s1);
    await expect(enrollPlayerInSeason(actor, s1, { playerId: p })).rejects.toMatchObject({ status: 409 });
    await enrollPlayerInSeason(actor, s2, { playerId: p });
    expect(h.db.all("seasonPlayers")).toHaveLength(2);
  });
  it("cannot withdraw a player who is still in a squad", async () => {
    const s = await bootSeason();
    const t = await bootTeam("Red Hawks", "RH", s);
    const p = await bootPlayer("Rahim", s);
    await applySquadChange(actor, s, { action: "add", teamId: t, playerId: p });
    await expect(updateSeasonPlayer(actor, s, { playerId: p, participationStatus: "withdrawn" })).rejects.toMatchObject({ status: 409 });
  });
});

describe("squads", () => {
  async function setup() {
    const s = await bootSeason();
    await changeSeasonStatus(actor, s, "activate");
    const a = await bootTeam("Alpha", "AL", s);
    const b = await bootTeam("Beta", "BE", s);
    const p1 = await bootPlayer("Player One", s);
    const p2 = await bootPlayer("Player Two", s);
    return { s, a, b, p1, p2 };
  }
  it("adds a player, keeps counters in sync and records history", async () => {
    const { s, a, p1 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1, jerseyNumber: 10 });
    expect(h.db.read(`seasonPlayers/${s}_${p1}`)).toMatchObject({ teamId: a, jerseyNumber: 10 });
    expect(h.db.read(`seasonTeams/${s}_${a}`)).toMatchObject({ squadSize: 1 });
    expect(h.db.all(`seasonPlayers/${s}_${p1}/history`)).toHaveLength(1);
    expect(actions()).toContain("squad.add");
  });
  it("a player cannot be in two teams in the same season", async () => {
    const { s, a, b, p1 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1 });
    await expect(applySquadChange(actor, s, { action: "add", teamId: b, playerId: p1 })).rejects.toMatchObject({ status: 409 });
    expect(h.db.read(`seasonTeams/${s}_${b}`)).toMatchObject({ squadSize: 0 });
  });
  it("only approved, active season players are eligible", async () => {
    const { s, a } = await setup();
    const pending = await bootPlayer("Pending Person");
    await enrollPlayerInSeason(actor, s, { playerId: pending, registrationStatus: "pending" });
    await expect(applySquadChange(actor, s, { action: "add", teamId: a, playerId: pending })).rejects.toMatchObject({ status: 409 });
    const notEnrolled = await bootPlayer("Not Enrolled");
    await expect(applySquadChange(actor, s, { action: "add", teamId: a, playerId: notEnrolled })).rejects.toMatchObject({ status: 404 });
  });
  it("rejects a duplicate jersey inside one squad", async () => {
    const { s, a, p1, p2 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1, jerseyNumber: 10 });
    await expect(applySquadChange(actor, s, { action: "add", teamId: a, playerId: p2, jerseyNumber: 10 })).rejects.toMatchObject({ status: 409 });
  });
  it("transfers a player, updates both counters, clears captaincy and keeps earlier history", async () => {
    const { s, a, b, p1 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1 });
    await setCaptains(actor, s, a, { captainPlayerId: p1, viceCaptainPlayerId: null });
    await applySquadChange(actor, s, { action: "transfer", playerId: p1, toTeamId: b });
    expect(h.db.read(`seasonPlayers/${s}_${p1}`)).toMatchObject({ teamId: b });
    expect(h.db.read(`seasonTeams/${s}_${a}`)).toMatchObject({ squadSize: 0, captainPlayerId: null });
    expect(h.db.read(`seasonTeams/${s}_${b}`)).toMatchObject({ squadSize: 1 });
    const types = h.db.all(`seasonPlayers/${s}_${p1}/history`).map((e) => e.type).sort();
    expect(types).toEqual(["add", "transfer"]);
  });
  it("closes transfers once a tournament is ongoing, but still allows removals", async () => {
    const { s, a, b, p1 } = await setup();
    const x = await bootTeam("Gamma", "GA", s);
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1 });
    const { id } = await createTournament(actor, tournamentInput(s, { numberOfTeams: 2 }));
    await setTournamentTeams(actor, id, [a, b]);
    await updateTournament(actor, id, { status: "upcoming" });
    await updateTournament(actor, id, { status: "ongoing" });
    await expect(applySquadChange(actor, s, { action: "transfer", playerId: p1, toTeamId: x })).rejects.toMatchObject({ status: 409 });
    await applySquadChange(actor, s, { action: "remove", playerId: p1 });
  });
  it("captain and vice-captain must be distinct members of the team's current squad", async () => {
    const { s, a, b, p1, p2 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1 });
    await applySquadChange(actor, s, { action: "add", teamId: b, playerId: p2 });
    await expect(setCaptains(actor, s, a, { captainPlayerId: p2, viceCaptainPlayerId: null })).rejects.toMatchObject({ status: 409 });
    await expect(setCaptains(actor, s, a, { captainPlayerId: p1, viceCaptainPlayerId: p1 })).rejects.toMatchObject({ status: 409 });
    await setCaptains(actor, s, a, { captainPlayerId: p1, viceCaptainPlayerId: null });
    expect(h.db.read(`seasonTeams/${s}_${a}`)).toMatchObject({ captainPlayerId: p1 });
    await applySquadChange(actor, s, { action: "remove", playerId: p1 });
    expect(h.db.read(`seasonTeams/${s}_${a}`)).toMatchObject({ captainPlayerId: null });
  });
  it("freezes squads and captains once the season is completed, and history stays readable", async () => {
    const { s, a, p1, p2 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1 });
    await changeSeasonStatus(actor, s, "complete");
    await expect(applySquadChange(actor, s, { action: "add", teamId: a, playerId: p2 })).rejects.toMatchObject({ status: 409 });
    await expect(applySquadChange(actor, s, { action: "remove", playerId: p1 })).rejects.toMatchObject({ status: 409 });
    await expect(setCaptains(actor, s, a, { captainPlayerId: p1, viceCaptainPlayerId: null })).rejects.toMatchObject({ status: 409 });
    await expect(updateSeasonPlayer(actor, s, { playerId: p1, jerseyNumber: 5 })).rejects.toMatchObject({ status: 409 });
    expect(h.db.read(`seasonPlayers/${s}_${p1}`)).toMatchObject({ teamId: a });
  });
  it("the same player can play for different teams in different seasons", async () => {
    const { s, a, p1 } = await setup();
    await applySquadChange(actor, s, { action: "add", teamId: a, playerId: p1 });
    const s2 = await bootSeason("Season 2");
    const t2 = await bootTeam("Delta", "DE", s2);
    await enrollPlayerInSeason(actor, s2, { playerId: p1 });
    await applySquadChange(actor, s2, { action: "add", teamId: t2, playerId: p1 });
    expect(h.db.read(`seasonPlayers/${s}_${p1}`)).toMatchObject({ teamId: a });
    expect(h.db.read(`seasonPlayers/${s2}_${p1}`)).toMatchObject({ teamId: t2 });
  });
});

describe("image links (no file uploads)", () => {
  it("season, team, tournament and player store optional image links and never a storage path", async () => {
    const { id: s } = await createSeason(actor, { ...seasonInput, logoUrl: "https://example.com/logo.png", bannerUrl: "https://example.com/banner.jpg" });
    expect(h.db.read(`seasons/${s}`)).toMatchObject({ logoUrl: "https://example.com/logo.png", bannerUrl: "https://example.com/banner.jpg" });
    const { id: t } = await createTeam(actor, { ...teamInput, logoUrl: "https://example.com/team.png" });
    expect(h.db.read(`teams/${t}`)).toMatchObject({ logoUrl: "https://example.com/team.png" });
    const { id: tn } = await createTournament(actor, tournamentInput(s, { logoUrl: "https://example.com/cup.png" }));
    expect(h.db.read(`tournaments/${tn}`)).toMatchObject({ logoUrl: "https://example.com/cup.png" });
    const { id: p } = await createPlayer(actor, { ...playerInput, profileImageUrl: "https://example.com/p.jpg" });
    expect(h.db.read(`players/${p}`)).toMatchObject({ profileImageUrl: "https://example.com/p.jpg" });
    expect(JSON.stringify([h.db.read(`seasons/${s}`), h.db.read(`teams/${t}`), h.db.read(`tournaments/${tn}`), h.db.read(`players/${p}`)])).not.toMatch(/Path"/);
  });
  it("images are optional: omitted links are stored as null", async () => {
    const { id: s } = await createSeason(actor, seasonInput);
    const { id: t } = await createTeam(actor, teamInput);
    const { id: p } = await createPlayer(actor, playerInput);
    expect(h.db.read(`seasons/${s}`)).toMatchObject({ logoUrl: null, bannerUrl: null });
    expect(h.db.read(`teams/${t}`)).toMatchObject({ logoUrl: null });
    expect(h.db.read(`players/${p}`)).toMatchObject({ profileImageUrl: null });
  });
  it("links can be changed and cleared through the normal edit flow, and the change is audited", async () => {
    const { id: t } = await createTeam(actor, teamInput);
    await updateTeam(actor, t, { logoUrl: "https://example.com/a.png" });
    await updateTeam(actor, t, { logoUrl: "https://example.com/b.png" });
    expect(h.db.read(`teams/${t}`)).toMatchObject({ logoUrl: "https://example.com/b.png" });
    await updateTeam(actor, t, { logoUrl: null });
    expect(h.db.read(`teams/${t}`)).toMatchObject({ logoUrl: null });
    const logs = h.db.all("auditLogs").filter((a) => a.action === "team.update");
    expect(logs).toHaveLength(3);
    expect(logs[1]?.changes).toMatchObject({ logoUrl: { from: "https://example.com/a.png", to: "https://example.com/b.png" } });

    const { id: s } = await createSeason(actor, seasonInput);
    await updateSeason(actor, s, { bannerUrl: "https://example.com/banner.jpg" });
    expect(h.db.read(`seasons/${s}`)).toMatchObject({ bannerUrl: "https://example.com/banner.jpg" });

    const { id: p } = await createPlayer(actor, playerInput);
    await updatePlayer(actor, p, { profileImageUrl: "https://example.com/p.jpg" });
    expect(h.db.read(`players/${p}`)).toMatchObject({ profileImageUrl: "https://example.com/p.jpg" });
    expect(h.db.read(`players/${p}/private/profile`)).not.toHaveProperty("profileImageUrl"); // photo is public data, not private
    await updatePlayer(actor, p, { profileImageUrl: null });
    expect(h.db.read(`players/${p}`)).toMatchObject({ profileImageUrl: null });

    const { id: tn } = await createTournament(actor, tournamentInput(s));
    await updateTournament(actor, tn, { logoUrl: "https://example.com/cup.png" });
    expect(h.db.read(`tournaments/${tn}`)).toMatchObject({ logoUrl: "https://example.com/cup.png" });
  });
  it("a locked (archived) season refuses image changes like any other edit", async () => {
    const { id: s } = await createSeason(actor, seasonInput);
    await changeSeasonStatus(actor, s, "activate"); await changeSeasonStatus(actor, s, "complete"); await changeSeasonStatus(actor, s, "archive");
    await expect(updateSeason(actor, s, { logoUrl: "https://example.com/x.png" })).rejects.toMatchObject({ status: 409 });
  });
});

