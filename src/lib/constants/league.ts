import type {
  AuctionStatus, BattingStyle, BowlingStyle, ParticipationStatus, PlayerStatus, PlayingRole, RegistrationStatus,
  SeasonStatus, SeasonTeamStatus, TeamStatus, TournamentFormat, TournamentStatus,
} from "@/types/league";

export const SEASON_STATUS_LABELS: Record<SeasonStatus, string> = {
  upcoming: "Upcoming", active: "Active", completed: "Completed", archived: "Archived",
};
export const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  round_robin: "Round robin / league", knockout: "Knockout", group_knockout: "Group stage + knockout", custom: "Custom",
};
export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: "Draft", upcoming: "Upcoming", ongoing: "Ongoing", completed: "Completed", cancelled: "Cancelled",
};
export const TEAM_STATUS_LABELS: Record<TeamStatus, string> = { active: "Active", inactive: "Inactive" };
export const SEASON_TEAM_STATUS_LABELS: Record<SeasonTeamStatus, string> = { registered: "Registered", withdrawn: "Withdrawn" };
export const PLAYING_ROLE_LABELS: Record<PlayingRole, string> = {
  batsman: "Batsman", bowler: "Bowler", all_rounder: "All-rounder", wicketkeeper: "Wicketkeeper",
};
export const BATTING_STYLE_LABELS: Record<BattingStyle, string> = { right_hand: "Right-hand bat", left_hand: "Left-hand bat" };
export const BOWLING_STYLE_LABELS: Record<BowlingStyle, string> = {
  none: "Not applicable", right_arm_fast: "Right-arm fast", right_arm_medium: "Right-arm medium", right_arm_spin: "Right-arm spin",
  right_arm_offbreak: "Right-arm off-break", right_arm_legbreak: "Right-arm leg-break",
  left_arm_fast: "Left-arm fast", left_arm_medium: "Left-arm medium", left_arm_spin: "Left-arm spin",
  left_arm_orthodox: "Left-arm orthodox", left_arm_unorthodox: "Left-arm unorthodox",
};
export const PLAYER_STATUS_LABELS: Record<PlayerStatus, string> = { active: "Active", inactive: "Inactive", retired: "Retired" };
export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = { pending: "Pending", approved: "Approved", rejected: "Rejected" };
export const PARTICIPATION_STATUS_LABELS: Record<ParticipationStatus, string> = { active: "Active", withdrawn: "Withdrawn" };
export const AUCTION_STATUS_LABELS: Record<AuctionStatus, string> = {
  not_listed: "Not listed", in_pool: "In auction pool", sold: "Sold", unsold: "Unsold",
};
