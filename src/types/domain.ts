/** Shared entity types. Mirrors docs/DATABASE_SCHEMA.md. Dates are ISO strings at the app boundary. */

export const ROLES = ["superAdmin", "admin", "scorer", "editor", "auctionManager"] as const;
export type Role = (typeof ROLES)[number];
export type ContentStatus = "draft" | "published";

/** Slim team reference used by match summaries (sample data until Phase 4). Full team types live in league.ts. */
export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  color: string;
  logoUrl?: string;
}

export interface AuctionSummary {
  status: "upcoming" | "live" | "completed";
  startsAt?: string;
  playersInPool: number;
  teams: number;
  purseBdt: number;
}

/** A staff account as shown in the admin UI. Dates are ISO strings. Never carries credentials. */
export interface StaffAccount {
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  active: boolean;
  createdAt: string | null;
  createdBy: string | null;
  updatedAt: string | null;
  lastLoginAt: string | null;
}

export type AuditAction =
  | "auth.login"
  | "auth.login_denied"
  | "auth.logout"
  | "user.create"
  | "user.update"
  | "user.role_change"
  | "user.deactivate"
  | "user.reactivate"
  | "user.reset_link_issued"
  | "season.create"
  | "season.update"
  | "season.activate"
  | "season.complete"
  | "season.archive"
  | "season.set_current"
  | "tournament.create"
  | "tournament.update"
  | "tournament.status_change"
  | "tournament.teams_update"
  | "settings.update"
  | "category.create"
  | "category.update"
  | "category.status_change"
  | "team.create"
  | "team.update"
  | "team.status_change"
  | "team.season_register"
  | "team.season_update"
  | "team.season_withdraw"
  | "player.create"
  | "player.update"
  | "player.status_change"
  | "player.season_enroll"
  | "player.season_update"
  | "squad.add"
  | "squad.remove"
  | "squad.transfer"
  | "squad.captain_change"
  | "image.upload"
  | "image.remove"
  | "season.registration_toggle"
  | "registration.submit"
  | "registration.applicant_response"
  | "registration.review"
  | "registration.approve"
  | "registration.reject"
  | "registration.waitlist"
  | "registration.request_info"
  | "registration.reopen"
  | "registration.note"
  | "registration.player_created"
  | "registration.player_linked"
  | "content.create"
  | "content.update"
  | "content.publish"
  | "content.unpublish"
  | "match.create"
  | "match.update"
  | "match.reschedule"
  | "match.status_change"
  | "match.lineup"
  | "match.toss"
  | "match.start"
  | "match.finalize"
  | "match.reopen"
  | "match.awards"
  | "player.import"
  | "score.undo"
  | "score.rebuild"
  | "auction.create"
  | "auction.update"
  | "auction.status_change"
  | "auction.team_add"
  | "auction.team_update"
  | "auction.team_remove"
  | "auction.purse_adjust"
  | "auction.pool_add"
  | "auction.pool_update"
  | "auction.pool_remove"
  | "auction.lot_select"
  | "auction.round_cancel"
  | "auction.sold"
  | "auction.unsold"
  | "auction.reopen"
  | "auction.sale_undo";

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string | null;
  actorRole: Role | null;
  action: AuditAction;
  targetType: "user" | "session" | "season" | "tournament" | "team" | "player" | "seasonTeam" | "seasonPlayer" | "image" | "registration" | "news" | "video" | "sponsor" | "stream" | "match" | "auction" | "playerCategory" | "settings";
  targetId: string;
  summary: string;
  /** Small before/after map. Must never contain secrets, tokens, links or passwords. */
  changes: Record<string, { from: string | null; to: string | null }> | null;
  createdAt: string | null;
}
