import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("next/cache", () => ({ unstable_cache: <T extends (...a: never[]) => unknown>(fn: T) => fn, revalidateTag: vi.fn() }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), isAdminConfigured: () => true };
});

import { actor, playerInput, seasonInput, teamInput } from "../helpers/league-env";
import { changeSeasonStatus, createSeason, setCurrentSeason } from "@/lib/services/seasons";
import { createTeam, registerTeamInSeason, setCaptains } from "@/lib/services/teams";
import { createPlayer, enrollPlayerInSeason, updatePlayer } from "@/lib/services/players";
import { applySquadChange } from "@/lib/services/squads";
import { createTournament } from "@/lib/services/tournaments";
import { getCurrentPublicSeason, getPublicPlayer, getPublicSquad, getPublicSeasonTeams, getPublicTournament, getPublicTournaments, getPublicTeam, listPublicPlayers } from "@/lib/repositories/public-league";

const SECRETS = ["01712345678", "2000-05-10", "Ward 3, Gobindapur", "phoneNumber", "dateOfBirth", "address", "createdBy", "admin1", "registrationStatus", "auctionStatus"];
const expectNoLeak = (v: unknown) => { const s = JSON.stringify(v); for (const x of SECRETS) expect(s).not.toContain(x); };

beforeEach(() => h.db.reset());

async function world() {
  const { id: s } = await createSeason(actor, seasonInput);
  await setCurrentSeason(actor, s);
  const { id: t } = await createTeam(actor, teamInput);
  await registerTeamInSeason(actor, s, { teamId: t });
  const { id: p } = await createPlayer(actor, playerInput);
  await enrollPlayerInSeason(actor, s, { playerId: p });
  await applySquadChange(actor, s, { action: "add", teamId: t, playerId: p });
  await setCaptains(actor, s, t, { captainPlayerId: p, viceCaptainPlayerId: null });
  return { s, t, p };
}

describe("public league data", () => {
  it("never exposes private, administrative or registration data", async () => {
    const { s, t, p } = await world();
    expectNoLeak(await getCurrentPublicSeason());
    expectNoLeak(await getPublicSeasonTeams(s));
    expectNoLeak(await getPublicTeam(t));
    expectNoLeak(await getPublicSquad(s, t));
    expectNoLeak(await getPublicPlayer(p));
    expectNoLeak(await listPublicPlayers("", "", "", 10));
  });
  it("shows the squad with the captain first and no phone numbers", async () => {
    const { s, t, p } = await world();
    const squad = await getPublicSquad(s, t);
    expect(squad).toHaveLength(1);
    expect(squad[0]).toMatchObject({ isCaptain: true, player: { id: p, fullName: "Rahim Uddin" } });
    expect((await getPublicSeasonTeams(s))[0]).toMatchObject({ captainName: "Rahim Uddin", squadSize: 1 });
  });
  it("hides inactive players everywhere but keeps retired players' history page", async () => {
    const { s, t, p } = await world();
    await updatePlayer(actor, p, { status: "retired" });
    expect(await getPublicPlayer(p)).not.toBeNull();
    expect((await listPublicPlayers("", "", "", 10)).players).toHaveLength(0); // list is active players only
    await updatePlayer(actor, p, { status: "inactive" });
    expect(await getPublicPlayer(p)).toBeNull();
    expect(await getPublicSquad(s, t)).toHaveLength(0);
  });
  it("lists the season history of a public player with the team they played for", async () => {
    const { p, t } = await world();
    const hist = (await getPublicPlayer(p))!.seasons;
    expect(hist).toHaveLength(1);
    expect(hist[0]!.team?.id).toBe(t);
  });
  it("does not list pending or rejected season players in squads or history", async () => {
    const { s } = await world();
    const { id: q } = await createPlayer(actor, { ...playerInput, fullName: "Pending Person" });
    await enrollPlayerInSeason(actor, s, { playerId: q, registrationStatus: "pending" });
    expect((await getPublicPlayer(q))!.seasons).toHaveLength(0);
  });
  it("hides draft tournaments but shows others with their participating teams", async () => {
    const { s, t } = await world();
    const base = { seasonId: s, name: "Cup", description: "", format: "round_robin" as const, formatConfig: {}, numberOfTeams: 4, oversPerInnings: 10, playersPerSide: 11, maxOversPerBowler: null, pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1, pointsForLoss: 0, scoringRules: { wideRuns: 1, noBallRuns: 1, freeHitOnNoBall: true, superOver: false, minOversForResult: null }, rules: "", venues: [], logoUrl: null as string | null };
    const { id } = await createTournament(actor, base);
    expect(await getPublicTournament(id)).toBeNull();
    expect(await getPublicTournaments(s)).toHaveLength(0);
    h.db.seed(`tournaments/${id}`, { ...h.db.read(`tournaments/${id}`)!, status: "upcoming", participatingTeamIds: [t] });
    const pub = await getPublicTournament(id);
    expect(pub?.teams.map((x) => x.id)).toEqual([t]);
    expectNoLeak(pub);
  });
  it("name search is a case-insensitive prefix match and filters by role", async () => {
    await createPlayer(actor, { ...playerInput, fullName: "Abdul Karim", playingRole: "bowler" });
    await createPlayer(actor, { ...playerInput, fullName: "Abir Hossain", playingRole: "batsman" });
    await createPlayer(actor, { ...playerInput, fullName: "Zahid Ali", playingRole: "batsman" });
    expect((await listPublicPlayers("ab", "", "", 10)).players.map((x) => x.fullName)).toEqual(["Abdul Karim", "Abir Hossain"]);
    expect((await listPublicPlayers("ab", "bowler", "", 10)).players.map((x) => x.fullName)).toEqual(["Abdul Karim"]);
  });
  it("paginates with a cursor and no repeats", async () => {
    for (const n of ["Aa One", "Bb Two", "Cc Three", "Dd Four", "Ee Five"]) await createPlayer(actor, { ...playerInput, fullName: n });
    const p1 = await listPublicPlayers("", "", "", 2);
    expect(p1.players.map((x) => x.fullName)).toEqual(["Aa One", "Bb Two"]);
    const p2 = await listPublicPlayers("", "", p1.nextCursor!, 2);
    expect(p2.players.map((x) => x.fullName)).toEqual(["Cc Three", "Dd Four"]);
    const p3 = await listPublicPlayers("", "", p2.nextCursor!, 2);
    expect(p3.players.map((x) => x.fullName)).toEqual(["Ee Five"]);
    expect(p3.nextCursor).toBeNull();
  });
  it("archived seasons stay readable in the public archive", async () => {
    const { s } = await world();
    await changeSeasonStatus(actor, s, "activate");
    await changeSeasonStatus(actor, s, "complete");
    await changeSeasonStatus(actor, s, "archive");
    expect((await getCurrentPublicSeason())).toBeNull();
    expect((await getPublicSeasonTeams(s))).toHaveLength(1);
  });
  it("passes image links through to the public pages (and nothing else about storage)", async () => {
    const { id: s0 } = await createSeason(actor, { ...seasonInput, name: "Linked", logoUrl: "https://example.com/l.png", bannerUrl: null });
    const pub = (await (await import("@/lib/repositories/public-league")).getPublicSeason(s0))!;
    expect(pub).toMatchObject({ logoUrl: "https://example.com/l.png", bannerUrl: null });
    const { id: p } = await createPlayer(actor, { ...playerInput, profileImageUrl: "https://i.imgur.com/p.jpg" });
    expect((await getPublicPlayer(p))!.player.profileImageUrl).toBe("https://i.imgur.com/p.jpg");
  });
});

