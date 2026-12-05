import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { iso, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import { normalizeFormatConfig } from "@/domain/tournament-rules";
import { DEFAULT_SCORING_RULES, TOURNAMENT_FORMATS, TOURNAMENT_STATUSES, type Tournament, type TournamentStatus, type Venue } from "@/types/league";

export const tournamentsCol = () => adminDb().collection(paths.tournaments);
export const tournamentRef = (id: string) => tournamentsCol().doc(id);

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export function toTournament(d: DocumentSnapshot<DocumentData>): Tournament | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  const format = oneOf(TOURNAMENT_FORMATS, x.format, "round_robin");
  const venues: Venue[] = Array.isArray(x.venues)
    ? x.venues.filter((v): v is Venue => typeof v?.name === "string").map((v) => ({ name: v.name, address: str(v.address) }))
    : [];
  return {
    id: d.id,
    seasonId: str(x.seasonId),
    name: str(x.name),
    description: str(x.description),
    logoUrl: strOrNull(x.logoUrl),
    format,
    formatConfig: normalizeFormatConfig(format, x.formatConfig ?? {}),
    numberOfTeams: num(x.numberOfTeams, 2),
    oversPerInnings: num(x.oversPerInnings, 20),
    playersPerSide: num(x.playersPerSide, 11),
    maxOversPerBowler: typeof x.maxOversPerBowler === "number" ? x.maxOversPerBowler : null,
    pointsForWin: num(x.pointsForWin, 2),
    pointsForTie: num(x.pointsForTie, 1),
    pointsForNoResult: num(x.pointsForNoResult, 1),
    pointsForLoss: num(x.pointsForLoss, 0),
    scoringRules: {
      wideRuns: num(x.scoringRules?.wideRuns, DEFAULT_SCORING_RULES.wideRuns),
      noBallRuns: num(x.scoringRules?.noBallRuns, DEFAULT_SCORING_RULES.noBallRuns),
      freeHitOnNoBall: typeof x.scoringRules?.freeHitOnNoBall === "boolean" ? x.scoringRules.freeHitOnNoBall : DEFAULT_SCORING_RULES.freeHitOnNoBall,
      superOver: x.scoringRules?.superOver === true,
      minOversForResult: typeof x.scoringRules?.minOversForResult === "number" ? x.scoringRules.minOversForResult : null,
    },
    rules: str(x.rules),
    venues,
    participatingTeamIds: Array.isArray(x.participatingTeamIds) ? x.participatingTeamIds.filter((i: unknown): i is string => typeof i === "string") : [],
    status: oneOf(TOURNAMENT_STATUSES, x.status, "draft"),
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
    createdBy: strOrNull(x.createdBy),
  };
}

export async function getTournament(id: string): Promise<Tournament | null> {
  return toTournament(await tournamentRef(id).get());
}

/** Bounded read; a season has a handful of tournaments. */
export async function listTournaments(filter: { seasonId?: string; status?: TournamentStatus; q?: string } = {}): Promise<Tournament[]> {
  const base = tournamentsCol();
  const snap = await (filter.seasonId ? base.where("seasonId", "==", filter.seasonId) : base).limit(200).get();
  let all = snap.docs.map(toTournament).filter((t): t is Tournament => t !== null);
  if (filter.status) all = all.filter((t) => t.status === filter.status);
  const q = filter.q?.trim().toLowerCase();
  if (q) all = all.filter((t) => t.name.toLowerCase().includes(q));
  return all.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.name.localeCompare(b.name));
}
