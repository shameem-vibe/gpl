/** Player registration (Phase 4). Mirrors docs/DATABASE_SCHEMA.md. */
import type { BattingStyle, BowlingStyle, PlayingRole } from "@/types/league";

export const APPLICATION_STATUSES = ["submitted", "under_review", "approved", "rejected", "waitlisted", "additional_info_requested"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_ACTIONS = ["review", "approve", "reject", "waitlist", "request_info", "reopen"] as const;
export type ApplicationAction = (typeof APPLICATION_ACTIONS)[number];

export type HistoryEventType = "submitted" | "status_change" | "applicant_response" | "player_created" | "player_linked";
export interface HistoryEvent {
  id: string;
  type: HistoryEventType;
  from: ApplicationStatus | null;
  to: ApplicationStatus | null;
  /** admin uid; null when the applicant (or the system) caused the event */
  byUid: string | null;
  byEmail: string | null;
  /** text the applicant is allowed to see */
  publicMessage: string | null;
  /** applicant's own reply (admin-only) or other admin-only detail */
  detail: string | null;
  at: string | null;
}

export interface InternalNote { id: string; text: string; byUid: string; byEmail: string | null; at: string | null }

/** Admin view of one application. Contains personal data: server and permitted admins only. */
export interface Application {
  id: string;
  applicationReference: string;
  seasonId: string;
  playerId: string | null;
  status: ApplicationStatus;
  fullName: string;
  dateOfBirth: string;
  phoneNumber: string;
  email: string | null;
  village: string;
  address: string;
  playingRole: PlayingRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  previousExperience: string;
  previousTeam: string;
  preferredJerseyNumber: number | null;
  additionalInformation: string;
  consentVersion: string;
  /** optional link to a photograph hosted elsewhere (no file uploads) */
  photoUrl: string | null;
  publicMessage: string | null;
  rejectionReason: string | null;
  responseCount: number;
  lastApplicantResponseAt: string | null;
  submittedAt: string | null;
  statusUpdatedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
}

/** Row in the admin list. Deliberately has no phone, date of birth, email or address. */
export interface ApplicationSummary {
  id: string;
  applicationReference: string;
  seasonId: string;
  status: ApplicationStatus;
  fullName: string;
  village: string;
  playingRole: PlayingRole;
  submittedAt: string | null;
  hasUnreadResponse: boolean;
}

export interface ApplicationListQueryResult { items: ApplicationSummary[]; nextCursor: string | null; mode: "browse" | "name" | "phone" | "reference" }

export type ApplicationStats = Record<ApplicationStatus, number> & { total: number };

/** The ONLY shape returned to an applicant who verified with reference + phone. */
export interface PublicApplicationStatus {
  applicationReference: string;
  seasonName: string;
  status: ApplicationStatus;
  statusLabel: string;
  submittedAt: string | null;
  updatedAt: string | null;
  /** the latest message an administrator chose to show the applicant (never internal notes) */
  message: string | null;
  canRespond: boolean;
}

export type PlayerMatchStrength = "strong" | "possible";
export interface PlayerMatch {
  playerId: string;
  fullName: string;
  village: string;
  strength: PlayerMatchStrength;
  /** why it matched, e.g. ["Same date of birth", "Same mobile number"] */
  reasons: string[];
}

export interface OpenSeason { id: string; name: string; year: number; registrationEndDate: string; isCurrent: boolean }

export type RegistrationAvailabilityState = "disabled" | "not_started" | "open" | "closed";

export type { BattingStyle, BowlingStyle, PlayingRole };
