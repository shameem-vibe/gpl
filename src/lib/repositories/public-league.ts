import "server-only";
import { unstable_cache } from "next/cache";
import { seasonTeamId } from "@/domain/ids";
import { LEAGUE_TAG, PUBLIC_REVALIDATE_SECONDS } from "@/lib/constants/cache";
import { isAdminConfigured } from "@/lib/firebase/admin";
import {
  getPlayersByIds, listPlayerSeasons, listPlayers, listSeasonPlayers, toPublicProfile, playerRef,
} from "@/lib/repositories/players";
import { getCurrentSeason, getSeason, listSeasons } from "@/lib/repositories/seasons";
import { getSeasonTeam, getTeam, getTeamsByIds, listSeasonTeams, listTeamSeasons, listTeams } from "@/lib/repositories/teams";
import { getTournament, listTournaments } from "@/lib/repositories/tournaments";
import type {
  PlayerPublicProfile, PlayingRole, PublicSeason, PublicSquadMember, PublicTeam, PublicTournament, Season, Team, Tournament,
} from "@/types/league";

/**
 * Everything the public site reads about the league. Rules for this module:
 *  - returns sanitised shapes only (no createdBy/updatedAt, no private profile fields, no registration statuses),
 *  - hides drafts, inactive teams and inactive players,
 *  - is cached for 60 s and invalidated by the admin mutation routes (tag "league"), so visitors cost few reads.
 */
const cached = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) =>
  unstable_cache(fn, ["public-league", name], { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [LEAGUE_TAG] });

/** Explicit whitelists: a field added to the admin types later is NOT public until it is added here. */
export const toPublicSeason = (s: Season): PublicSeason => ({
  id: s.id, name: s.name, year: s.year, description: s.description, logoUrl: s.logoUrl, bannerUrl: s.bannerUrl, startDate: s.startDate, endDate: s.endDate,
  registrationStartDate: s.registrationStartDate, registrationEndDate: s.registrationEndDate, registrationEnabled: s.registrationEnabled, status: s.status, isCurrent: s.isCurrent,
});
export const toPublicTeam = (t: Team): PublicTeam => ({
  id: t.id, name: t.name, shortName: t.shortName, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor,
  description: t.description, ownerName: t.ownerName, status: t.status,
});
export const toPublicTournament = (t: Tournament): PublicTournament => ({
  id: t.id, seasonId: t.seasonId, name: t.name, description: t.description, logoUrl: t.logoUrl, format: t.format, formatConfig: t.formatConfig,
  numberOfTeams: t.numberOfTeams, oversPerInnings: t.oversPerInnings, playersPerSide: t.playersPerSide, maxOversPerBowler: t.maxOversPerBowler,
  pointsForWin: t.pointsForWin, pointsForTie: t.pointsForTie, pointsForNoResult: t.pointsForNoResult, pointsForLoss: t.pointsForLoss, scoringRules: t.scoringRules,
  rules: t.rules, venues: t.venues, participatingTeamIds: t.participatingTeamIds, status: t.status,
});

const publicProfile = (p: PlayerPublicProfile): PlayerPublicProfile => ({
  id: p.id, fullName: p.fullName, profileImageUrl: p.profileImageUrl, village: p.village, battingStyle: p.battingStyle, bowlingStyle: p.bowlingStyle,
  playingRole: p.playingRole, jerseyNumber: p.jerseyNumber, biography: p.biography, previousExperience: p.previousExperience, status: p.status,
});

export interface PublicSeasonTeam { team: PublicTeam; ownerName: string; captainName: string | null; squadSize: number }
export interface PublicPlayerSeason { season: PublicSeason; team: PublicTeam | null; jerseyNumber: number | null }

export const getPublicSeasons = cached("seasons", async (): Promise<PublicSeason[]> =>
  isAdminConfigured() ? (await listSeasons()).map(toPublicSeason) : []);

export const getPublicSeason = cached("season", async (id: string): Promise<PublicSeason | null> => {
  if (!isAdminConfigured()) return null;
  const s = await getSeason(id);
  return s ? toPublicSeason(s) : null;
});

export const getCurrentPublicSeason = cached("current-season", async (): Promise<PublicSeason | null> => {
  if (!isAdminConfigured()) return null;
  const s = await getCurrentSeason();
  return s ? toPublicSeason(s) : null;
});

export const getPublicSeasonTeams = cached("season-teams", async (seasonId: string): Promise<PublicSeasonTeam[]> => {
  if (!isAdminConfigured()) return [];
  const sts = await listSeasonTeams(seasonId);
  const teams = new Map((await getTeamsByIds(sts.map((s) => s.teamId))).map((t) => [t.id, t]));
  const names = new Map((await getPlayersByIds(sts.flatMap((s) => (s.captainPlayerId ? [s.captainPlayerId] : [])))).map((p) => [p.id, p.fullName]));
  return sts.flatMap((st) => {
    const t = teams.get(st.teamId);
    if (!t) return [];
    return [{ team: toPublicTeam(t), ownerName: st.ownerName, captainName: st.captainPlayerId ? names.get(st.captainPlayerId) ?? null : null, squadSize: st.squadSize }];
  }).sort((a, b) => a.team.name.localeCompare(b.team.name));
});

export const getPublicTeams = cached("teams", async (): Promise<PublicTeam[]> =>
  isAdminConfigured() ? (await listTeams({ status: "active" })).map(toPublicTeam) : []);

export const getPublicTeam = cached("team", async (id: string): Promise<PublicTeam | null> => {
  if (!isAdminConfigured()) return null;
  const t = await getTeam(id);
  return t ? toPublicTeam(t) : null; // inactive teams keep a page so past seasons still link somewhere
});

export const getPublicTeamSeasons = cached("team-seasons", async (teamId: string) => {
  if (!isAdminConfigured()) return [];
  const sts = (await listTeamSeasons(teamId)).filter((s) => s.status === "registered");
  const seasons = new Map((await listSeasons()).map((s) => [s.id, s]));
  const names = new Map((await getPlayersByIds(sts.flatMap((s) => (s.captainPlayerId ? [s.captainPlayerId] : [])))).map((p) => [p.id, p.fullName]));
  return sts.flatMap((st) => {
    const season = seasons.get(st.seasonId);
    return season ? [{ season: toPublicSeason(season), ownerName: st.ownerName, captainName: st.captainPlayerId ? names.get(st.captainPlayerId) ?? null : null, squadSize: st.squadSize }] : [];
  }).sort((a, b) => b.season.startDate.localeCompare(a.season.startDate));
});

export const getPublicSquad = cached("squad", async (seasonId: string, teamId: string): Promise<PublicSquadMember[]> => {
  if (!isAdminConfigured()) return [];
  const st = await getSeasonTeam(seasonTeamId(seasonId, teamId));
  if (!st || st.status !== "registered") return [];
  const sps = (await listSeasonPlayers({ seasonId, teamId, registrationStatus: "approved", participationStatus: "active", limit: 50 })).items;
  const players = new Map((await getPlayersByIds(sps.map((s) => s.playerId))).map((p) => [p.id, p]));
  return sps.flatMap((sp) => {
    const p = players.get(sp.playerId);
    if (!p || p.status === "inactive") return [];
    return [{ player: publicProfile(p), jerseyNumber: sp.jerseyNumber, isCaptain: st.captainPlayerId === p.id, isViceCaptain: st.viceCaptainPlayerId === p.id }];
  }).sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || Number(b.isViceCaptain) - Number(a.isViceCaptain) || a.player.fullName.localeCompare(b.player.fullName));
});

export const getPublicTournaments = cached("tournaments", async (seasonId?: string): Promise<PublicTournament[]> =>
  isAdminConfigured() ? (await listTournaments({ seasonId })).filter((t) => t.status !== "draft").map(toPublicTournament) : []);

export const getPublicTournament = cached("tournament", async (id: string): Promise<{ tournament: PublicTournament; season: PublicSeason | null; teams: PublicTeam[] } | null> => {
  if (!isAdminConfigured()) return null;
  const t = await getTournament(id);
  if (!t || t.status === "draft") return null;
  const [season, teams] = await Promise.all([getSeason(t.seasonId), getTeamsByIds(t.participatingTeamIds)]);
  return { tournament: toPublicTournament(t), season: season ? toPublicSeason(season) : null, teams: teams.map(toPublicTeam) };
});

export interface PublicPlayerPage { players: PlayerPublicProfile[]; nextCursor: string | null }


export const listPublicPlayers = cached("players", async (q: string, role: PlayingRole | "", after: string, limit: number): Promise<PublicPlayerPage> => {
  if (!isAdminConfigured()) return { players: [], nextCursor: null };
  const page = await listPlayers({ q, role: role || undefined, status: "active", after: after || null, limit });
  return { players: page.players.map(publicProfile), nextCursor: page.nextCursor };
});

export const getPublicPlayer = cached("player", async (id: string): Promise<{ player: PlayerPublicProfile; seasons: PublicPlayerSeason[] } | null> => {
  if (!isAdminConfigured()) return null;
  const snap = await playerRef(id).get();
  const profile = toPublicProfile(snap);
  if (!profile || profile.status === "inactive") return null;
  const sps = (await listPlayerSeasons(id)).filter((s) => s.registrationStatus === "approved" && s.participationStatus === "active");
  const seasons = new Map((await listSeasons()).map((s) => [s.id, s]));
  const teams = new Map((await getTeamsByIds(sps.flatMap((s) => (s.teamId ? [s.teamId] : [])))).map((t) => [t.id, t]));
  const history: PublicPlayerSeason[] = sps.flatMap((sp) => {
    const season = seasons.get(sp.seasonId);
    if (!season) return [];
    const team = sp.teamId ? teams.get(sp.teamId) : undefined;
    return [{ season: toPublicSeason(season), team: team ? toPublicTeam(team) : null, jerseyNumber: sp.jerseyNumber }];
  }).sort((a, b) => b.season.startDate.localeCompare(a.season.startDate));
  return { player: profile, seasons: history };
});

/** Sitemap input. Bounded: first 500 active players. */
export const getSitemapEntities = cached("sitemap", async () => {
  if (!isAdminConfigured()) return { seasons: [], tournaments: [], teams: [], players: [] } as { seasons: string[]; tournaments: string[]; teams: string[]; players: string[] };
  const [seasons, tournaments, teams, players] = await Promise.all([listSeasons(), listTournaments(), listTeams({ status: "active" }), listPlayers({ status: "active", limit: 50 })]);
  return { seasons: seasons.map((s) => s.id), tournaments: tournaments.filter((t) => t.status !== "draft").map((t) => t.id), teams: teams.map((t) => t.id), players: players.players.map((p) => p.id) };
});

