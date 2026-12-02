import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { iso, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import { SEASON_STATUSES, type Season, type SeasonOverview, type SeasonStatus } from "@/types/league";

export const seasonsCol = () => adminDb().collection(paths.seasons);
export const seasonRef = (id: string) => seasonsCol().doc(id);

export function toSeason(d: DocumentSnapshot<DocumentData>): Season | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id,
    name: str(x.name),
    year: typeof x.year === "number" ? x.year : 0,
    description: str(x.description),
    logoUrl: strOrNull(x.logoUrl),
    bannerUrl: strOrNull(x.bannerUrl),
    startDate: str(x.startDate),
    endDate: str(x.endDate),
    registrationStartDate: str(x.registrationStartDate),
    registrationEndDate: str(x.registrationEndDate),
    registrationEnabled: x.registrationEnabled === true, // missing (seasons made before Phase 4) means closed: fail safe
    status: oneOf(SEASON_STATUSES, x.status, "upcoming"),
    isCurrent: x.isCurrent === true,
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
    createdBy: strOrNull(x.createdBy),
  };
}

export async function getSeason(id: string): Promise<Season | null> {
  return toSeason(await seasonRef(id).get());
}

/** The league has tens of seasons at most, so one bounded read plus in-memory search/filter is simplest and cheapest. */
export async function listSeasons(filter: { q?: string; status?: SeasonStatus } = {}): Promise<Season[]> {
  const snap = await seasonsCol().orderBy("startDate", "desc").limit(200).get();
  let all = snap.docs.map(toSeason).filter((s): s is Season => s !== null);
  if (filter.status) all = all.filter((s) => s.status === filter.status);
  const q = filter.q?.trim().toLowerCase();
  if (q) all = all.filter((s) => s.name.toLowerCase().includes(q) || String(s.year).includes(q));
  return all;
}

export async function getCurrentSeason(): Promise<Season | null> {
  const snap = await seasonsCol().where("isCurrent", "==", true).limit(1).get();
  const doc = snap.docs[0];
  return doc ? toSeason(doc) : null;
}

/** Aggregate count queries: one read per 1,000 index entries, so cheap even for large seasons. */
export async function getSeasonOverview(id: string): Promise<SeasonOverview> {
  const db = adminDb();
  const [t, p, tn] = await Promise.all([
    db.collection(paths.seasonTeams).where("seasonId", "==", id).where("status", "==", "registered").count().get(),
    db.collection(paths.seasonPlayers).where("seasonId", "==", id).where("registrationStatus", "==", "approved").count().get(),
    db.collection(paths.tournaments).where("seasonId", "==", id).count().get(),
  ]);
  return { teams: t.data().count, players: p.data().count, tournaments: tn.data().count };
}
