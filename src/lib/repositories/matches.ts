import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { buildPlayerMatchStats, rosterOf, xiOf, type PlayerMatchStat } from "@/domain/scoring/performance";
import type { ScoreState } from "@/domain/scoring/types";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { getAllChunked, iso, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import {
  MATCH_STATUSES, STAGE_TYPES, type CommentaryItem, type Lineup, type LiveScore, type Match, type MatchAwards, type MatchPrivate, type MatchResult, type Toss,
} from "@/types/match";

export const matchesCol = () => adminDb().collection(paths.matches);
export const matchRef = (id: string) => matchesCol().doc(id);
export const matchPrivateRef = (id: string) => adminDb().collection(paths.matchPrivate(id)).doc("config");
export const scorecardRef = (id: string) => adminDb().collection(paths.matchSnapshots(id)).doc("scorecard");
export const ballsCol = (id: string) => adminDb().collection(paths.matchBalls(id));
export const commentaryCol = (id: string) => adminDb().collection(paths.matchCommentary(id));
export const keyRef = (id: string, key: string) => adminDb().collection(paths.matchKeys(id)).doc(key);

/** Sequence numbers are zero-padded so document ids sort in scoring order and two writers can never create the same one. */
export const ballId = (seq: number) => String(seq).padStart(6, "0");

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const lineupOf = (x: Record<string, unknown> | undefined): Lineup | null => {
  if (!x) return null;
  const pl = (a: unknown) => (Array.isArray(a) ? a.filter((p): p is { id: string; name: string } => typeof p?.id === "string").map((p) => ({ id: p.id, name: str(p.name) })) : []);
  return { xi: pl(x.xi), reserves: pl(x.reserves), captainId: str(x.captainId), wicketkeeperId: str(x.wicketkeeperId) };
};

export function toMatch(d: DocumentSnapshot<DocumentData>): Match | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  const lineups: Record<string, Lineup> = {};
  for (const [k, v] of Object.entries((x.lineups ?? {}) as Record<string, Record<string, unknown>>)) { const l = lineupOf(v); if (l) lineups[k] = l; }
  const r = x.rules ?? {};
  const o = x.officials ?? {};
  return {
    id: d.id, seasonId: str(x.seasonId), tournamentId: str(x.tournamentId), matchNumber: num(x.matchNumber, 0), title: str(x.title),
    stageType: oneOf(STAGE_TYPES, x.stageType, "league"), stage: str(x.stage), teamAId: str(x.teamAId), teamBId: str(x.teamBId),
    teamNames: Object.fromEntries(Object.entries((x.teamNames ?? {}) as Record<string, unknown>).map(([k, v]) => [k, str(v)])),
    startsAt: str(x.startsAt), venue: str(x.venue), ground: str(x.ground), formatLabel: str(x.formatLabel),
    rules: {
      oversPerInnings: num(r.oversPerInnings, 20), playersPerSide: num(r.playersPerSide, 11), maxOversPerBowler: typeof r.maxOversPerBowler === "number" ? r.maxOversPerBowler : null,
      wideRuns: num(r.wideRuns, 1), noBallRuns: num(r.noBallRuns, 1), freeHitOnNoBall: r.freeHitOnNoBall !== false, superOver: r.superOver === true,
      minOversForResult: typeof r.minOversForResult === "number" ? r.minOversForResult : null,
    },
    officials: { umpire1: str(o.umpire1), umpire2: str(o.umpire2), thirdUmpire: str(o.thirdUmpire), referee: str(o.referee) },
    hasScorer: x.hasScorer === true, published: x.published === true, status: oneOf(MATCH_STATUSES, x.status, "scheduled"), statusReason: str(x.statusReason),
    lineups, toss: (x.toss ? { winnerTeamId: str(x.toss.winnerTeamId), decision: x.toss.decision === "bowl" ? "bowl" : "bat", note: str(x.toss.note) } : null) as Toss | null,
    battingFirstTeamId: strOrNull(x.battingFirstTeamId), live: (x.live ?? null) as LiveScore | null,
    result: x.result ? ({ ...x.result, finalizedAt: iso(x.result.finalizedAt) ?? (typeof x.result.finalizedAt === "string" ? x.result.finalizedAt : null) } as MatchResult) : null,
    awards: awardsOf(x.awards),
    finalized: x.finalized === true, createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}

function awardsOf(v: unknown): MatchAwards | null {
  if (!v || typeof v !== "object") return null;
  const a = v as Record<string, unknown>;
  const one = (p: unknown) => { const o = p as Record<string, unknown> | null; return o && typeof o.playerId === "string" ? { playerId: o.playerId, name: str(o.name), teamId: str(o.teamId) } : null; };
  return { manOfTheMatch: one(a.manOfTheMatch), mvp: one(a.mvp), note: str(a.note), updatedAt: iso(a.updatedAt) ?? (typeof a.updatedAt === "string" ? a.updatedAt : null) };
}

export function toMatchPrivate(d: DocumentSnapshot<DocumentData>): MatchPrivate {
  const x = d.data() ?? {};
  return { scorerUid: strOrNull(x.scorerUid), scorerName: str(x.scorerName), notes: str(x.notes) };
}

export async function getMatch(id: string): Promise<Match | null> { return toMatch(await matchRef(id).get()); }
export async function getMatchPrivate(id: string): Promise<MatchPrivate> { return toMatchPrivate(await matchPrivateRef(id).get()); }
export async function getScorecard(id: string): Promise<ScoreState | null> {
  const s = await scorecardRef(id).get();
  return s.exists ? (s.data() as ScoreState) : null;
}

export interface MatchFilter { seasonId?: string; tournamentId?: string; teamId?: string; status?: string; from?: string; to?: string; publishedOnly?: boolean; limit?: number }

/** Bounded read, filtered and sorted in memory (a season has tens to a few hundred matches). Newest date first by default. */
export async function listMatches(f: MatchFilter = {}): Promise<Match[]> {
  // Equality filters only, so NO composite index is needed: everything is sorted in memory below.
  // Only the unfiltered admin list orders in Firestore (a single-field index, which exists automatically).
  const q = f.seasonId ? matchesCol().where("seasonId", "==", f.seasonId)
    : f.tournamentId ? matchesCol().where("tournamentId", "==", f.tournamentId)
    : f.publishedOnly ? matchesCol().where("published", "==", true)
    : matchesCol().orderBy("startsAt", "desc");
  const snap = await q.limit(500).get();
  const now = Date.now();
  let all = snap.docs.map(toMatch).filter((m): m is Match => m !== null);
  if (f.publishedOnly) all = all.filter((m) => m.published);
  if (f.tournamentId) all = all.filter((m) => m.tournamentId === f.tournamentId);
  if (f.teamId) all = all.filter((m) => m.teamAId === f.teamId || m.teamBId === f.teamId);
  if (f.status === "upcoming") all = all.filter((m) => m.status === "scheduled" && new Date(m.startsAt).getTime() >= now);
  else if (f.status) all = all.filter((m) => m.status === f.status);
  if (f.from) all = all.filter((m) => m.startsAt.slice(0, 10) >= f.from!);
  if (f.to) all = all.filter((m) => m.startsAt.slice(0, 10) <= f.to!);
  all.sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return f.limit ? all.slice(0, f.limit) : all;
}

/** Live matches across all seasons (equality filters only, no composite index). */
export async function listLiveMatches(): Promise<Match[]> {
  const snap = await matchesCol().where("status", "in", ["live", "innings_break"]).limit(20).get();
  return snap.docs.map(toMatch).filter((m): m is Match => m !== null && m.published);
}

/** Private configs (scorer, notes) for a page of matches, in one batched read. Staff pages only. */
export async function getPrivateConfigs(ids: string[]): Promise<Map<string, MatchPrivate>> {
  const snaps = await getAllChunked(ids.map(matchPrivateRef));
  return new Map(snaps.map((s, i) => [ids[i]!, toMatchPrivate(s)]));
}

export async function listRecentBalls(matchId: string, limit: number): Promise<CommentaryItem[]> {
  const snap = await ballsCol(matchId).orderBy("seq", "desc").limit(limit).get();
  return snap.docs.flatMap((d) => {
    const x = d.data();
    return [{ id: d.id, kind: "ball" as const, seq: num(x.seq, 0), innings: num(x.innings, 0), overLabel: str(x.overLabel), text: str(x.commentary), label: strOrNull(x.label), voids: typeof x.voids === "number" ? x.voids : null, createdAt: iso(x.createdAt) }];
  });
}

/** Manual commentary, newest first. `seq` is the ball it follows plus 0.5 so it sorts straight after that ball. */
export async function listManualCommentary(matchId: string, limit: number): Promise<CommentaryItem[]> {
  const snap = await commentaryCol(matchId).orderBy("createdAt", "desc").limit(limit).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return { id: d.id, kind: "manual" as const, seq: num(x.afterSeq, 0) + 0.5, innings: num(x.innings, 0), overLabel: str(x.overLabel), text: str(x.text), label: null, voids: null, createdAt: iso(x.createdAt) };
  });
}

/**
 * Per-player figures for a finished match: the ones saved at finalization, or, for a match finalized before statistics existed,
 * rebuilt from its scorecard (read-only: nothing is written here).
 */
export async function getPlayerStatsForMatch(m: Match): Promise<PlayerMatchStat[]> {
  if (m.result?.playerStats && m.result.playerStats.length) return m.result.playerStats;
  if (!m.finalized || !m.result || m.result.type === "no_result" || m.result.type === "abandoned") return [];
  const state = await getScorecard(m.id);
  return state ? buildPlayerMatchStats(state, rosterOf(m), xiOf(m)) : [];
}
