import "server-only";
import { can } from "@/domain/permissions";
import { listSeasonPlayers, getPlayersByIds } from "@/lib/repositories/players";
import { listStaff } from "@/lib/repositories/users";
import { listMatches } from "@/lib/repositories/matches";
import type { LineupPlayer } from "@/types/match";

/** Approved, active members of a team's season squad, with names: the only players that can be picked for a match. */
export async function getTeamSquadOptions(seasonId: string, teamId: string): Promise<LineupPlayer[]> {
  const sps = (await listSeasonPlayers({ seasonId, teamId, registrationStatus: "approved", participationStatus: "active", limit: 100 })).items;
  const players = await getPlayersByIds(sps.map((s) => s.playerId));
  return players.filter((p) => p.status === "active").map((p) => ({ id: p.id, name: p.fullName })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Active staff who can score (scorers, admins, super admins) for the scorer drop-down. */
export async function listScorerOptions(): Promise<{ uid: string; label: string }[]> {
  return (await listStaff()).filter((s) => s.active && can(s.role, "scoring:write")).map((s) => ({ uid: s.uid, label: `${s.displayName || s.email} (${s.role})` }));
}

/** Recent and upcoming matches as drop-down options (used to attach streams and videos). */
export async function listMatchOptions(): Promise<{ id: string; label: string }[]> {
  return (await listMatches({ limit: 100 })).map((m) => ({ id: m.id, label: `#${m.matchNumber} ${m.teamNames[m.teamAId] ?? m.teamAId} v ${m.teamNames[m.teamBId] ?? m.teamBId} (${m.startsAt.slice(0, 10)})` }));
}
