import "server-only";
import {
  ACTION_TARGET, canBeCurrent, canTransition, isSeasonDetailsLocked, SEASON_VIOLATION_MESSAGES, validateSeasonDates, type SeasonAction,
} from "@/domain/season-rules";
import { slugify } from "@/domain/ids";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { seasonRef, seasonsCol, toSeason } from "@/lib/repositories/seasons";
import { SEASON_STATUS_LABELS } from "@/lib/constants/league";
import type { CreateSeasonInput, UpdateSeasonInput } from "@/lib/validation/league";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { AuditAction } from "@/types/domain";

/** Singleton pointer doc. Every "set current" transaction reads and writes it, which serialises concurrent changes. */
const currentPointer = () => adminDb().collection(paths.settings).doc("currentSeason");
const EDITABLE = ["name", "year", "description", "startDate", "endDate", "registrationStartDate", "registrationEndDate", "logoUrl", "bannerUrl"] as const;

export async function createSeason(actor: AdminUser, input: CreateSeasonInput): Promise<{ id: string }> {
  const base = slugify(input.name, "season");
  return adminDb().runTransaction(async (tx) => {
    const ref = await allocateRef(tx, seasonsCol(), base);
    tx.create(ref, {
      ...input,
      status: "upcoming", isCurrent: false, registrationEnabled: false,
      createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid,
      schemaVersion: 1,
    });
    auditIn(tx, {
      actor: actorOf(actor), action: "season.create", targetType: "season", targetId: ref.id,
      summary: `Created season ${input.name} (${input.year})`,
    });
    return { id: ref.id };
  });
}

export async function updateSeason(actor: AdminUser, id: string, patch: UpdateSeasonInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toSeason(await tx.get(seasonRef(id)));
    if (!cur) throw notFound("Season");
    if (isSeasonDetailsLocked(cur.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.archived);
    const merged = { ...cur, ...patch };
    const dateError = validateSeasonDates(merged);
    if (dateError) throw new HttpError(400, dateError);
    const changes = diffChanges(cur as unknown as Record<string, unknown>, merged as unknown as Record<string, unknown>, EDITABLE);
    if (!Object.keys(changes).length) throw new HttpError(400, "Nothing changed.");
    tx.update(seasonRef(id), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "season.update", targetType: "season", targetId: id, summary: `Edited season ${cur.name}`, changes });
  });
}

const STATUS_AUDIT: Record<SeasonAction, AuditAction> = { activate: "season.activate", complete: "season.complete", archive: "season.archive" };

/** Forward-only lifecycle. Archiving also releases the "current" flag so an archived season is never current. */
export async function changeSeasonStatus(actor: AdminUser, id: string, action: SeasonAction): Promise<void> {
  const to = ACTION_TARGET[action];
  await adminDb().runTransaction(async (tx) => {
    const cur = toSeason(await tx.get(seasonRef(id)));
    if (!cur) throw notFound("Season");
    if (!canTransition(cur.status, to)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.invalid_transition);
    const pointer = await tx.get(currentPointer());
    const releaseCurrent = to === "archived" && cur.isCurrent;
    tx.update(seasonRef(id), { status: to, ...(releaseCurrent ? { isCurrent: false } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
    if (releaseCurrent && pointer.exists) tx.set(currentPointer(), { seasonId: null, updatedAt: serverTimestamp() });
    auditIn(tx, {
      actor: actorOf(actor), action: STATUS_AUDIT[action], targetType: "season", targetId: id,
      summary: `${cur.name}: ${SEASON_STATUS_LABELS[cur.status]} -> ${SEASON_STATUS_LABELS[to]}`,
      changes: { status: { from: cur.status, to }, ...(releaseCurrent ? { isCurrent: { from: "true", to: "false" } } : {}) },
    });
  });
}

/** Exactly one current season: the previous one is cleared in the same transaction. Historical data is not touched. */
export async function setCurrentSeason(actor: AdminUser, id: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toSeason(await tx.get(seasonRef(id)));
    if (!cur) throw notFound("Season");
    if (!canBeCurrent(cur.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.cannot_be_current);
    if (cur.isCurrent) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.already_current);
    await tx.get(currentPointer()); // lock: concurrent set-current calls conflict here even when no season is current yet
    const others = (await tx.get(seasonsCol().where("isCurrent", "==", true))).docs.filter((d) => d.id !== id);
    for (const o of others) tx.update(o.ref, { isCurrent: false, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    tx.update(seasonRef(id), { isCurrent: true, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    tx.set(currentPointer(), { seasonId: id, updatedAt: serverTimestamp() });
    auditIn(tx, {
      actor: actorOf(actor), action: "season.set_current", targetType: "season", targetId: id,
      summary: `Set ${cur.name} as the current season`,
      changes: { currentSeason: { from: others.map((o) => o.id).join(", ") || null, to: id } },
    });
  });
}

/**
 * Public registration is closed until an administrator switches it on here (and the dates allow it).
 * Only for seasons that are not completed or archived.
 */
export async function setRegistrationEnabled(actor: AdminUser, id: string, enabled: boolean): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toSeason(await tx.get(seasonRef(id)));
    if (!cur) throw notFound("Season");
    if (cur.status === "completed" || cur.status === "archived") throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);
    if (cur.registrationEnabled === enabled) throw new HttpError(400, "Nothing changed.");
    tx.update(seasonRef(id), { registrationEnabled: enabled, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, {
      actor: actorOf(actor), action: "season.registration_toggle", targetType: "season", targetId: id,
      summary: `${enabled ? "Opened" : "Closed"} player registration for ${cur.name}`,
      changes: { registrationEnabled: { from: String(cur.registrationEnabled), to: String(enabled) } },
    });
  });
}
