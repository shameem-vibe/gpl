import "server-only";
import { randomBytes } from "node:crypto";
import {
  AVAILABILITY_MESSAGES, buildApplicationReference, canApplicantRespond, registrationAvailability, STATUS_APPLICANT_HINT, STATUS_LABELS,
} from "@/domain/registration-rules";
import { todayInDhaka } from "@/domain/season-rules";
import { HttpError } from "@/lib/auth/guard";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { notify } from "@/lib/notifications";
import { getApplicationByReference, registrationKeyDoc, registrationRef, registrationRefDoc, toApplication } from "@/lib/repositories/registrations";
import { getSeason, seasonRef, toSeason } from "@/lib/repositories/seasons";
import { hmac, registrationSecret, safeEqual } from "@/lib/security/registration-secret";
import type { RegistrationFormData } from "@/lib/validation/registration";
import { auditIn } from "@/lib/services/shared";
import type { AuditActor } from "@/lib/repositories/audit";
import { paths } from "@/lib/firebase/paths";
import { REGISTRATION_CONSENT_VERSION } from "@/domain/registration-rules";
import type { PublicApplicationStatus } from "@/types/registration";

/** Public submissions have no admin identity. The audit entry says so explicitly. */
const PUBLIC_ACTOR: AuditActor = { uid: "public", email: null, role: null };

const NOT_OPEN = "Registration for this season is not open.";
const NO_MATCH = "We could not find an application with those details. Check the reference and the mobile number you applied with.";
const DUPLICATE = "An application for this player already exists for this season. If you have your reference number, use \"Track your application\".";

/**
 * Creates one application in ONE transaction: it re-checks the season, blocks duplicates, reserves a unique reference and
 * writes the application, its first history entry and the audit entry. Nothing is stored outside Firestore: the optional
 * photograph is only a link (already validated by the schema) kept on the application.
 * The season is decided by the server: the submitted seasonId is only a request that must pass the same availability
 * check (enabled, within dates, not locked) every time. Status, notes, player and team can never be set here.
 */
export async function submitApplication(
  input: RegistrationFormData, today: string = todayInDhaka(),
): Promise<{ reference: string; seasonId: string; seasonName: string }> {
  if (!registrationSecret()) throw new HttpError(503, "Registration is temporarily unavailable. Please try again later.");

  const pre = await getSeason(input.seasonId);
  if (!pre || registrationAvailability(pre, today) !== "open") throw new HttpError(409, pre ? AVAILABILITY_MESSAGES[registrationAvailability(pre, today)] : NOT_OPEN);

  const id = randomBytes(16).toString("hex"); // unguessable, matches the id pattern used everywhere else
  const out = await adminDb().runTransaction(async (tx) => {
    const season = toSeason(await tx.get(seasonRef(input.seasonId)));
    const state = season ? registrationAvailability(season, today) : null;
    if (!season || state !== "open") throw new HttpError(409, state ? AVAILABILITY_MESSAGES[state] : NOT_OPEN);

    const key = hmac("dup", `${input.seasonId}|${input.phoneNumber}|${input.dateOfBirth}`);
    if ((await tx.get(registrationKeyDoc(key))).exists) throw new HttpError(409, DUPLICATE);

    const candidates = [0, 1, 2].map(() => buildApplicationReference(season.year, randomBytes(8)));
    const taken = await tx.getAll(...candidates.map(registrationRefDoc));
    const reference = candidates.find((_, i) => !taken[i]?.exists);
    if (!reference) throw new HttpError(503, "Please try again in a moment.");

    tx.create(registrationRef(id), {
      applicationReference: reference, seasonId: input.seasonId, status: "submitted", playerId: null,
      fullName: input.fullName, nameLower: input.fullName.toLowerCase(), dateOfBirth: input.dateOfBirth,
      phoneNumber: input.phoneNumber, email: input.email, village: input.village, address: input.address,
      playingRole: input.playingRole, battingStyle: input.battingStyle, bowlingStyle: input.bowlingStyle,
      previousExperience: input.previousExperience, previousTeam: input.previousTeam,
      preferredJerseyNumber: input.preferredJerseyNumber, additionalInformation: input.additionalInformation,
      photoUrl: input.photoUrl,
      consentVersion: REGISTRATION_CONSENT_VERSION, consentAcceptedAt: serverTimestamp(),
      publicMessage: null, rejectionReason: null, responseCount: 0, lastApplicantResponseAt: null,
      submittedAt: serverTimestamp(), statusUpdatedAt: serverTimestamp(), reviewedAt: null, reviewedBy: null, approvedAt: null, rejectedAt: null,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1,
    });
    tx.create(registrationRefDoc(reference), { registrationId: id, seasonId: input.seasonId });
    tx.create(registrationKeyDoc(key), { registrationId: id, seasonId: input.seasonId });
    tx.create(adminDb().collection(paths.registrationHistory(id)).doc(), {
      type: "submitted", from: null, to: "submitted", byUid: null, byEmail: null, publicMessage: null, detail: null, at: serverTimestamp(),
    });
    // No name, phone or address in the audit log: the reference is enough to find the application.
    auditIn(tx, { actor: PUBLIC_ACTOR, action: "registration.submit", targetType: "registration", targetId: id, summary: `Application ${reference} submitted for ${season.name}` });
    return { reference, seasonId: season.id, seasonName: season.name };
  });
  void notify({ type: "application_submitted", applicationReference: out.reference, seasonId: out.seasonId });
  return out;
}

/** Reference + the mobile number used on the form. Any mismatch (unknown reference, wrong phone) gives the SAME answer. */
async function verifyApplicant(reference: string, phoneNumber: string) {
  const app = await getApplicationByReference(reference);
  const expected = hmac("phone", app?.phoneNumber ?? "00000000000");
  const given = hmac("phone", phoneNumber);
  if (!app || !safeEqual(expected, given)) throw new HttpError(404, NO_MATCH);
  return app;
}

export async function trackApplication(input: { reference: string; phoneNumber: string }): Promise<PublicApplicationStatus> {
  const app = await verifyApplicant(input.reference, input.phoneNumber);
  const season = await getSeason(app.seasonId);
  return {
    applicationReference: app.applicationReference,
    seasonName: season?.name ?? "",
    status: app.status,
    statusLabel: STATUS_LABELS[app.status],
    submittedAt: app.submittedAt,
    updatedAt: app.statusUpdatedAt,
    // Only text an administrator chose to show. Internal notes and applicant replies are never part of this response.
    message: app.status === "rejected" ? (app.rejectionReason ?? app.publicMessage) : app.publicMessage,
    canRespond: canApplicantRespond(app.status),
  };
}

export const applicantHint = (s: PublicApplicationStatus["status"]) => STATUS_APPLICANT_HINT[s];

/**
 * The applicant's answer to an information request. The original application is kept as it is: the reply is added to
 * its history and the application returns to the review queue (additional_info_requested -> submitted).
 * No new application is ever created for a correction.
 */
export async function respondToRequest(input: { reference: string; phoneNumber: string; message: string }): Promise<void> {
  const verified = await verifyApplicant(input.reference, input.phoneNumber);
  await adminDb().runTransaction(async (tx) => {
    const cur = toApplication(await tx.get(registrationRef(verified.id)));
    if (!cur) throw new HttpError(404, NO_MATCH);
    if (!canApplicantRespond(cur.status)) throw new HttpError(409, "The organisers have not asked for more information on this application.");
    tx.update(registrationRef(cur.id), {
      status: "submitted", statusUpdatedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      responseCount: cur.responseCount + 1, lastApplicantResponseAt: serverTimestamp(),
    });
    tx.create(adminDb().collection(paths.registrationHistory(cur.id)).doc(), {
      type: "applicant_response", from: "additional_info_requested", to: "submitted", byUid: null, byEmail: null,
      publicMessage: null, detail: input.message, at: serverTimestamp(),
    });
    auditIn(tx, { actor: PUBLIC_ACTOR, action: "registration.applicant_response", targetType: "registration", targetId: cur.id, summary: `Applicant replied on ${cur.applicationReference}` });
  });
}
