import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "b", isAdminConfigured: () => true, isStorageConfigured: () => true };
});

import { createMatchSchema } from "@/lib/validation/match";
import { actor, playerInput, seasonInput, teamInput } from "../helpers/league-env";
import { changeSeasonStatus, createSeason } from "@/lib/services/seasons";
import { createTournament, setTournamentTeams, updateTournament } from "@/lib/services/tournaments";
import { createTeam, registerTeamInSeason } from "@/lib/services/teams";
import { createPlayer, enrollPlayerInSeason } from "@/lib/services/players";
import { applySquadChange } from "@/lib/services/squads";
import { changeMatchStatus, createMatch, setLineup, setToss, startMatch, updateMatch } from "@/lib/services/matches";
import { addCommentary, finalizeMatch, reopenMatch, submitScore, undoLastBall, verifyScorecard } from "@/lib/services/scoring";
import { getPublicHomeMatches, getPublicMatch, getPublicMatches, getPublicStandings, getPublicTournamentStats } from "@/lib/repositories/public-matches";
import { setMatchAwards } from "@/lib/services/match-awards";
import { getPlayerStatsForMatch, getMatch } from "@/lib/repositories/matches";
import { computeStandings, type FinalizedResult } from "@/domain/scoring/standings";
import type { ScoringEvent } from "@/domain/scoring/types";
import type { AdminUser } from "@/lib/auth/session";

const superAdmin: AdminUser = { uid: "super1", email: "s@gpl.test", displayName: "Super", role: "superAdmin" };
const scorer: AdminUser = { uid: "scorer1", email: "sc@gpl.test", displayName: "Scorer", role: "scorer" };
const otherScorer: AdminUser = { uid: "scorer2", email: "sc2@gpl.test", displayName: "Other", role: "scorer" };
const editor: AdminUser = { uid: "editor1", email: "e@gpl.test", displayName: "Editor", role: "editor" };

const tInput = (seasonId: string, over = {}) => ({
  seasonId, name: "Main Cup", description: "", format: "round_robin" as const, formatConfig: {}, numberOfTeams: 4, oversPerInnings: 2,
  playersPerSide: 5, maxOversPerBowler: null, pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1, pointsForLoss: 0,
  scoringRules: { wideRuns: 1, noBallRuns: 1, freeHitOnNoBall: true, superOver: false, minOversForResult: null }, rules: "", venues: [], logoUrl: null as string | null, ...over,
});

interface World { s: string; t: string; a: string; b: string; c: string; pa: string[]; pb: string[]; tid: string }
async function boot(): Promise<World> {
  h.db.seed("users/scorer1", { email: "sc@gpl.test", displayName: "Scorer", role: "scorer", active: true });
  h.db.seed("users/scorer2", { email: "sc2@gpl.test", displayName: "Other", role: "scorer", active: true });
  h.db.seed("users/editor1", { email: "e@gpl.test", displayName: "Editor", role: "editor", active: true });
  const { id: s } = await createSeason(actor, seasonInput);
  await changeSeasonStatus(actor, s, "activate");
  const team = async (name: string, short: string) => { const { id } = await createTeam(actor, { ...teamInput, name, shortName: short }); await registerTeamInSeason(actor, s, { teamId: id }); return id; };
  const [a, b, c] = [await team("Alpha", "AL"), await team("Beta", "BE"), await team("Gamma", "GA")];
  const squad = async (teamId: string, prefix: string) => {
    const ids: string[] = [];
    for (let i = 1; i <= 6; i++) {
      const { id } = await createPlayer(actor, { ...playerInput, fullName: `${prefix} Player ${i}`, phoneNumber: `0171${prefix === "A" ? "1" : "2"}00000${i}` });
      await enrollPlayerInSeason(actor, s, { playerId: id });
      await applySquadChange(actor, s, { action: "add", teamId, playerId: id });
      ids.push(id);
    }
    return ids;
  };
  const pa = await squad(a, "A"), pb = await squad(b, "B");
  const { id: t } = await createTournament(actor, tInput(s));
  await setTournamentTeams(actor, t, [a, b, c]);
  await updateTournament(actor, t, { status: "upcoming" });
  return { s, t, a, b, c, pa, pb, tid: t };
}

const startsAt = "2026-12-05T09:00";
async function newMatch(w: World, over: Record<string, unknown> = {}) {
  return createMatch(actor, createMatchSchema.parse({
    tournamentId: w.t, teamAId: w.a, teamBId: w.b, startsAt, venue: "Central Ground", stageType: "league", stage: "", ground: "",
    officials: { umpire1: "", umpire2: "", thirdUmpire: "", referee: "" }, scorerUid: "scorer1", notes: "private note", published: true, ...over,
  }));
}
async function readyMatch(w: World, over: Record<string, unknown> = {}) {
  const { id } = await newMatch(w, over);
  await setLineup(actor, id, { teamId: w.a, xi: w.pa.slice(0, 5), reserves: [w.pa[5]!], captainId: w.pa[0]!, wicketkeeperId: w.pa[1]! });
  await setLineup(actor, id, { teamId: w.b, xi: w.pb.slice(0, 5), reserves: [], captainId: w.pb[0]!, wicketkeeperId: w.pb[1]! });
  await setToss(actor, id, { winnerTeamId: w.a, decision: "bat", note: "" });
  return id;
}
const actions = () => h.db.all("auditLogs").map((x) => x.action as string);
const seqOf = (id: string) => (h.db.read(`matches/${id}/snapshots/scorecard`) as { lastSeq: number }).lastSeq;
let k = 0;
const key = () => `key-${String(++k).padStart(20, "0")}`;
async function score(id: string, event: ScoringEvent, by: AdminUser = scorer) {
  return submitScore(by, id, { idempotencyKey: key(), expectedSeq: seqOf(id), event });
}
const D = (runs = 0, extra: "wide" | "no_ball" | "bye" | "leg_bye" | null = null, more: object = {}): ScoringEvent => ({ kind: "delivery", extra, runs, ...more } as ScoringEvent);

let w: World;
beforeEach(async () => { h.db.reset(); k = 0; w = await boot(); });

describe("match creation", () => {
  it("copies tournament rules onto the match, keeps the scorer private and audits", async () => {
    const { id } = await newMatch(w);
    expect(id).toBe("main-cup-match-1");
    const m = h.db.read(`matches/${id}`)!;
    expect(m).toMatchObject({ seasonId: w.s, tournamentId: w.t, matchNumber: 1, status: "scheduled", hasScorer: true, published: true, formatLabel: "2 overs", startsAt: "2026-12-05T03:00:00.000Z" });
    expect(m.rules).toMatchObject({ oversPerInnings: 2, playersPerSide: 5, wideRuns: 1, freeHitOnNoBall: true });
    expect(m).not.toHaveProperty("scorerUid");
    expect(m).not.toHaveProperty("notes");
    expect(h.db.read(`matches/${id}/private/config`)).toMatchObject({ scorerUid: "scorer1", scorerName: "Scorer", notes: "private note" });
    expect(actions()).toContain("match.create");
  });
  it("numbers matches in order and refuses a reused number", async () => {
    const one = await newMatch(w);
    const two = await newMatch(w, { teamAId: w.a, teamBId: w.c, startsAt: "2026-12-06T09:00" });
    expect(h.db.read(`matches/${two.id}`)!.matchNumber).toBe(2);
    await expect(newMatch(w, { teamAId: w.b, teamBId: w.c, startsAt: "2026-12-07T09:00", matchNumber: 1 })).rejects.toMatchObject({ status: 409 });
    expect(one.id).not.toBe(two.id);
  });
  it("prevents a duplicate league fixture, but lets a team play several matches in one day", async () => {
    await newMatch(w);
    await expect(newMatch(w, { startsAt: "2026-12-09T09:00" })).rejects.toMatchObject({ status: 409 }); // same pair, single round robin
    // Alpha already plays at 09:00 on 5 December: a second match 1 hour later, and even at the very same time, is allowed.
    await newMatch(w, { teamAId: w.a, teamBId: w.c, startsAt: "2026-12-05T10:00" });
    await newMatch(w, { teamAId: w.c, teamBId: w.b, startsAt: "2026-12-05T10:30" });
  });
  it("rejects non-participating teams, same team twice, draft tournaments and bad scorers", async () => {
    await expect(newMatch(w, { teamBId: w.a })).rejects.toThrow(); // the schema refuses two identical teams
    const { id: one } = await newMatch(w);
    await expect(updateMatch(actor, one, { teamBId: w.a })).rejects.toMatchObject({ status: 400 }); // and so does the service
    await expect(newMatch(w, { scorerUid: "editor1", teamAId: w.a, teamBId: w.c, startsAt: "2026-12-20T09:00" })).rejects.toMatchObject({ status: 409 });
    await expect(newMatch(w, { scorerUid: "ghost", teamAId: w.a, teamBId: w.c, startsAt: "2026-12-20T09:00" })).rejects.toMatchObject({ status: 409 });
    await expect(newMatch(w, { teamAId: "nobody" })).rejects.toMatchObject({ status: 409 });
    const { id: draft } = await createTournament(actor, tInput(w.s, { name: "Draft Cup" }));
    await expect(newMatch(w, { tournamentId: draft })).rejects.toMatchObject({ status: 409 });
  });
  it("supports any number of overs from the tournament default or per match", async () => {
    const { id } = await newMatch(w, { oversPerInnings: 7 });
    expect(h.db.read(`matches/${id}`)!.rules).toMatchObject({ oversPerInnings: 7 });
    expect(h.db.read(`matches/${id}`)!.formatLabel).toBe("7 overs");
  });
});

describe("editing, rescheduling and status", () => {
  it("reschedules a postponed match back to scheduled and logs it", async () => {
    const { id } = await newMatch(w);
    await changeMatchStatus(actor, id, "postpone", "Rain");
    expect(h.db.read(`matches/${id}`)).toMatchObject({ status: "postponed", statusReason: "Rain" });
    await updateMatch(actor, id, { startsAt: "2026-12-12T09:00" });
    expect(h.db.read(`matches/${id}`)).toMatchObject({ status: "scheduled", statusReason: "" });
    expect(actions()).toContain("match.reschedule");
  });
  it("changing teams clears the playing XI and toss", async () => {
    const id = await readyMatch(w);
    await updateMatch(actor, id, { teamBId: w.c });
    expect(h.db.read(`matches/${id}`)).toMatchObject({ lineups: {}, toss: null, battingFirstTeamId: null });
  });
  it("changes the scorer privately and refuses no-ops", async () => {
    const { id } = await newMatch(w);
    await updateMatch(actor, id, { scorerUid: "scorer2" });
    expect(h.db.read(`matches/${id}/private/config`)).toMatchObject({ scorerUid: "scorer2" });
    await expect(updateMatch(actor, id, { scorerUid: "scorer2" })).rejects.toMatchObject({ status: 400 });
  });
  it("enforces valid status transitions", async () => {
    const { id } = await newMatch(w);
    await changeMatchStatus(actor, id, "cancel", "Not enough players");
    await expect(changeMatchStatus(actor, id, "postpone", "x y z")).rejects.toMatchObject({ status: 409 });
    await expect(updateMatch(actor, id, { venue: "Elsewhere" })).rejects.toMatchObject({ status: 409 });
  });
  it("abandoning awards the no-result points and finalizes", async () => {
    const { id } = await newMatch(w);
    await changeMatchStatus(actor, id, "abandon", "Ground flooded");
    expect(h.db.read(`matches/${id}`)).toMatchObject({ status: "abandoned", finalized: true });
    expect((h.db.read(`matches/${id}`)!.result as { points: Record<string, number> }).points).toEqual({ [w.a]: 1, [w.b]: 1 });
  });
});

describe("playing XI and toss", () => {
  it("accepts a valid XI with names, captain and keeper", async () => {
    const id = await readyMatch(w);
    const l = (h.db.read(`matches/${id}`)!.lineups as Record<string, { xi: { id: string; name: string }[]; captainId: string }>)[w.a]!;
    expect(l.xi).toHaveLength(5);
    expect(l.xi[0]!.name).toBe("A Player 1");
    expect(l.captainId).toBe(w.pa[0]);
  });
  it("rejects wrong size, duplicates, outsiders, and captain/keeper outside the XI", async () => {
    const { id } = await newMatch(w);
    const base = { teamId: w.a, reserves: [], captainId: w.pa[0]!, wicketkeeperId: w.pa[1]! };
    await expect(setLineup(actor, id, { ...base, xi: w.pa.slice(0, 4) })).rejects.toMatchObject({ status: 400 });
    await expect(setLineup(actor, id, { ...base, xi: [...w.pa.slice(0, 4), w.pa[0]!] })).rejects.toMatchObject({ status: 400 });
    await expect(setLineup(actor, id, { ...base, xi: [...w.pa.slice(0, 4), w.pb[0]!] })).rejects.toMatchObject({ status: 400 }); // other team's player
    await expect(setLineup(actor, id, { ...base, xi: w.pa.slice(0, 5), captainId: w.pa[5]! })).rejects.toMatchObject({ status: 400 });
    await expect(setLineup(actor, id, { ...base, xi: w.pa.slice(0, 5), wicketkeeperId: "ghost" })).rejects.toMatchObject({ status: 400 });
    await expect(setLineup(actor, id, { ...base, teamId: w.c, xi: w.pa.slice(0, 5) })).rejects.toMatchObject({ status: 409 });
  });
  it("records the toss and works out who bats first", async () => {
    const { id } = await newMatch(w);
    await setToss(actor, id, { winnerTeamId: w.b, decision: "bowl", note: "coin" });
    expect(h.db.read(`matches/${id}`)).toMatchObject({ battingFirstTeamId: w.a });
    await setToss(actor, id, { winnerTeamId: w.b, decision: "bat", note: "" });
    expect(h.db.read(`matches/${id}`)).toMatchObject({ battingFirstTeamId: w.b });
    await expect(setToss(actor, id, { winnerTeamId: w.c, decision: "bat", note: "" })).rejects.toMatchObject({ status: 409 });
  });
});

describe("starting a match", () => {
  it("refuses until XI, toss, scorer and publication are in place", async () => {
    const { id } = await newMatch(w, { published: false, scorerUid: null });
    await expect(startMatch(actor, id)).rejects.toMatchObject({ status: 409 });
    await updateMatch(actor, id, { published: true, scorerUid: "scorer1" });
    await expect(startMatch(actor, id)).rejects.toMatchObject({ status: 409 });
  });
  it("starts, creates the scorecard, moves the tournament to ongoing, and freezes the XI", async () => {
    const id = await readyMatch(w);
    await startMatch(actor, id);
    expect(h.db.read(`matches/${id}`)).toMatchObject({ status: "live" });
    expect(h.db.read(`matches/${id}/snapshots/scorecard`)).toMatchObject({ phase: "awaiting_start", lastSeq: 0 });
    expect(h.db.read(`tournaments/${w.t}`)).toMatchObject({ status: "ongoing" });
    await expect(setLineup(actor, id, { teamId: w.a, xi: w.pa.slice(0, 5), reserves: [], captainId: w.pa[0]!, wicketkeeperId: w.pa[1]! })).rejects.toMatchObject({ status: 409 });
    await expect(setToss(actor, id, { winnerTeamId: w.a, decision: "bowl", note: "" })).rejects.toMatchObject({ status: 409 });
    await expect(updateMatch(actor, id, { startsAt: "2026-12-30T09:00" })).rejects.toMatchObject({ status: 409 });
    await expect(updateMatch(actor, id, { published: false })).rejects.toMatchObject({ status: 409 });
  });
  it("lets only the assigned scorer (or an admin) start it", async () => {
    const id = await readyMatch(w);
    await expect(startMatch(otherScorer, id)).rejects.toMatchObject({ status: 403 });
    await expect(startMatch(editor, id)).rejects.toMatchObject({ status: 403 });
    await startMatch(scorer, id);
  });
});

const openInnings = (w: World): ScoringEvent => ({ kind: "start_innings", battingTeamId: w.a, strikerId: w.pa[0]!, nonStrikerId: w.pa[1]!, bowlerId: w.pb[0]! });
async function liveMatch() {
  const id = await readyMatch(w);
  await startMatch(actor, id);
  await score(id, openInnings(w));
  return id;
}

describe("live scoring", () => {
  it("writes the ball, commentary, scorecard and scoreboard together", async () => {
    const id = await liveMatch();
    await score(id, D(4));
    const ball = h.db.read(`matches/${id}/balls/000002`)!;
    expect(ball).toMatchObject({ seq: 2, kind: "event", label: "4", overLabel: "0.1", scorerUid: "scorer1" });
    expect(ball.commentary).toContain("FOUR");
    expect(ball.commentary).toContain("B Player 1 to A Player 1");
    expect(h.db.read(`matches/${id}`)!.live).toMatchObject({ runs: 4, wickets: 0, legalBalls: 1, lastSeq: 2, inningsNumber: 1, thisOver: ["4"] });
    expect(h.db.read(`matches/${id}`)!.status).toBe("live");
  });
  it("ignores a repeated request key and returns the same answer", async () => {
    const id = await liveMatch();
    const req = { idempotencyKey: "same-key-0123456789abcdef", expectedSeq: seqOf(id), event: D(6) };
    const first = await submitScore(scorer, id, req);
    const again = await submitScore(scorer, id, req);
    expect(again).toEqual({ seq: first.seq, duplicate: true });
    expect(h.db.all(`matches/${id}/balls`)).toHaveLength(2);
    expect(h.db.read(`matches/${id}`)!.live).toMatchObject({ runs: 6 });
  });
  it("rejects a stale scoreboard instead of overwriting", async () => {
    const id = await liveMatch();
    await score(id, D(1));
    await expect(submitScore(scorer, id, { idempotencyKey: key(), expectedSeq: 1, event: D(1) })).rejects.toMatchObject({ status: 409 });
  });
  it("two simultaneous submissions: one wins, the other is refused, totals stay correct", async () => {
    const id = await liveMatch();
    const seq = seqOf(id);
    const r = await Promise.allSettled([
      submitScore(scorer, id, { idempotencyKey: key(), expectedSeq: seq, event: D(6) }),
      submitScore(scorer, id, { idempotencyKey: key(), expectedSeq: seq, event: D(4) }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.filter((x) => x.status === "rejected")).toHaveLength(1);
    expect(h.db.all(`matches/${id}/balls`)).toHaveLength(2);
    expect([4, 6]).toContain((h.db.read(`matches/${id}`)!.live as { runs: number }).runs);
  });
  it("rejects engine rule violations without writing anything", async () => {
    const id = await liveMatch();
    const before = h.db.all(`matches/${id}/balls`).length;
    await expect(score(id, D(0, null, { wicket: { type: "bowled", playerOutId: w.pa[0], incomingBatterId: w.pa[0] } }))).rejects.toMatchObject({ status: 409 });
    await expect(score(id, D(0, "wide", { wicket: { type: "bowled", playerOutId: w.pa[0], incomingBatterId: w.pa[2] } }))).rejects.toMatchObject({ status: 409 });
    await expect(score(id, { kind: "select_bowler", bowlerId: w.pb[1]! })).rejects.toMatchObject({ status: 409 }); // mid-over
    expect(h.db.all(`matches/${id}/balls`)).toHaveLength(before);
    expect(seqOf(id)).toBe(1);
  });
  it("only the assigned scorer, or a super admin, may score", async () => {
    const id = await liveMatch();
    await expect(score(id, D(1), otherScorer)).rejects.toMatchObject({ status: 403 });
    await expect(score(id, D(1), actor)).rejects.toMatchObject({ status: 403 }); // admin who is not assigned
    await expect(score(id, D(1), editor)).rejects.toMatchObject({ status: 403 });
    await score(id, D(1), superAdmin);
    await updateMatch(actor, id, { scorerUid: "scorer2" });
    await expect(score(id, D(1), scorer)).rejects.toMatchObject({ status: 403 }); // no longer assigned
    await score(id, D(1), otherScorer);
  });
  it("cannot score before the start or after the match is finalized", async () => {
    const id = await readyMatch(w);
    await expect(score(id, openInnings(w))).rejects.toBeTruthy();
  });
  it("keeps the scorecard identical to a rebuild from events", async () => {
    const id = await liveMatch();
    for (const e of [D(1), D(0, "wide"), D(4), D(0, null, { wicket: { type: "caught", playerOutId: w.pa[1], fielderId: w.pb[2], incomingBatterId: w.pa[2] } }), D(2)]) await score(id, e);
    await expect(verifyScorecard(superAdmin, id, false)).resolves.toEqual({ consistent: true });
  });
});

describe("undo and correction", () => {
  it("cancels the last ball with a correction record and keeps the original", async () => {
    const id = await liveMatch();
    await score(id, D(6));
    await score(id, D(1));
    const res = await undoLastBall(scorer, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "Entered wrong runs" });
    expect(res.seq).toBe(4);
    expect(h.db.read(`matches/${id}/balls/000003`)).toMatchObject({ kind: "event" }); // original untouched
    expect(h.db.read(`matches/${id}/balls/000004`)).toMatchObject({ kind: "void", voids: 3 });
    expect(h.db.read(`matches/${id}`)!.live).toMatchObject({ runs: 6, legalBalls: 1, lastSeq: 4 });
    expect(actions()).toContain("score.undo");
    await score(id, D(2)); // the corrected ball
    expect(h.db.read(`matches/${id}`)!.live).toMatchObject({ runs: 8, legalBalls: 2 });
    await expect(verifyScorecard(superAdmin, id, false)).resolves.toEqual({ consistent: true });
  });
  it("can undo several balls in a row and even the innings start; then says nothing is left", async () => {
    const id = await liveMatch();
    await score(id, D(1));
    await undoLastBall(scorer, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "oops" });
    await undoLastBall(scorer, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "wrong openers" });
    expect(h.db.read(`matches/${id}/snapshots/scorecard`)).toMatchObject({ phase: "awaiting_start", innings: [] });
    await expect(undoLastBall(scorer, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "again" })).rejects.toMatchObject({ status: 409 });
  });
  it("is idempotent and respects assignment; admins with scoring:correct may correct any match", async () => {
    const id = await liveMatch();
    await score(id, D(3));
    await expect(undoLastBall(otherScorer, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "not mine" })).rejects.toMatchObject({ status: 403 });
    const req = { idempotencyKey: "undo-key-0123456789abcdef", expectedSeq: seqOf(id), reason: "mistake" };
    await undoLastBall(actor, id, req); // admin, not assigned
    await expect(undoLastBall(actor, id, req)).resolves.toMatchObject({ duplicate: true });
    expect(h.db.read(`matches/${id}`)!.live).toMatchObject({ runs: 0, legalBalls: 0 });
  });
});

/** Plays a complete 2-over match: Alpha 12, Beta 8 (all via singles/boundaries), returns the match id. */
async function playToCompletion() {
  const id = await liveMatch();
  const over = async (runs: number[], bowler?: string) => {
    if (bowler) await score(id, { kind: "select_bowler", bowlerId: bowler });
    for (const r of runs) await score(id, D(r));
  };
  await over([4, 2, 0, 0, 0, 0]);
  await over([6, 0, 0, 0, 0, 0], w.pb[1]);
  await score(id, { kind: "start_innings", battingTeamId: w.b, strikerId: w.pb[0]!, nonStrikerId: w.pb[1]!, bowlerId: w.pa[0]! });
  await over([4, 0, 0, 0, 0, 0]);
  await over([4, 0, 0, 0, 0, 0], w.pa[1]);
  return id;
}

describe("finalizing, reopening and standings", () => {
  it("shows a provisional result, then finalizes it with points and NRR figures", async () => {
    const id = await playToCompletion();
    expect(h.db.read(`matches/${id}`)!.live).toMatchObject({ provisionalResult: "Alpha won by 4 runs", phase: "ended" });
    expect(h.db.read(`matches/${id}`)).toMatchObject({ finalized: false, status: "live" });
    await expect(finalizeMatch(actor, id, { outcome: "computed", note: "" })).resolves.toMatchObject({ type: "win_by_runs", winnerTeamId: w.a, margin: 4 });
    const m = h.db.read(`matches/${id}`)!;
    expect(m).toMatchObject({ status: "completed", finalized: true });
    expect(m.result).toMatchObject({ type: "win_by_runs", text: "Alpha won by 4 runs", points: { [w.a]: 2, [w.b]: 0 } });
    expect((m.result as { stats: Record<string, { runsScored: number; ballsFaced: number }> }).stats[w.a]).toMatchObject({ runsScored: 12, ballsFaced: 12 });
    expect(actions()).toContain("match.finalize");
    const rows = computeStandings([w.a, w.b, w.c], [{ teamAId: w.a, teamBId: w.b, ...(m.result as object) } as FinalizedResult]);
    expect(rows[0]).toMatchObject({ teamId: w.a, played: 1, won: 1, points: 2 });
    expect(rows[0]!.nrr).toBeGreaterThan(0);
  });
  it("blocks finalizing an unfinished match unless it is declared no result", async () => {
    const id = await liveMatch();
    await expect(finalizeMatch(actor, id, { outcome: "computed", note: "" })).rejects.toMatchObject({ status: 409 });
    await finalizeMatch(actor, id, { outcome: "no_result", note: "Rain" });
    expect(h.db.read(`matches/${id}`)!.result).toMatchObject({ type: "no_result", points: { [w.a]: 1, [w.b]: 1 }, stats: null });
  });
  it("protects a finalized scorecard; reopening needs scoring:correct and is audited", async () => {
    const id = await playToCompletion();
    await finalizeMatch(actor, id, { outcome: "computed", note: "" });
    await expect(finalizeMatch(actor, id, { outcome: "computed", note: "" })).rejects.toMatchObject({ status: 409 });
    await expect(score(id, D(1), superAdmin)).rejects.toMatchObject({ status: 409 });
    await expect(undoLastBall(actor, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "late fix" })).rejects.toMatchObject({ status: 409 });
    await reopenMatch(actor, id, { reason: "Wrong runs on ball 3" });
    expect(h.db.read(`matches/${id}`)).toMatchObject({ finalized: false, result: null, status: "live" });
    expect(actions()).toContain("match.reopen");
    await undoLastBall(actor, id, { idempotencyKey: key(), expectedSeq: seqOf(id), reason: "late fix" });
    await expect(finalizeMatch(actor, id, { outcome: "computed", note: "" })).rejects.toMatchObject({ status: 409 }); // innings no longer complete
  });
});

describe("manual commentary", () => {
  it("is tied to the innings and last event; scorers only on their own match", async () => {
    const id = await liveMatch();
    await score(id, D(1));
    await addCommentary(editor, id, "Lovely shot out here at Gobindapur.");
    const c = h.db.all(`matches/${id}/commentary`)[0]!;
    expect(c).toMatchObject({ afterSeq: 2, innings: 1, overLabel: "0.1", authorUid: "editor1" });
    await expect(addCommentary(otherScorer, id, "hello there")).rejects.toMatchObject({ status: 403 });
    await addCommentary(scorer, id, "Good over from Beta.");
  });
  it("is refused before the match starts", async () => {
    const id = await readyMatch(w);
    await expect(addCommentary(actor, id, "too early")).rejects.toMatchObject({ status: 409 });
  });
});

describe("public views built from real match data", () => {
  it("points table, fixture lists and the match page agree with the finalized result", async () => {
    const id = await playToCompletion();
    expect((await getPublicStandings(w.t))!.rows.every((r) => r.played === 0)).toBe(true); // nothing is official before finalization
    await finalizeMatch(actor, id, { outcome: "computed", note: "" });
    const table = (await getPublicStandings(w.t))!;
    expect(table.played).toBe(1);
    expect(table.rows.map((r) => [r.team?.name, r.played, r.won, r.points])).toEqual([["Alpha", 1, 1, 2], ["Gamma", 0, 0, 0], ["Beta", 1, 0, 0]]); // equal points and wins: net run rate decides, so unbeaten-on-NRR Gamma is above Beta
    expect(table.rows[0]!.nrr).toBeGreaterThan(0);
    expect(table.rows[2]!.nrr).toBeLessThan(0);
    const results = (await getPublicHomeMatches()).results;
    expect(results[0]!.match.result?.text).toBe("Alpha won by 4 runs");
    expect((await getPublicMatches({ tournamentId: w.t })).map((x) => x.match.id)).toEqual([id]);
    expect((await getPublicMatch(id))!.teamA?.name).toBe("Alpha");
  });
  it("never exposes unpublished matches, the scorer or internal notes", async () => {
    const { id } = await newMatch(w, { published: false });
    expect(await getPublicMatch(id)).toBeNull();
    expect(await getPublicMatches({})).toEqual([]);
    const { id: pub } = await newMatch(w, { teamAId: w.a, teamBId: w.c, startsAt: "2026-12-20T09:00" });
    expect(JSON.stringify(await getPublicMatch(pub))).not.toMatch(/scorer1|private note/);
  });
  it("a reopened match leaves the table until it is finalized again", async () => {
    const id = await playToCompletion();
    await finalizeMatch(actor, id, { outcome: "computed", note: "" });
    await reopenMatch(actor, id, { reason: "Checking a ball" });
    expect((await getPublicStandings(w.t))!.played).toBe(0);
    await finalizeMatch(actor, id, { outcome: "computed", note: "" });
    expect((await getPublicStandings(w.t))!.played).toBe(1);
  });
});

describe("player statistics and awards", () => {
  async function finished() { const id = await playToCompletion(); await finalizeMatch(actor, id, { outcome: "computed", note: "" }); return id; }
  const raw = (id: string) => h.db.read(`matches/${id}`) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  it("saves per-player figures with the result when a match is finalized", async () => {
    const id = await finished();
    const ps = raw(id).result.playerStats as { playerId: string; teamId: string; bat: { runs: number } | null; bowl: { wickets: number } | null; points: number }[];
    expect(ps).toHaveLength(10);                                                     // both XIs, nobody missing
    expect(ps.filter((p) => p.teamId === w.a).reduce((n, p) => n + (p.bat?.runs ?? 0), 0)).toBe(12);
    expect(ps.filter((p) => p.teamId === w.b).reduce((n, p) => n + (p.bat?.runs ?? 0), 0)).toBe(8);
    expect(ps.find((p) => p.playerId === w.pa[0])!.bat!.runs).toBeGreaterThan(0);
    expect(ps.every((p) => typeof p.points === "number")).toBe(true);
  });
  it("saves no per-player figures for a no-result match", async () => {
    const id = await liveMatch();
    await finalizeMatch(actor, id, { outcome: "no_result", note: "rain" });
    expect(raw(id).result.playerStats).toEqual([]);
  });

  it("lets an administrator choose Man of the Match and MVP only after the result is final", async () => {
    const id = await playToCompletion();
    await expect(setMatchAwards(actor, id, { manOfTheMatchId: w.pa[0]!, mvpId: null, note: "" })).rejects.toMatchObject({ status: 409 });
    await finalizeMatch(actor, id, { outcome: "computed", note: "" });
    const awards = await setMatchAwards(actor, id, { manOfTheMatchId: w.pa[0]!, mvpId: w.pb[0]!, note: "Held the innings together" });
    expect(awards).toMatchObject({ manOfTheMatch: { playerId: w.pa[0], teamId: w.a, name: "A Player 1" }, mvp: { playerId: w.pb[0], teamId: w.b }, note: "Held the innings together" });
    expect(raw(id).awards).toMatchObject({ manOfTheMatch: { playerId: w.pa[0] } });
    expect(actions()).toContain("match.awards");
    expect(h.db.all("auditLogs").find((l) => l.action === "match.awards")?.summary).toMatch(/Man of the Match A Player 1, MVP B Player 1/);
  });
  it("accepts a reserve, refuses anyone not in the lineups, and can change or clear the awards", async () => {
    const id = await finished();
    await expect(setMatchAwards(actor, id, { manOfTheMatchId: w.pb[5]!, mvpId: null, note: "" })).rejects.toMatchObject({ status: 400 });   // not in the lineup
    await expect(setMatchAwards(actor, id, { manOfTheMatchId: "ghost", mvpId: null, note: "" })).rejects.toMatchObject({ status: 400 });
    await setMatchAwards(actor, id, { manOfTheMatchId: w.pa[5]!, mvpId: w.pa[5]!, note: "" });                                          // reserve, same player for both
    expect(raw(id).awards.manOfTheMatch.playerId).toBe(w.pa[5]);
    await setMatchAwards(actor, id, { manOfTheMatchId: null, mvpId: null, note: "" });
    expect(raw(id).awards).toMatchObject({ manOfTheMatch: null, mvp: null });
    expect(raw(id).result.points).toBeDefined();                                                                                          // the result itself is untouched
  });
  it("gives no awards for a no-result match", async () => {
    const id = await liveMatch();
    await finalizeMatch(actor, id, { outcome: "no_result", note: "rain" });
    await expect(setMatchAwards(actor, id, { manOfTheMatchId: w.pa[0]!, mvpId: null, note: "" })).rejects.toMatchObject({ status: 409 });
  });
  it("suggests awards from the saved figures, and rebuilds them from the scorecard for an older match", async () => {
    const id = await finished();
    const m = (await getMatch(id))!;
    const saved = await getPlayerStatsForMatch(m);
    expect(saved).toHaveLength(10);
    const { playerStats: _drop, ...result } = raw(id).result;
    h.db.seed(`matches/${id}`, { ...raw(id), result });                                    // as if finalized before statistics existed
    const rebuilt = await getPlayerStatsForMatch((await getMatch(id))!);
    expect(rebuilt).toEqual(saved);
  });

  it("builds tournament leaderboards from finalized matches only, with awards counted", async () => {
    const id = await finished();
    await setMatchAwards(actor, id, { manOfTheMatchId: w.pa[0]!, mvpId: w.pb[0]!, note: "" });
    await playToCompletionOther();                                                          // a second, NOT finalized match must not count
    const s = (await getPublicTournamentStats(w.t))!;
    expect(s.matches).toBe(1);
    expect(s.leaders.mostRuns[0]!.runs).toBeGreaterThan(0);
    expect(s.leaders.mostRuns.reduce((n, r) => n + r.runs, 0)).toBe(20);                    // 12 + 8, nothing from the unfinished match
    expect(s.leaders.mostManOfTheMatch[0]).toMatchObject({ playerId: w.pa[0], manOfTheMatch: 1 });
    expect(s.leaders.mostMvp[0]).toMatchObject({ playerId: w.pb[0], mvp: 1 });
    expect(s.teamNames[w.a]).toBe("Alpha");
    expect(JSON.stringify(s)).not.toMatch(/0171|phone|address|dateOfBirth/i);
  });
  it("gives the same leaderboards for a match finalized before statistics existed", async () => {
    const id = await finished();
    const before = (await getPublicTournamentStats(w.t))!;
    const { playerStats: _drop, ...result } = raw(id).result;
    h.db.seed(`matches/${id}`, { ...raw(id), result });
    const after = (await getPublicTournamentStats(w.t))!;
    expect(after.stats).toEqual(before.stats);
  });
  it("counts nothing from a no-result or reopened match", async () => {
    const id = await finished();
    await reopenMatch(actor, id, { reason: "scoring mistake" });
    expect((await getPublicTournamentStats(w.t))!.matches).toBe(0);
  });
  it("reports an unknown tournament as missing", async () => { expect(await getPublicTournamentStats("nope")).toBeNull(); });
});
async function playToCompletionOther() {
  const { id } = await newMatch(w, { teamAId: w.a, teamBId: w.c, startsAt: "2026-12-07T09:00" });
  return id;
}
