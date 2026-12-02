import "server-only";
import type { DocumentData, DocumentSnapshot, Query } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { normalizeReference, REFERENCE_PATTERN } from "@/domain/registration-rules";
import { iso, intOrNull, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import { phoneSchema } from "@/lib/validation/league";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES } from "@/types/league";
import {
  APPLICATION_STATUSES, type Application, type ApplicationListQueryResult, type ApplicationStats, type ApplicationStatus,
  type ApplicationSummary, type HistoryEvent, type InternalNote,
} from "@/types/registration";

export const registrationsCol = () => adminDb().collection(paths.registrations);
export const registrationRef = (id: string) => registrationsCol().doc(id);
export const registrationRefDoc = (reference: string) => adminDb().collection(paths.registrationRefs).doc(reference);
export const registrationKeyDoc = (key: string) => adminDb().collection(paths.registrationKeys).doc(key);

export function toApplication(d: DocumentSnapshot<DocumentData>): Application | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id,
    applicationReference: str(x.applicationReference),
    seasonId: str(x.seasonId),
    playerId: strOrNull(x.playerId),
    status: oneOf(APPLICATION_STATUSES, x.status, "submitted"),
    fullName: str(x.fullName),
    dateOfBirth: str(x.dateOfBirth),
    phoneNumber: str(x.phoneNumber),
    email: strOrNull(x.email),
    village: str(x.village),
    address: str(x.address),
    playingRole: oneOf(PLAYING_ROLES, x.playingRole, "batsman"),
    battingStyle: oneOf(BATTING_STYLES, x.battingStyle, "right_hand"),
    bowlingStyle: oneOf(BOWLING_STYLES, x.bowlingStyle, "none"),
    previousExperience: str(x.previousExperience),
    previousTeam: str(x.previousTeam),
    preferredJerseyNumber: intOrNull(x.preferredJerseyNumber),
    additionalInformation: str(x.additionalInformation),
    consentVersion: str(x.consentVersion),
    photoUrl: strOrNull(x.photoUrl),
    publicMessage: strOrNull(x.publicMessage),
    rejectionReason: strOrNull(x.rejectionReason),
    responseCount: typeof x.responseCount === "number" ? x.responseCount : 0,
    lastApplicantResponseAt: iso(x.lastApplicantResponseAt),
    submittedAt: iso(x.submittedAt),
    statusUpdatedAt: iso(x.statusUpdatedAt),
    reviewedAt: iso(x.reviewedAt),
    reviewedBy: strOrNull(x.reviewedBy),
    approvedAt: iso(x.approvedAt),
    rejectedAt: iso(x.rejectedAt),
  };
}

export function toSummary(d: DocumentSnapshot<DocumentData>): ApplicationSummary | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  const status = oneOf(APPLICATION_STATUSES, x.status, "submitted");
  return {
    id: d.id, applicationReference: str(x.applicationReference), seasonId: str(x.seasonId), status,
    fullName: str(x.fullName), village: str(x.village), playingRole: oneOf(PLAYING_ROLES, x.playingRole, "batsman"),
    submittedAt: iso(x.submittedAt), hasUnreadResponse: status === "submitted" && Number(x.responseCount ?? 0) > 0,
  };
}

export async function getApplication(id: string): Promise<Application | null> {
  return toApplication(await registrationRef(id).get());
}

/** Resolves a reference to an application through the `registrationRefs` index document (no query, no index). */
export async function getApplicationByReference(reference: string): Promise<Application | null> {
  const ref = await registrationRefDoc(normalizeReference(reference)).get();
  const id = ref.data()?.registrationId;
  return typeof id === "string" ? getApplication(id) : null;
}

export async function listHistory(id: string): Promise<HistoryEvent[]> {
  const snap = await adminDb().collection(paths.registrationHistory(id)).orderBy("at", "asc").limit(100).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      type: oneOf(["submitted", "status_change", "applicant_response", "player_created", "player_linked"] as const, x.type, "status_change"),
      from: x.from ? oneOf(APPLICATION_STATUSES, x.from, "submitted") : null,
      to: x.to ? oneOf(APPLICATION_STATUSES, x.to, "submitted") : null,
      byUid: strOrNull(x.byUid), byEmail: strOrNull(x.byEmail),
      publicMessage: strOrNull(x.publicMessage), detail: strOrNull(x.detail), at: iso(x.at),
    };
  });
}

export async function listNotes(id: string): Promise<InternalNote[]> {
  const snap = await adminDb().collection(paths.registrationNotes(id)).orderBy("at", "asc").limit(200).get();
  return snap.docs.map((d) => { const x = d.data(); return { id: d.id, text: str(x.text), byUid: str(x.byUid), byEmail: strOrNull(x.byEmail), at: iso(x.at) }; });
}

// ---------------- list / search / stats ----------------
export interface ApplicationFilter {
  seasonId?: string; status?: ApplicationStatus; q?: string; from?: string; to?: string;
  sort?: "newest" | "oldest" | "name"; after?: string | null; limit?: number;
}

const startOfDay = (d: string) => new Date(`${d}T00:00:00+06:00`);
const endOfDay = (d: string) => new Date(`${d}T23:59:59.999+06:00`);

/**
 * One function, four ways in:
 *  - reference (GPL-2026-...): direct lookup through the refs index document,
 *  - phone number: equality on `phoneNumber` (small result set, sorted in memory),
 *  - name: case-insensitive PREFIX search on `nameLower`, ordered by name (a date filter cannot be combined: Firestore allows
 *    a range on one field only, so the date range is ignored while a name is typed),
 *  - otherwise: equality filters plus an optional submission-date range, ordered by submission time.
 * Cursor pagination by document id. Composite indexes are in firebase/firestore.indexes.json.
 */
export async function listApplications(f: ApplicationFilter = {}): Promise<ApplicationListQueryResult> {
  const limit = Math.min(Math.max(f.limit ?? 25, 1), 50);
  const term = f.q?.trim() ?? "";
  const apply = (q: Query) => {
    let x = q;
    if (f.seasonId) x = x.where("seasonId", "==", f.seasonId);
    if (f.status) x = x.where("status", "==", f.status);
    return x;
  };
  const keep = (s: ApplicationSummary) => (!f.seasonId || s.seasonId === f.seasonId) && (!f.status || s.status === f.status);

  if (term && REFERENCE_PATTERN.test(normalizeReference(term))) {
    const a = await getApplicationByReference(term);
    const items = a ? [{ ...a, hasUnreadResponse: a.status === "submitted" && a.responseCount > 0 }].map((x) => ({
      id: x.id, applicationReference: x.applicationReference, seasonId: x.seasonId, status: x.status, fullName: x.fullName,
      village: x.village, playingRole: x.playingRole, submittedAt: x.submittedAt, hasUnreadResponse: x.hasUnreadResponse,
    })).filter(keep) : [];
    return { items, nextCursor: null, mode: "reference" };
  }

  const phone = /^[\d+\s-]{10,16}$/.test(term) ? phoneSchema.safeParse(term) : null;
  if (phone?.success) {
    const snap = await apply(registrationsCol()).where("phoneNumber", "==", phone.data).limit(50).get();
    const items = snap.docs.map(toSummary).filter((s): s is ApplicationSummary => s !== null)
      .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
    return { items, nextCursor: null, mode: "phone" };
  }

  let q = apply(registrationsCol());
  const lower = term.toLowerCase();
  const byName = lower !== "";
  if (byName) q = q.where("nameLower", ">=", lower).where("nameLower", "<=", `${lower}\uf8ff`).orderBy("nameLower");
  else {
    if (f.from) q = q.where("submittedAt", ">=", startOfDay(f.from));
    if (f.to) q = q.where("submittedAt", "<=", endOfDay(f.to));
    q = f.sort === "name" ? q.orderBy("nameLower") : q.orderBy("submittedAt", f.sort === "oldest" ? "asc" : "desc");
  }
  if (f.after) {
    const cursor = await registrationRef(f.after).get();
    if (cursor.exists) q = q.startAfter(cursor);
  }
  const docs = (await q.limit(limit + 1).get()).docs;
  const page = docs.slice(0, limit);
  return {
    items: page.map(toSummary).filter((s): s is ApplicationSummary => s !== null),
    nextCursor: docs.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    mode: byName ? "name" : "browse",
  };
}

/** Real counts from Firestore (aggregation queries: one read per 1,000 index entries). */
export async function getApplicationStats(seasonId?: string): Promise<ApplicationStats> {
  const base = () => (seasonId ? registrationsCol().where("seasonId", "==", seasonId) : (registrationsCol() as Query));
  const counts = await Promise.all(APPLICATION_STATUSES.map(async (s) => [s, (await base().where("status", "==", s).count().get()).data().count] as const));
  const stats = Object.fromEntries(counts) as Record<ApplicationStatus, number>;
  return { ...stats, total: counts.reduce((n, [, c]) => n + c, 0) };
}
