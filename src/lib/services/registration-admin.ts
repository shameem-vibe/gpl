import "server-only";
import {
  ACTION_TARGET, canApply, classifyMatch, STATUS_LABELS, validateActionText,
} from "@/domain/registration-rules";
import { seasonPlayerId, slugify } from "@/domain/ids";
import { isSeasonStructureLocked, SEASON_VIOLATION_MESSAGES } from "@/domain/season-rules";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { notify, type NotificationType } from "@/lib/notifications";
import { findMatches, readPlayerIdentity, txReader, directReader } from "@/lib/repositories/player-matching";
import { playerPrivateRef, playerRef, seasonPlayerRef, toSeasonPlayer } from "@/lib/repositories/players";
import { getApplication, registrationKeyDoc, registrationRef, toApplication } from "@/lib/repositories/registrations";
import { getSeason, seasonRef, toSeason } from "@/lib/repositories/seasons";
import { hmac } from "@/lib/security/registration-secret";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";
import { buildPlayerDocs } from "@/lib/services/players";
import { randomSuffix } from "@/lib/utils/random";
import type { CreatePlayerInput } from "@/lib/validation/league";
import type { AuditAction } from "@/types/domain";
import type { Application, ApplicationAction } from "@/types/registration";

const AUDIT: Record<ApplicationAction, AuditAction> = {
  review: "registration.review", approve: "registration.approve", reject: "registration.reject",
  waitlist: "registration.waitlist", request_info: "registration.request_info", reopen: "registration.reopen",
};
const NOTIFY: Record<ApplicationAction, NotificationType> = {
  review: "application_status_changed", approve: "application_approved", reject: "application_rejected",
  waitlist: "application_status_changed", request_info: "application_info_requested", reopen: "application_status_changed",
};

/** One lock document read and written by every approval, so two approvals can never run at the same time. */
const approvalLock = () => adminDb().collection(paths.settings).doc("registrationApproval");
const historyCol = (id: string) => adminDb().collection(paths.registrationHistory(id));
const dupKey = (a: Pick<Application, "seasonId" | "phoneNumber" | "dateOfBirth">) => hmac("dup", `${a.seasonId}|${a.phoneNumber}|${a.dateOfBirth}`);
const identityOf = (a: Application) => ({ fullName: a.fullName, dateOfBirth: a.dateOfBirth, phoneNumber: a.phoneNumber });

const ineligible = (a: Application, action: ApplicationAction) =>
  new HttpError(409, `That action is not available while the application is "${STATUS_LABELS[a.status]}"${action === "approve" ? "" : "."}`);

/** review / waitlist / request_info / reject / reopen. (Approval has its own, larger flow below.) */
export async function changeApplicationStatus(
  actor: AdminUser, id: string, input: { action: Exclude<ApplicationAction, "approve">; reason?: string | undefined; message?: string | undefined },
): Promise<void> {
  const { action } = input;
  const textError = validateActionText(action, input);
  if (textError) throw new HttpError(400, textError);
  const to = ACTION_TARGET[action];
  let notice: { reference: string; seasonId: string; message: string | null } | null = null;

  await adminDb().runTransaction(async (tx) => {
    const cur = toApplication(await tx.get(registrationRef(id)));
    if (!cur) throw notFound("Application");
    if (!canApply(action, cur.status)) throw ineligible(cur, action);

    const keyRef = registrationKeyDoc(dupKey(cur));
    const key = await tx.get(keyRef);
    // Re-opening a rejected application claims the "one live application per person" lock again. If the person has
    // meanwhile applied again, the claim is refused instead of creating two live applications.
    if (action === "reopen" && key.exists && key.data()?.registrationId !== id) {
      throw new HttpError(409, "This person has another live application for the season, so this one cannot be re-opened.");
    }

    const message = (action === "reject" ? input.reason : input.message)?.trim() || null;
    tx.update(registrationRef(id), {
      status: to, statusUpdatedAt: serverTimestamp(), reviewedAt: serverTimestamp(), reviewedBy: actor.uid,
      publicMessage: message, updatedAt: serverTimestamp(), updatedBy: actor.uid,
      ...(action === "reject" ? { rejectionReason: message, rejectedAt: serverTimestamp() } : {}),
      ...(action === "reopen" ? { rejectionReason: null, rejectedAt: null } : {}),
    });
    if (action === "reject") tx.delete(keyRef);
    if (action === "reopen") tx.set(keyRef, { registrationId: id, seasonId: cur.seasonId });
    tx.create(historyCol(id).doc(), {
      type: "status_change", from: cur.status, to, byUid: actor.uid, byEmail: actor.email, publicMessage: message, detail: null, at: serverTimestamp(),
    });
    auditIn(tx, {
      actor: actorOf(actor), action: AUDIT[action], targetType: "registration", targetId: id,
      summary: `${cur.applicationReference}: ${STATUS_LABELS[cur.status]} -> ${STATUS_LABELS[to]}`,
      changes: { status: { from: cur.status, to } },
    });
    notice = { reference: cur.applicationReference, seasonId: cur.seasonId, message };
  });
  if (notice) { const n = notice as { reference: string; seasonId: string; message: string | null }; void notify({ type: NOTIFY[action], applicationReference: n.reference, seasonId: n.seasonId, publicMessage: n.message }); }
}

/** Internal notes are append-only, live in their own subcollection and are never read by any applicant-facing code. */
export async function addInternalNote(actor: AdminUser, id: string, text: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toApplication(await tx.get(registrationRef(id)));
    if (!cur) throw notFound("Application");
    tx.create(adminDb().collection(paths.registrationNotes(id)).doc(), { text, byUid: actor.uid, byEmail: actor.email, at: serverTimestamp() });
    // The note text is deliberately NOT copied into the audit log.
    auditIn(tx, { actor: actorOf(actor), action: "registration.note", targetType: "registration", targetId: id, summary: `Internal note added on ${cur.applicationReference}` });
  });
}

/** What the admin sees before approving: who this might already be. Read-only. */
export const previewMatches = async (a: Application) => findMatches(identityOf(a), directReader);

/** Application -> the Phase 3 player schema. Additional information stays on the application (not copied to the profile). */
function toPlayerInput(a: Application): CreatePlayerInput {
  const exp = [a.previousExperience.trim(), a.previousTeam.trim() ? `Previous team or tournament: ${a.previousTeam.trim()}` : ""].filter(Boolean).join("\n");
  return {
    fullName: a.fullName, dateOfBirth: a.dateOfBirth, phoneNumber: a.phoneNumber, email: a.email, address: a.address, village: a.village,
    battingStyle: a.battingStyle, bowlingStyle: a.bowlingStyle, playingRole: a.playingRole, jerseyNumber: a.preferredJerseyNumber,
    biography: "", previousExperience: exp.slice(0, 1500), profileImageUrl: a.photoUrl,
  };
}

export interface ApprovalResult { playerId: string; created: boolean; alreadyApproved: boolean }

/**
 * Approval = authorise, verify identity, then ONE transaction that creates (or links) the permanent player, creates the
 * season participation and marks the application approved, with audit entries.
 *
 *  - Idempotent: approving an approved application returns the existing result and writes nothing.
 *  - Serialised: every approval reads and writes one lock document, so concurrent approvals cannot both create a player.
 *  - No duplicates: a NEW player is refused when a strong identity match exists (link instead); a LINK is accepted only
 *    when the chosen player's private profile matches strongly (date of birth plus name or phone). The check is repeated
 *    inside the transaction.
 *  - Season participation uses the deterministic `{seasonId}_{playerId}` id, so it cannot be duplicated.
 *  - No team is assigned. Existing player data is never overwritten; previous seasons are untouched.
 *  - The optional photograph is just a link: a NEW player gets the applicant's link as their profile photo; an existing
 *    player's photo is never replaced. No file is copied anywhere, so there is nothing outside Firestore to clean up.
 */
export async function approveApplication(
  actor: AdminUser, id: string, input: { linkPlayerId?: string | undefined; message?: string | undefined },
): Promise<ApprovalResult> {
  const pre = await getApplication(id);
  if (!pre) throw notFound("Application");
  if (pre.status === "approved" && pre.playerId) return { playerId: pre.playerId, created: false, alreadyApproved: true };
  if (!canApply("approve", pre.status)) throw ineligible(pre, "approve");
  const preSeason = await getSeason(pre.seasonId);
  if (!preSeason) throw notFound("Season");
  if (isSeasonStructureLocked(preSeason.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);

  const newPlayerId = `${slugify(pre.fullName, "player")}-${randomSuffix(6)}`;
  if (!input.linkPlayerId) {
    const { strong } = await findMatches(identityOf(pre), directReader);
    if (strong.length) throw new HttpError(409, `A matching player already exists (${strong[0]?.fullName}). Link this application to that player instead of creating a duplicate.`);
  }

  const result = await adminDb().runTransaction(async (tx): Promise<ApprovalResult> => {
    // ---------- reads (Firestore requires all reads before any write) ----------
    await tx.get(approvalLock());
    const reg = toApplication(await tx.get(registrationRef(id)));
    if (!reg) throw notFound("Application");
    if (reg.status === "approved" && reg.playerId) return { playerId: reg.playerId, created: false, alreadyApproved: true };
    if (!canApply("approve", reg.status)) throw ineligible(reg, "approve");
    const season = toSeason(await tx.get(seasonRef(reg.seasonId)));
    if (!season) throw notFound("Season");
    if (isSeasonStructureLocked(season.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);

    const reader = txReader(tx);
    let playerId: string;
    let created: boolean;
    if (input.linkPlayerId) {
      const existing = await readPlayerIdentity(reader, input.linkPlayerId);
      if (!existing) throw notFound("Player");
      if (classifyMatch(identityOf(reg), existing)?.strength !== "strong") {
        throw new HttpError(409, "This player's date of birth and name or mobile number do not match the application, so it cannot be linked. Correct the player's details first if they are wrong.");
      }
      playerId = input.linkPlayerId;
      created = false;
    } else {
      const { strong } = await findMatches(identityOf(reg), reader);
      if (strong.length) throw new HttpError(409, `A matching player already exists (${strong[0]?.fullName}). Link this application to that player instead of creating a duplicate.`);
      if ((await tx.get(playerRef(newPlayerId))).exists) throw new HttpError(409, "Please try again.");
      playerId = newPlayerId;
      created = true;
    }
    const spId = seasonPlayerId(reg.seasonId, playerId);
    const sp = toSeasonPlayer(await tx.get(seasonPlayerRef(spId)));

    // ---------- writes ----------
    if (created) {
      const docs = buildPlayerDocs(actor.uid, toPlayerInput(reg));
      tx.create(playerRef(playerId), docs.publicData);
      tx.create(playerPrivateRef(playerId), docs.privateData);
    }
    if (!sp) {
      tx.create(seasonPlayerRef(spId), {
        seasonId: reg.seasonId, playerId, teamId: null, jerseyNumber: reg.preferredJerseyNumber,
        registrationStatus: "approved", participationStatus: "active", auctionStatus: "not_listed",
        createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
      });
    } else if (sp.registrationStatus !== "approved" || sp.participationStatus !== "active") {
      // Re-applied after withdrawing or an earlier rejection: reactivate. Team, jersey and history are left as they are.
      tx.update(seasonPlayerRef(spId), { registrationStatus: "approved", participationStatus: "active", updatedAt: serverTimestamp(), updatedBy: actor.uid });
    }
    const message = input.message?.trim() || null;
    tx.update(registrationRef(id), {
      status: "approved", playerId, statusUpdatedAt: serverTimestamp(), reviewedAt: serverTimestamp(), reviewedBy: actor.uid,
      approvedAt: serverTimestamp(), publicMessage: message, updatedAt: serverTimestamp(), updatedBy: actor.uid,
    });
    tx.set(approvalLock(), { lastRegistrationId: id, updatedAt: serverTimestamp() });
    tx.create(historyCol(id).doc(), { type: "status_change", from: reg.status, to: "approved", byUid: actor.uid, byEmail: actor.email, publicMessage: message, detail: null, at: serverTimestamp() });
    tx.create(historyCol(id).doc(), { type: created ? "player_created" : "player_linked", from: null, to: null, byUid: actor.uid, byEmail: actor.email, publicMessage: null, detail: playerId, at: serverTimestamp() });
    auditIn(tx, {
      actor: actorOf(actor), action: "registration.approve", targetType: "registration", targetId: id,
      summary: `${reg.applicationReference}: ${STATUS_LABELS[reg.status]} -> Approved`, changes: { status: { from: reg.status, to: "approved" } },
    });
    auditIn(tx, {
      actor: actorOf(actor), action: created ? "registration.player_created" : "registration.player_linked", targetType: "player", targetId: playerId,
      summary: `${created ? "Created" : "Linked"} player ${playerId} from ${reg.applicationReference} for ${season.name}`,
    });
    return { playerId, created, alreadyApproved: false };
  });
  if (!result.alreadyApproved) void notify({ type: "application_approved", applicationReference: pre.applicationReference, seasonId: pre.seasonId, publicMessage: input.message?.trim() || null });
  return result;
}
