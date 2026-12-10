import "server-only";
import { unstable_cache } from "next/cache";
import { buildFeed } from "@/domain/scoring/feed";
import { aggregateTournamentStats, buildLeaderboards, type Leaderboards, type TournamentStats } from "@/domain/scoring/tournament-stats";
import { computeStandings, type FinalizedResult, type StandingRow } from "@/domain/scoring/standings";
import type { ScoreState } from "@/domain/scoring/types";
import { LEAGUE_TAG, PUBLIC_REVALIDATE_SECONDS } from "@/lib/constants/cache";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { getMatch, getPlayerStatsForMatch, getScorecard, listLiveMatches, listManualCommentary, listMatches, listRecentBalls } from "@/lib/repositories/matches";
import { toPublicTeam } from "@/lib/repositories/public-league";
import { getTeamsByIds } from "@/lib/repositories/teams";
import { getTournament } from "@/lib/repositories/tournaments";
import type { PublicTeam } from "@/types/league";
import type { CommentaryItem, Match } from "@/types/match";

/**
 * Public match data. Matches hold only public fields (the scorer and internal notes are in a private document), and only
 * published matches are returned. Lists are cached 60 s and invalidated on every management action (tag "league").
 * The ball-by-ball state is NOT cached here: viewers get it from Firestore listeners (or a 5 s polling route as fallback).
 */
const cached = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>, revalidate = PUBLIC_REVALIDATE_SECONDS) =>
  unstable_cache(fn, ["public-matches", name], { revalidate, tags: [LEAGUE_TAG] });

export interface MatchWithTeams { match: Match; teamA: PublicTeam | null; teamB: PublicTeam | null }

async function attachTeams(matches: Match[]): Promise<MatchWithTeams[]> {
  const ids = [...new Set(matches.flatMap((m) => [m.teamAId, m.teamBId]))];
  const teams = new Map((await getTeamsByIds(ids)).map((t) => [t.id, toPublicTeam(t)]));
  return matches.map((m) => ({ match: m, teamA: teams.get(m.teamAId) ?? null, teamB: teams.get(m.teamBId) ?? null }));
}

export interface PublicMatchFilter { tournamentId?: string; teamId?: string; seasonId?: string; status?: string; limit?: number }

export const getPublicMatches = cached("list", async (f: PublicMatchFilter): Promise<MatchWithTeams[]> =>
  !isAdminConfigured() ? [] : attachTeams(await listMatches({ ...f, publishedOnly: true, limit: f.limit ?? 200 })));

export const getPublicLiveMatches = cached("live", async (): Promise<MatchWithTeams[]> =>
  !isAdminConfigured() ? [] : attachTeams(await listLiveMatches()), 15);

export const getPublicMatch = cached("one", async (id: string): Promise<MatchWithTeams | null> => {
  if (!isAdminConfigured()) return null;
  const m = await getMatch(id);
  if (!m || !m.published) return null;
  return (await attachTeams([m]))[0] ?? null;
}, 30);

/** Home page slices: what is live, what is next and the latest results. */
export const getPublicHomeMatches = cached("home", async () => {
  if (!isAdminConfigured()) return { live: [] as MatchWithTeams[], upcoming: [] as MatchWithTeams[], results: [] as MatchWithTeams[] };
  const all = await listMatches({ publishedOnly: true, limit: 200 });
  const now = Date.now() - 6 * 3600_000;
  const upcoming = all.filter((m) => m.status === "scheduled" && new Date(m.startsAt).getTime() >= now).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 3);
  const results = all.filter((m) => m.status === "completed").slice(0, 3);
  const live = all.filter((m) => m.status === "live" || m.status === "innings_break");
  return { live: await attachTeams(live), upcoming: await attachTeams(upcoming), results: await attachTeams(results) };
}, 20);

export interface StandingWithTeam extends StandingRow { team: PublicTeam | null }

/**
 * The points table, rebuilt on every refresh from the FINALIZED results stored on matches (never from live scores and never
 * from anything the browser sends). Only league-stage matches count. Because each result carries its own points and run
 * figures, a completed season's table never changes when tournament settings are edited later.
 */
export const getPublicStandings = cached("standings", async (tournamentId: string): Promise<{ rows: StandingWithTeam[]; played: number } | null> => {
  if (!isAdminConfigured()) return null;
  const t = await getTournament(tournamentId);
  if (!t) return null;
  const matches = (await listMatches({ tournamentId, publishedOnly: true })).filter((m) => m.finalized && m.stageType === "league" && m.result && m.status !== "cancelled");
  const results: FinalizedResult[] = matches.map((m) => ({
    teamAId: m.teamAId, teamBId: m.teamBId, type: m.result!.type, winnerTeamId: m.result!.winnerTeamId, points: m.result!.points, stats: m.result!.stats,
  }));
  const rows = computeStandings(t.participatingTeamIds, results);
  const teams = new Map((await getTeamsByIds(t.participatingTeamIds)).map((x) => [x.id, toPublicTeam(x)]));
  return { rows: rows.map((r) => ({ ...r, team: teams.get(r.teamId) ?? null })), played: matches.length };
});

export interface LiveSnapshot { state: ScoreState | null; feed: CommentaryItem[] }

/** Uncached read for first paint and the polling fallback. */
export async function readLiveSnapshot(matchId: string): Promise<LiveSnapshot> {
  if (!isAdminConfigured()) return { state: null, feed: [] };
  const [state, balls, manual] = await Promise.all([getScorecard(matchId), listRecentBalls(matchId, 80), listManualCommentary(matchId, 20)]);
  return { state, feed: buildFeed([...balls, ...manual]) };
}

export interface PublicTournamentStats {
  tournamentId: string; tournamentName: string; matches: number;
  stats: TournamentStats; leaders: Leaderboards; teamNames: Record<string, string>;
}

/**
 * Leaderboards for one tournament, built only from FINALIZED results of published matches (league and playoff). Each match
 * contributes the per-player figures saved when it was finalized; Man of the Match and MVP come from the match awards.
 * No-result and abandoned matches contribute nothing. Cached like the points table.
 */
export const getPublicTournamentStats = cached("tournament-stats", async (tournamentId: string): Promise<PublicTournamentStats | null> => {
  if (!isAdminConfigured()) return null;
  const t = await getTournament(tournamentId);
  if (!t) return null;
  const finished = (await listMatches({ tournamentId, publishedOnly: true })).filter((m) => m.finalized && m.result && m.status !== "cancelled" && m.result.type !== "no_result" && m.result.type !== "abandoned");
  const inputs = await Promise.all(finished.map(async (m) => ({
    matchId: m.id, playerStats: await getPlayerStatsForMatch(m), manOfTheMatchId: m.awards?.manOfTheMatch?.playerId ?? null, mvpId: m.awards?.mvp?.playerId ?? null,
  })));
  const stats = aggregateTournamentStats(inputs);
  const teamNames: Record<string, string> = {};
  for (const m of finished) Object.assign(teamNames, m.teamNames);
  return { tournamentId, tournamentName: t.name, matches: inputs.length, stats, leaders: buildLeaderboards(stats, 10), teamNames };
});

export interface PublicStatsView { matches: number; leaders: Leaderboards; teamNames: Record<string, string> }

/**
 * Leaderboards for one season, or for one tournament of that season. Same rules as `getPublicTournamentStats` (published,
 * finalized matches only; no-result and abandoned matches contribute nothing), but it can span every tournament of a season
 * so the Stats page can be filtered season by season. Cached like the points table.
 */
export const getPublicStatsView = cached("stats-view", async (seasonId: string, tournamentId: string | null): Promise<PublicStatsView | null> => {
  if (!isAdminConfigured()) return null;
  const all = await listMatches(tournamentId ? { tournamentId, publishedOnly: true } : { seasonId, publishedOnly: true });
  const finished = all.filter((m) => m.seasonId === seasonId && m.finalized && m.result && m.status !== "cancelled" && m.result.type !== "no_result" && m.result.type !== "abandoned");
  const inputs = await Promise.all(finished.map(async (m) => ({
    matchId: m.id, playerStats: await getPlayerStatsForMatch(m), manOfTheMatchId: m.awards?.manOfTheMatch?.playerId ?? null, mvpId: m.awards?.mvp?.playerId ?? null,
  })));
  const teamNames: Record<string, string> = {};
  for (const m of finished) Object.assign(teamNames, m.teamNames);
  return { matches: inputs.length, leaders: buildLeaderboards(aggregateTournamentStats(inputs), 10), teamNames };
});
