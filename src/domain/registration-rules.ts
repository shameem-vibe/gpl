import { isSeasonStructureLocked } from "@/domain/season-rules";
import {
  APPLICATION_STATUSES, type ApplicationAction, type ApplicationStatus, type PlayerMatchStrength, type RegistrationAvailabilityState,
} from "@/types/registration";
import type { SeasonStatus } from "@/types/league";

/**
 * Application lifecycle.
 *  - approved is terminal (the player record now exists; fix details through the player tools).
 *  - rejected can be re-opened for review (a mistaken rejection must be recoverable).
 *  - an applicant's reply to an information request moves additional_info_requested -> submitted (see canApplicantRespond).
 */
export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  submitted: ["under_review", "approved", "rejected", "waitlisted", "additional_info_requested"],
  under_review: ["approved", "rejected", "waitlisted", "additional_info_requested"],
  waitlisted: ["under_review", "approved", "rejected", "additional_info_requested"],
  additional_info_requested: ["under_review", "approved", "rejected", "waitlisted"],
  rejected: ["under_review"],
  approved: [],
};

export const ACTION_TARGET: Record<ApplicationAction, ApplicationStatus> = {
  review: "under_review", approve: "approved", reject: "rejected", waitlist: "waitlisted", request_info: "additional_info_requested", reopen: "under_review",
};

/** "reopen" is the only way out of rejected, and "review" is not available from rejected. */
export function canApply(action: ApplicationAction, from: ApplicationStatus): boolean {
  if ((action === "reopen") !== (from === "rejected")) return false;
  return APPLICATION_TRANSITIONS[from].includes(ACTION_TARGET[action]);
}

export const availableActions = (from: ApplicationStatus): ApplicationAction[] =>
  (Object.keys(ACTION_TARGET) as ApplicationAction[]).filter((a) => canApply(a, from));

/** Statuses that hold the "one active application per person per season" lock. */
export const holdsDuplicateLock = (s: ApplicationStatus) => s !== "rejected";
export const canApplicantRespond = (s: ApplicationStatus) => s === "additional_info_requested";

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: "Submitted", under_review: "Under review", approved: "Approved", rejected: "Rejected",
  waitlisted: "Waitlisted", additional_info_requested: "More information needed",
};

/** What the applicant is told in plain words next to the status. */
export const STATUS_APPLICANT_HINT: Record<ApplicationStatus, string> = {
  submitted: "We have received your application. The organisers will review it soon.",
  under_review: "The organisers are reviewing your application.",
  approved: "Congratulations! You are approved for this season. Team selection happens later (for example through the player auction).",
  rejected: "Your application was not accepted this time.",
  waitlisted: "You are on the waiting list. We will contact you if a place becomes available.",
  additional_info_requested: "The organisers need more information from you. Please send a reply below.",
};

export const isApplicationStatus = (v: unknown): v is ApplicationStatus => typeof v === "string" && (APPLICATION_STATUSES as readonly string[]).includes(v);

export interface ActionInput { reason?: string | undefined; message?: string | undefined }
/** Required text per action. Returns a user-facing message or null. */
export function validateActionText(action: ApplicationAction, i: ActionInput): string | null {
  if (action === "reject" && (i.reason ?? "").trim().length < 3) return "Give a reason for rejecting. The applicant will see it.";
  if (action === "request_info" && (i.message ?? "").trim().length < 5) return "Say what information you need. The applicant will see it.";
  return null;
}

// ---------------- availability ----------------
export interface AvailabilityInput {
  status: SeasonStatus;
  registrationEnabled: boolean;
  registrationStartDate: string;
  registrationEndDate: string;
}
/**
 * Single source of truth for "can the public apply to this season right now". The server evaluates this itself on
 * every submission; the browser's idea of the season is never trusted.
 */
export function registrationAvailability(s: AvailabilityInput, today: string): RegistrationAvailabilityState {
  if (isSeasonStructureLocked(s.status)) return "closed";
  if (!s.registrationEnabled) return "disabled";
  if (today < s.registrationStartDate) return "not_started";
  if (today > s.registrationEndDate) return "closed";
  return "open";
}

export const AVAILABILITY_MESSAGES: Record<RegistrationAvailabilityState, string> = {
  disabled: "Player registration is not open for this season.",
  not_started: "Registration has not opened yet.",
  open: "Registration is open.",
  closed: "Registration for this season has closed.",
};

// ---------------- application reference ----------------
/** 32 characters without 0/O/1/I so a reference can be read aloud or copied from a screenshot without mistakes. */
export const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REFERENCE_PATTERN = /^GPL-\d{4}-[A-HJ-NP-Z2-9]{8}$/;

/** `bytes` must come from a CSPRNG (the service passes node:crypto randomBytes). 32 divides 256, so there is no modulo bias. */
export function buildApplicationReference(year: number, bytes: Uint8Array): string {
  const chars = Array.from(bytes.slice(0, 8), (b) => REFERENCE_ALPHABET[b % 32]).join("");
  return `GPL-${String(year).padStart(4, "0")}-${chars}`;
}
export const normalizeReference = (v: string) => v.trim().toUpperCase().replace(/\s+/g, "");

// ---------------- identity matching ----------------
const HONORIFICS = new Set(["md", "mohammad", "mohammed", "muhammad", "mst", "mt"]);
const nameTokens = (n: string) =>
  n.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((t) => t && !HONORIFICS.has(t));

export type NameRelation = "equal" | "subset" | "different";
export function compareNames(a: string, b: string): NameRelation {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length) return "different";
  const sx = new Set(x), sy = new Set(y);
  if (sx.size === sy.size && [...sx].every((t) => sy.has(t))) return "equal";
  const [small, big] = sx.size <= sy.size ? [sx, sy] : [sy, sx];
  return [...small].every((t) => big.has(t)) ? "subset" : "different";
}

export interface Identity { fullName: string; dateOfBirth: string; phoneNumber: string }

/**
 * strong   = almost certainly the same person: same date of birth AND (same name, or same phone with a compatible name).
 * possible = worth a look (same phone, or same date of birth) but could be a relative or a namesake.
 * Server rules: an application may be LINKED only to a strong match, and a NEW player may be created only when there
 * is no strong match. Possible matches are shown to the administrator as hints.
 */
export function classifyMatch(app: Identity, existing: Identity): { strength: PlayerMatchStrength; reasons: string[] } | null {
  const sameDob = app.dateOfBirth !== "" && app.dateOfBirth === existing.dateOfBirth;
  const samePhone = app.phoneNumber !== "" && app.phoneNumber === existing.phoneNumber;
  const name = compareNames(app.fullName, existing.fullName);
  const reasons = [
    ...(name === "equal" ? ["Same name"] : name === "subset" ? ["Similar name"] : []),
    ...(sameDob ? ["Same date of birth"] : []),
    ...(samePhone ? ["Same mobile number"] : []),
  ];
  if (sameDob && (name === "equal" || (samePhone && name === "subset"))) return { strength: "strong", reasons };
  if (samePhone || sameDob) return { strength: "possible", reasons };
  return null;
}

export const REGISTRATION_CONSENT_VERSION = "2026-11-v1";
