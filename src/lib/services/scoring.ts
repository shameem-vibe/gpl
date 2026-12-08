import "server-only";
import { isDeepStrictEqual } from "node:util";
import { isClosed, isInPlay } from "@/domain/match-rules";
import { can } from "@/domain/permissions";
import { contextOf as buildContext, playerNames } from "@/domain/scoring/context";
import { applyEvent, describeOutcome, replay, ScoringError, type ScoreState, type StoredEvent } from "@/domain/scoring";
import { computeResult, matchStats, type MatchResultCalc } from "@/domain/scoring/result";
import { pointsFor } from "@/domain/scoring/standings";
import { buildPlayerMatchStats, rosterOf, xiOf } from "@/domain/scoring/performance";
import { liveSummary, statusForPhase } from "@/domain/scoring/summary";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import {
  ballId, ballsCol, commentaryCol, keyRef, matchPrivateRef, matchRef, scorecardRef, toMatch, toMatchPrivate,
} from "@/lib/repositories/matches";
import { toTournament, tournamentRef } from "@/lib/repositories/tournaments";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";
import type { FinalizeInput, ReopenInput, ScoreSubmitInput, UndoInput } from "@/lib/validation/match";
import type { Transaction } from "@/lib/firebase/admin";
import type { Match, MatchPrivate } from "@/types/match";

type Tx = Transaction;

/** Only the assigned scorer (or a super admin) may enter scores. Being a scorer is not enough: it must be THIS match. */
/** Wraps the shared builder so a missing toss becomes a 409 instead of a crash. */
function contextOf(m: Match) {
  try { return buildContext(m); } catch (e) { throw new HttpError(409, e instanceof Error ? e.message : "The match is not ready."); }
}

function assertAssigned(actor: AdminUser, priv: MatchPrivate): void {
  if (!can(actor.role, "scoring:write")) throw new HttpError(403, "Not allowed");
  if (actor.role !== "superAdmin" && priv.scorerUid !== actor.uid) throw new HttpError(403, "This match is not assigned to you.");
}

const wrap = (e: unknown): never => {
  if (e instanceof ScoringError) throw new HttpError(e.code === "invalid_input" ? 400 : 409, e.message);
  throw e;
};
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

async function loadCard(tx: Tx, matchId: string): Promise<ScoreState> {
  const snap = await tx.get(scorecardRef(matchId));
  if (!snap.exists) throw new HttpError(409, "The match has not been started.");
  return snap.data() as ScoreState;
}

export interface ScoreResult { seq: number; duplicate: boolean }

/**
 * Records one scoring event. Everything happens in one transaction:
 *  1. idempotency: a repeated key returns the first answer and writes nothing,
 *  2. optimistic check: the console must have seen the latest sequence number,
 *  3. the pure engine validates and applies the event (a rejected event writes nothing),
 *  4. the event (with commentary), the derived scorecard and the compact scoreboard are written together.
 * Because the scorecard document is READ here, two simultaneous submissions conflict and Firestore retries the loser,
 * which then fails the sequence check instead of corrupting the totals.
 */
export async function submitScore(actor: AdminUser, matchId: string, input: ScoreSubmitInput): Promise<ScoreResult> {
  return adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    const priv = toMatchPrivate(await tx.get(matchPrivateRef(matchId)));
    assertAssigned(actor, priv);
    const seen = await tx.get(keyRef(matchId, input.idempotencyKey));
    if (seen.exists) return { seq: Number(seen.data()?.seq ?? 0), duplicate: true };
    if (m.finalized || !isInPlay(m.status)) throw new HttpError(409, "This match is not in play, so it cannot be scored.");
    const state = await loadCard(tx, matchId);
    if (state.lastSeq !== input.expectedSeq) throw new HttpError(409, "The scoreboard changed. Reload to see the latest ball before scoring.");

    const ctx = contextOf(m);
    const names = playerNames(m);
    let next: ScoreState, outcome;
    try { ({ state: next, outcome } = applyEvent(state, input.event, ctx)); } catch (e) { return wrap(e); }
    const seq = state.lastSeq + 1;
    next.lastSeq = seq;
    const name = (id: string | null | undefined) => (id ? names[id] ?? "Unknown" : "—");
    tx.create(ballsCol(matchId).doc(ballId(seq)), {
      seq, kind: "event", innings: outcome.inningsNumber, event: clean(input.event), label: outcome.label, overLabel: outcome.overLabel,
      commentary: describeOutcome(outcome, name), scorerUid: actor.uid, createdAt: serverTimestamp(),
    });
    tx.set(scorecardRef(matchId), clean(next));
    tx.update(matchRef(matchId), { live: clean(liveSummary(next, ctx, m.teamNames)), status: statusForPhase(next.phase), updatedAt: serverTimestamp() });
    tx.create(keyRef(matchId, input.idempotencyKey), { seq, createdAt: serverTimestamp() });
    return { seq, duplicate: false };
  });
}

async function readEvents(tx: Tx, matchId: string): Promise<StoredEvent[]> {
  const docs = (await tx.get(ballsCol(matchId).orderBy("seq", "asc"))).docs;
  return docs.map((d) => {
    const x = d.data();
    return typeof x.voids === "number" ? { seq: Number(x.seq), voids: x.voids } : { seq: Number(x.seq), event: x.event };
  });
}

/** The newest event that is neither a correction nor already cancelled. */
export function lastActive(events: readonly StoredEvent[]): StoredEvent | null {
  const voided = new Set(events.flatMap((e) => (e.voids !== undefined ? [e.voids] : [])));
  for (let i = events.length - 1; i >= 0; i--) { const e = events[i]!; if (e.voids === undefined && !voided.has(e.seq)) return e; }
  return null;
}

/**
 * Undo = append a correction record that cancels the newest active event, then rebuild the scorecard by replaying every
 * event. Nothing is deleted or edited: the cancelled ball stays in storage and the audit log records who undid it and why.
 */
export async function undoLastBall(actor: AdminUser, matchId: string, input: UndoInput): Promise<ScoreResult> {
  return adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    const priv = toMatchPrivate(await tx.get(matchPrivateRef(matchId)));
    if (!can(actor.role, "scoring:correct")) assertAssigned(actor, priv);
    const seen = await tx.get(keyRef(matchId, input.idempotencyKey));
    if (seen.exists) return { seq: Number(seen.data()?.seq ?? 0), duplicate: true };
    if (m.finalized) throw new HttpError(409, "This match is finalized. Reopen it before correcting the scores.");
    if (!isInPlay(m.status)) throw new HttpError(409, "This match is not in play.");
    const state = await loadCard(tx, matchId);
    if (state.lastSeq !== input.expectedSeq) throw new HttpError(409, "The scoreboard changed. Reload to see the latest ball before correcting.");
    const events = await readEvents(tx, matchId);
    const top = lastActive(events);
    if (!top) throw new HttpError(409, "There is nothing to undo.");
    const seq = state.lastSeq + 1;
    const ctx = contextOf(m);
    const rebuilt = replay([...events, { seq, voids: top.seq }], ctx);
    tx.create(ballsCol(matchId).doc(ballId(seq)), {
      seq, kind: "void", voids: top.seq, innings: 0, label: null, overLabel: "", commentary: "The previous ball was removed (scorer correction).", scorerUid: actor.uid, createdAt: serverTimestamp(),
    });
    tx.set(scorecardRef(matchId), clean(rebuilt));
    tx.update(matchRef(matchId), { live: clean(liveSummary(rebuilt, ctx, m.teamNames)), status: statusForPhase(rebuilt.phase), updatedAt: serverTimestamp() });
    tx.create(keyRef(matchId, input.idempotencyKey), { seq, createdAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "score.undo", targetType: "match", targetId: matchId, summary: `Undid event #${top.seq} in match ${m.matchNumber}: ${input.reason}`, changes: { event: { from: `#${top.seq}`, to: "cancelled" } } });
    return { seq, duplicate: false };
  });
}

/** Makes the result official, awards points and stores the figures standings are built from. Admin only (matches:manage). */
export async function finalizeMatch(actor: AdminUser, matchId: string, input: FinalizeInput): Promise<MatchResultCalc> {
  return adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    if (m.finalized) throw new HttpError(409, "This match is already finalized.");
    if (!isInPlay(m.status)) throw new HttpError(409, "Only a match that has been played can be finalized.");
    const t = toTournament(await tx.get(tournamentRef(m.tournamentId)));
    if (!t) throw notFound("Tournament");
    const state = await loadCard(tx, matchId);
    const names = m.teamNames;
    const ctx = contextOf(m);
    let res: MatchResultCalc | null;
    if (input.outcome === "no_result") res = { type: "no_result", winnerTeamId: null, margin: null, marginUnit: null, text: "No result" };
    else {
      res = computeResult(state, ctx, names);
      if (!res) throw new HttpError(409, "The match is not finished yet: both innings must be complete. Use \"No result\" if play cannot continue.");
    }
    const points = pointsFor(res.type, res.winnerTeamId, m.teamAId, m.teamBId, { win: t.pointsForWin, tie: t.pointsForTie, noResult: t.pointsForNoResult, loss: t.pointsForLoss });
    const stats = res.type === "no_result" ? null : clean(matchStats(state, ctx));
    // Per-player figures, saved with the result so tournament statistics only need the match documents. Nothing for "no result".
    const playerStats = res.type === "no_result" ? [] : clean(buildPlayerMatchStats(state, rosterOf(m), xiOf(m)));
    const live = { ...liveSummary(state, ctx, m.teamNames), provisionalResult: res.text };
    tx.update(matchRef(matchId), {
      status: "completed", finalized: true, live: clean(live), updatedAt: serverTimestamp(), updatedBy: actor.uid,
      result: { ...res, points, stats, playerStats, finalizedAt: new Date().toISOString(), note: input.note },
    });
    auditIn(tx, { actor: actorOf(actor), action: "match.finalize", targetType: "match", targetId: matchId, summary: `Finalized match ${m.matchNumber}: ${res.text}`, changes: { status: { from: m.status, to: "completed" }, result: { from: null, to: res.text } } });
    return res;
  });
}

/** Reopens a finalized match so it can be corrected. Needs scoring:correct; the old result is kept in the audit entry. */
export async function reopenMatch(actor: AdminUser, matchId: string, input: ReopenInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    if (!m.finalized || m.status !== "completed") throw new HttpError(409, "Only a finalized, completed match can be reopened.");
    const state = await loadCard(tx, matchId);
    tx.update(matchRef(matchId), { finalized: false, status: statusForPhase(state.phase), result: null, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "match.reopen", targetType: "match", targetId: matchId, summary: `Reopened match ${m.matchNumber}: ${input.reason}`, changes: { result: { from: m.result?.text ?? null, to: null } } });
  });
}

/** Manual commentary, tied to the innings and the last scored event it follows. Scorers: assigned match only. */
export async function addCommentary(actor: AdminUser, matchId: string, text: string): Promise<{ id: string }> {
  return adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    const priv = toMatchPrivate(await tx.get(matchPrivateRef(matchId)));
    if (actor.role === "scorer" && priv.scorerUid !== actor.uid) throw new HttpError(403, "This match is not assigned to you.");
    if (m.status === "scheduled" || m.status === "postponed" || m.status === "cancelled") throw new HttpError(409, "Commentary can be added once the match has started.");
    if (isClosed(m.status) && m.status !== "completed") throw new HttpError(409, "This match is closed.");
    const state = await loadCard(tx, matchId);
    const innings = state.innings[state.innings.length - 1];
    const ref = commentaryCol(matchId).doc();
    tx.create(ref, {
      afterSeq: state.lastSeq, innings: innings?.number ?? 0, overLabel: innings ? `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}` : "0.0",
      text, authorUid: actor.uid, createdAt: serverTimestamp(),
    });
    return { id: ref.id };
  });
}

/** Rebuilds the scorecard from the stored events and reports whether it matched. Repairs it when `repair` is set. */
export async function verifyScorecard(actor: AdminUser, matchId: string, repair: boolean): Promise<{ consistent: boolean }> {
  return adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    const stored = await loadCard(tx, matchId);
    const events = await readEvents(tx, matchId);
    const ctx = contextOf(m);
    const rebuilt = replay(events, ctx);
    const consistent = isDeepStrictEqual(clean(rebuilt), clean(stored));
    if (!consistent && repair) {
      tx.set(scorecardRef(matchId), clean(rebuilt));
      tx.update(matchRef(matchId), { live: clean(liveSummary(rebuilt, ctx, m.teamNames)), updatedAt: serverTimestamp() });
      auditIn(tx, { actor: actorOf(actor), action: "score.rebuild", targetType: "match", targetId: matchId, summary: `Rebuilt the scorecard of match ${m.matchNumber} from its events` });
    }
    return { consistent };
  });
}
