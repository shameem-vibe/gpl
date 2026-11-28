import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { getAllChunked, iso, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import { SEASON_TEAM_STATUSES, TEAM_STATUSES, type SeasonTeam, type Team, type TeamStatus } from "@/types/league";

export const teamsCol = () => adminDb().collection(paths.teams);
export const teamRef = (id: string) => teamsCol().doc(id);
export const seasonTeamsCol = () => adminDb().collection(paths.seasonTeams);
export const seasonTeamRef = (id: string) => seasonTeamsCol().doc(id);

export function toTeam(d: DocumentSnapshot<DocumentData>): Team | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id,
    name: str(x.name),
    shortName: str(x.shortName),
    logoUrl: strOrNull(x.logoUrl),
    primaryColor: str(x.primaryColor, "#D4A93C"),
    secondaryColor: str(x.secondaryColor, "#FFFFFF"),
    description: str(x.description),
    ownerName: str(x.ownerName),
    status: oneOf(TEAM_STATUSES, x.status, "active"),
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
    createdBy: strOrNull(x.createdBy),
  };
}

export async function getTeam(id: string): Promise<Team | null> {
  return toTeam(await teamRef(id).get());
}

export async function getTeamsByIds(ids: string[]): Promise<Team[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  const snaps = await getAllChunked(unique.map(teamRef));
  return snaps.map(toTeam).filter((t): t is Team => t !== null);
}

/** Bounded read (a village league has tens of teams); search and filtering happen in memory. */
export async function listTeams(filter: { q?: string; status?: TeamStatus } = {}): Promise<Team[]> {
  const snap = await teamsCol().orderBy("name").limit(500).get();
  let all = snap.docs.map(toTeam).filter((t): t is Team => t !== null);
  if (filter.status) all = all.filter((t) => t.status === filter.status);
  const q = filter.q?.trim().toLowerCase();
  if (q) all = all.filter((t) => t.name.toLowerCase().includes(q) || t.shortName.toLowerCase().includes(q));
  return all;
}

export function toSeasonTeam(d: DocumentSnapshot<DocumentData>): SeasonTeam | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id,
    seasonId: str(x.seasonId),
    teamId: str(x.teamId),
    ownerName: str(x.ownerName),
    captainPlayerId: strOrNull(x.captainPlayerId),
    viceCaptainPlayerId: strOrNull(x.viceCaptainPlayerId),
    squadSize: typeof x.squadSize === "number" ? x.squadSize : 0,
    status: oneOf(SEASON_TEAM_STATUSES, x.status, "registered"),
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
  };
}

export async function getSeasonTeam(id: string): Promise<SeasonTeam | null> {
  return toSeasonTeam(await seasonTeamRef(id).get());
}

export async function listSeasonTeams(seasonId: string, opts: { includeWithdrawn?: boolean } = {}): Promise<SeasonTeam[]> {
  const snap = await seasonTeamsCol().where("seasonId", "==", seasonId).limit(100).get();
  const all = snap.docs.map(toSeasonTeam).filter((t): t is SeasonTeam => t !== null);
  return opts.includeWithdrawn ? all : all.filter((t) => t.status === "registered");
}

export async function listTeamSeasons(teamId: string): Promise<SeasonTeam[]> {
  const snap = await seasonTeamsCol().where("teamId", "==", teamId).limit(100).get();
  return snap.docs.map(toSeasonTeam).filter((t): t is SeasonTeam => t !== null);
}
