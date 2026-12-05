import "server-only";
import { can } from "@/domain/permissions";
import { slugify } from "@/domain/ids";
import { battingFirstFrom, checkReadiness, fixtureConflict, formatLabelFor, isBeforeStart, isClosed, validateLineup } from "@/domain/match-rules";
import { isSeasonStructureLocked, SEASON_VIOLATION_MESSAGES } from "@/domain/season-rules";
import { pointsFor } from "@/domain/scoring/standings";
import { emptyScoreState } from "@/domain/scoring/types";
import { seasonTeamId } from "@/domain/ids";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { liveSummary } from "@/domain/scoring/summary";
import { matchesCol, matchPrivateRef, matchRef, scorecardRef, toMatch, toMatchPrivate } from "@/lib/repositories/matches";
import { playerRef, seasonPlayersCol, toSeasonPlayer, toPlayer } from "@/lib/repositories/players";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { seasonTeamRef, teamRef, toSeasonTeam, toTeam } from "@/lib/repositories/teams";
import { toTournament, tournamentRef } from "@/lib/repositories/tournaments";
import { toStaff, userRef } from "@/lib/repositories/users";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { CreateMatchInput, LineupInput, TossInput, UpdateMatchInput } from "@/lib/validation/match";
import type { Transaction } from "@/lib/firebase/admin";
import type { Match } from "@/types/match";
import type { Tournament } from "@/types/league";

type Tx = Transaction;

/** Loads the scorer account for assignment: it must exist, be active, and hold scoring:write. */
async function loadScorer(tx: Tx, uid: string): Promise<{ uid: string; name: string }> {
  const staff = toStaff(await tx.get(userRef(uid)));
  if (!staff || !staff.active || !can(staff.role, "scoring:write")) throw new HttpError(409, "That user cannot be assigned as a scorer (they must be an active staff member who can score).");
  return { uid, name: staff.displayName || staff.email };
}

async function loadTournament(tx: Tx, id: string): Promise<Tournament> {
  const t = toTournament(await tx.get(tournamentRef(id)));
  if (!t) throw notFound("Tournament");
  return t;
}
const legsOf = (t: Tournament) => (t.format === "round_robin" ? t.formatConfig.legs : t.format === "group_knockout" ? 1 : null);

async function assertSeasonOpen(tx: Tx, seasonId: string): Promise<void> {
  const season = toSeason(await tx.get(seasonRef(seasonId)));
  if (!season) throw notFound("Season");
  if (isSeasonStructureLocked(season.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);
}

async function assertTeamsPlay(t: Tournament, a: string, b: string): Promise<void> {
  if (a === b) throw new HttpError(400, "A match needs two different teams.");
  for (const id of [a, b]) if (!t.participatingTeamIds.includes(id)) throw new HttpError(409, "Both teams must be participating teams of this tournament.");
}

async function namesOf(tx: Tx, a: string, b: string): Promise<Record<string, string>> {
  const snaps = await tx.getAll(teamRef(a), teamRef(b));
  return Object.fromEntries(snaps.map((x) => [x.id, toTeam(x)?.name ?? "Team"]));
}

const seasonMatches = async (tx: Tx, seasonId: string) =>
  (await tx.get(matchesCol().where("seasonId", "==", seasonId).limit(500))).docs.map(toMatch).filter((m): m is Match => m !== null);

const toLite = (m: Match) => ({ id: m.id, teamAId: m.teamAId, teamBId: m.teamBId, startsAt: m.startsAt, status: m.status, tournamentId: m.tournamentId, stageType: m.stageType });

export async function createMatch(actor: AdminUser, input: CreateMatchInput): Promise<{ id: string }> {
  return adminDb().runTransaction(async (tx) => {
    const t = await loadTournament(tx, input.tournamentId);
    if (t.status !== "upcoming" && t.status !== "ongoing") throw new HttpError(409, "Matches can only be added to an upcoming or ongoing tournament.");
    await assertSeasonOpen(tx, t.seasonId);
    await assertTeamsPlay(t, input.teamAId, input.teamBId);
    const existing = await seasonMatches(tx, t.seasonId);
    const mine = existing.filter((m) => m.tournamentId === t.id);
    const number = input.matchNumber ?? (mine.reduce((n, m) => Math.max(n, m.matchNumber), 0) + 1);
    if (mine.some((m) => m.matchNumber === number)) throw new HttpError(409, `Match number ${number} is already used in this tournament.`);
    const clash = fixtureConflict({ ...input, stageType: input.stageType }, existing.map(toLite), legsOf(t));
    if (clash) throw new HttpError(409, clash);
    const scorer = input.scorerUid ? await loadScorer(tx, input.scorerUid) : null;
    const teamNames = await namesOf(tx, input.teamAId, input.teamBId);
    const overs = input.oversPerInnings ?? t.oversPerInnings;
    const ref = await allocateRef(tx, matchesCol(), slugify(`${t.id}-match-${number}`, `match-${number}`, 60));
    const rules = {
      oversPerInnings: overs, playersPerSide: t.playersPerSide, maxOversPerBowler: t.maxOversPerBowler !== null ? Math.min(t.maxOversPerBowler, overs) : null,
      ...t.scoringRules,
      minOversForResult: t.scoringRules.minOversForResult !== null ? Math.min(t.scoringRules.minOversForResult, overs) : null,
    };
    tx.create(ref, {
      seasonId: t.seasonId, tournamentId: t.id, matchNumber: number, title: input.title ?? `Match ${number}`, stageType: input.stageType, stage: input.stage,
      teamAId: input.teamAId, teamBId: input.teamBId, teamNames, startsAt: input.startsAt, venue: input.venue, ground: input.ground, formatLabel: formatLabelFor(overs),
      rules, officials: input.officials, hasScorer: Boolean(scorer), published: input.published, status: "scheduled", statusReason: "",
      lineups: {}, toss: null, battingFirstTeamId: null, live: null, result: null, finalized: false,
      createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
    });
    tx.create(matchPrivateRef(ref.id), { scorerUid: scorer?.uid ?? null, scorerName: scorer?.name ?? "", notes: input.notes, updatedAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "match.create", targetType: "match", targetId: ref.id, summary: `Created match ${number} (${input.teamAId} v ${input.teamBId}) in ${t.name}` });
    return { id: ref.id };
  });
}

/** Fields that define who plays, where and for how long: frozen once the match has started. */
const BEFORE_START_ONLY = ["matchNumber", "stageType", "teamAId", "teamBId", "startsAt", "oversPerInnings"] as const;
const PUBLIC_KEYS = ["matchNumber", "title", "stageType", "stage", "teamAId", "teamBId", "startsAt", "venue", "ground", "formatLabel", "officials", "published"] as const;

export async function updateMatch(actor: AdminUser, id: string, patch: UpdateMatchInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toMatch(await tx.get(matchRef(id)));
    if (!cur) throw notFound("Match");
    const priv = toMatchPrivate(await tx.get(matchPrivateRef(id)));
    if (isClosed(cur.status)) throw new HttpError(409, "A completed, abandoned or cancelled match is read-only.");
    const started = !isBeforeStart(cur.status);
    if (started) for (const k of BEFORE_START_ONLY) if (k in patch) throw new HttpError(409, "Teams, schedule, overs and match number cannot change once the match has started.");
    if (started && patch.published === false) throw new HttpError(409, "A match that has started cannot be unpublished.");

    const t = await loadTournament(tx, cur.tournamentId);
    await assertSeasonOpen(tx, cur.seasonId);
    const teamA = patch.teamAId ?? cur.teamAId, teamB = patch.teamBId ?? cur.teamBId;
    const teamsChanged = teamA !== cur.teamAId || teamB !== cur.teamBId;
    const timeChanged = patch.startsAt !== undefined && patch.startsAt !== cur.startsAt;
    const numberChanged = patch.matchNumber !== undefined && patch.matchNumber !== cur.matchNumber;
    const existing = teamsChanged || timeChanged || numberChanged || patch.stageType ? await seasonMatches(tx, cur.seasonId) : [];
    if (teamsChanged) await assertTeamsPlay(t, teamA, teamB);
    if (numberChanged && existing.some((m) => m.id !== id && m.tournamentId === cur.tournamentId && m.matchNumber === patch.matchNumber)) throw new HttpError(409, `Match number ${patch.matchNumber} is already used in this tournament.`);
    if (teamsChanged || timeChanged || patch.stageType) {
      const clash = fixtureConflict({ teamAId: teamA, teamBId: teamB, startsAt: patch.startsAt ?? cur.startsAt, tournamentId: cur.tournamentId, stageType: patch.stageType ?? cur.stageType }, existing.map(toLite), legsOf(t), id);
      if (clash) throw new HttpError(409, clash);
    }
    const scorerChanged = patch.scorerUid !== undefined && patch.scorerUid !== priv.scorerUid;
    const scorer = scorerChanged && patch.scorerUid ? await loadScorer(tx, patch.scorerUid) : null;

    const { scorerUid: _s, notes, oversPerInnings, ...pub } = patch; void _s;
    const next: Record<string, unknown> = { ...pub };
    const rules = { ...cur.rules };
    if (oversPerInnings !== undefined && oversPerInnings !== cur.rules.oversPerInnings) {
      rules.oversPerInnings = oversPerInnings;
      rules.maxOversPerBowler = t.maxOversPerBowler !== null ? Math.min(t.maxOversPerBowler, oversPerInnings) : null;
      rules.minOversForResult = t.scoringRules.minOversForResult !== null ? Math.min(t.scoringRules.minOversForResult, oversPerInnings) : null;
      next.rules = rules; next.formatLabel = formatLabelFor(oversPerInnings);
    }
    if (teamsChanged) { next.lineups = {}; next.toss = null; next.battingFirstTeamId = null; next.teamNames = await namesOf(tx, teamA, teamB); }
    if (timeChanged && cur.status === "postponed") { next.status = "scheduled"; next.statusReason = ""; }
    if (scorerChanged) next.hasScorer = Boolean(patch.scorerUid);

    const merged = { ...cur, ...next, ...(oversPerInnings !== undefined ? { oversPerInnings } : {}) } as unknown as Record<string, unknown>;
    const changes = diffChanges(cur as unknown as Record<string, unknown>, merged, [...PUBLIC_KEYS, "rules"]);
    if (scorerChanged) changes.scorer = { from: priv.scorerName || null, to: scorer?.name ?? null };
    if (notes !== undefined && notes !== priv.notes) changes.notes = { from: "(private)", to: "(private)" };
    if (!Object.keys(changes).length) throw new HttpError(400, "Nothing changed.");

    if (Object.keys(next).length) tx.update(matchRef(id), { ...next, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    if (scorerChanged || notes !== undefined) {
      tx.set(matchPrivateRef(id), { ...(scorerChanged ? { scorerUid: scorer?.uid ?? null, scorerName: scorer?.name ?? "" } : {}), ...(notes !== undefined ? { notes } : {}), updatedAt: serverTimestamp() }, { merge: true });
    }
    auditIn(tx, { actor: actorOf(actor), action: timeChanged ? "match.reschedule" : "match.update", targetType: "match", targetId: id, summary: `${timeChanged ? "Rescheduled" : "Edited"} match ${cur.matchNumber}`, changes });
  });
}

export async function changeMatchStatus(actor: AdminUser, id: string, action: "postpone" | "cancel" | "abandon", reason: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toMatch(await tx.get(matchRef(id)));
    if (!cur) throw notFound("Match");
    const t = await loadTournament(tx, cur.tournamentId);
    const allowed = { postpone: ["scheduled"], cancel: ["scheduled", "postponed"], abandon: ["scheduled", "live", "innings_break"] }[action];
    if (!allowed.includes(cur.status)) throw new HttpError(409, `A ${cur.status.replace("_", " ")} match cannot be ${{ postpone: "postponed", cancel: "cancelled", abandon: "abandoned" }[action]}.`);
    const status = action === "postpone" ? "postponed" : action === "cancel" ? "cancelled" : "abandoned";
    const patch: Record<string, unknown> = { status, statusReason: reason, updatedAt: serverTimestamp(), updatedBy: actor.uid };
    if (action === "abandon") {
      // an abandoned match is final: both sides receive the no-result points and it adds nothing to net run rate
      patch.finalized = true;
      patch.result = {
        type: "abandoned", winnerTeamId: null, margin: null, marginUnit: null, text: `Match abandoned: ${reason}`, note: reason, finalizedAt: new Date().toISOString(),
        points: pointsFor("abandoned", null, cur.teamAId, cur.teamBId, { win: t.pointsForWin, tie: t.pointsForTie, noResult: t.pointsForNoResult, loss: t.pointsForLoss }), stats: null,
      };
    }
    tx.update(matchRef(id), patch as Record<string, never>);
    auditIn(tx, { actor: actorOf(actor), action: "match.status_change", targetType: "match", targetId: id, summary: `Match ${cur.matchNumber}: ${cur.status} -> ${status} (${reason})`, changes: { status: { from: cur.status, to: status } } });
  });
}

export async function setLineup(actor: AdminUser, id: string, input: LineupInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toMatch(await tx.get(matchRef(id)));
    if (!cur) throw notFound("Match");
    if (!isBeforeStart(cur.status)) throw new HttpError(409, "The playing XI cannot be changed once the match has started.");
    if (input.teamId !== cur.teamAId && input.teamId !== cur.teamBId) throw new HttpError(409, "That team is not playing in this match.");
    const st = toSeasonTeam(await tx.get(seasonTeamRef(seasonTeamId(cur.seasonId, input.teamId))));
    if (!st || st.status !== "registered") throw new HttpError(409, "That team is not registered in this season.");
    const mates = (await tx.get(seasonPlayersCol().where("seasonId", "==", cur.seasonId).where("teamId", "==", input.teamId))).docs
      .map(toSeasonPlayer).filter((p) => p !== null && p.registrationStatus === "approved" && p.participationStatus === "active");
    const squad = new Set(mates.map((p) => p!.playerId));
    const bad = validateLineup({ xiIds: input.xi, reserveIds: input.reserves, captainId: input.captainId, wicketkeeperId: input.wicketkeeperId }, squad, cur.rules.playersPerSide);
    if (bad) throw new HttpError(400, bad);
    const chosen = [...input.xi, ...input.reserves];
    const players = new Map((await tx.getAll(...chosen.map((p) => playerRef(p)))).map((s) => [s.id, toPlayer(s)]));
    for (const pid of chosen) if (players.get(pid)?.status !== "active") throw new HttpError(409, "Only active players can be selected.");
    const entry = (pid: string) => ({ id: pid, name: players.get(pid)!.fullName });
    const lineup = { xi: input.xi.map(entry), reserves: input.reserves.map(entry), captainId: input.captainId, wicketkeeperId: input.wicketkeeperId };
    tx.update(matchRef(id), { lineups: { ...cur.lineups, [input.teamId]: lineup }, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "match.lineup", targetType: "match", targetId: id, summary: `Set playing XI for ${input.teamId} in match ${cur.matchNumber}`, changes: { xi: { from: cur.lineups[input.teamId]?.xi.map((p) => p.id).join(", ") || null, to: input.xi.join(", ") } } });
  });
}

export async function setToss(actor: AdminUser, id: string, input: TossInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toMatch(await tx.get(matchRef(id)));
    if (!cur) throw notFound("Match");
    if (!isBeforeStart(cur.status)) throw new HttpError(409, "The toss cannot be changed once the match has started.");
    if (input.winnerTeamId !== cur.teamAId && input.winnerTeamId !== cur.teamBId) throw new HttpError(409, "The toss winner must be one of the two teams.");
    const battingFirst = battingFirstFrom(input, cur.teamAId, cur.teamBId);
    tx.update(matchRef(id), { toss: { winnerTeamId: input.winnerTeamId, decision: input.decision, note: input.note }, battingFirstTeamId: battingFirst, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "match.toss", targetType: "match", targetId: id, summary: `Toss: ${input.winnerTeamId} chose to ${input.decision}`, changes: { toss: { from: cur.toss ? `${cur.toss.winnerTeamId}:${cur.toss.decision}` : null, to: `${input.winnerTeamId}:${input.decision}` } } });
  });
}

/** Admins start any ready match; a scorer can start only the match assigned to them. */
export async function startMatch(actor: AdminUser, id: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toMatch(await tx.get(matchRef(id)));
    if (!cur) throw notFound("Match");
    const priv = toMatchPrivate(await tx.get(matchPrivateRef(id)));
    if (!can(actor.role, "matches:manage") && !(can(actor.role, "scoring:write") && priv.scorerUid === actor.uid)) throw new HttpError(403, "Not allowed");
    const t = await loadTournament(tx, cur.tournamentId);
    const ready = checkReadiness(cur);
    if (!ready.ready) throw new HttpError(409, `The match is not ready to start: ${ready.missing[0]}`);
    const scorerOk = priv.scorerUid ? toStaff(await tx.get(userRef(priv.scorerUid))) : null;
    if (!scorerOk || !scorerOk.active || !can(scorerOk.role, "scoring:write")) throw new HttpError(409, "The assigned scorer account is not active. Assign another scorer.");
    const state = emptyScoreState();
    const live = liveSummary(state, { rules: cur.rules, teamAId: cur.teamAId, teamBId: cur.teamBId, battingFirstTeamId: cur.battingFirstTeamId ?? cur.teamAId, squads: {} }, cur.teamNames);
    tx.update(matchRef(id), { status: "live", live, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    tx.create(scorecardRef(id), JSON.parse(JSON.stringify(state)));
    if (t.status === "upcoming") tx.update(tournamentRef(t.id), { status: "ongoing", updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "match.start", targetType: "match", targetId: id, summary: `Started match ${cur.matchNumber}`, changes: { status: { from: cur.status, to: "live" } } });
  });
}
