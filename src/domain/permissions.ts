import type { Role } from "@/types/domain";

/** Single source of truth for RBAC. Server code calls can(); the UI only uses it to hide controls. */
export const PERMISSIONS = [
  "dashboard:view", "league:read", "seasons:manage", "tournaments:manage", "matches:manage", "scoring:write", "scoring:correct", "commentary:write", "teams:manage",
  "players:manage", "registrations:review", "auction:read", "auction:setup", "auction:manage", "auction:bid", "content:manage",
  "streams:manage", "sponsors:manage", "users:manage", "settings:manage", "audit:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * League data (Phase 3): `league:read` = view seasons, tournaments, teams, players and squads in the admin UI (no private
 * player contact details); `seasons:manage`, `tournaments:manage`, `teams:manage` (also squads) and `players:manage`
 * (also private details) = change them.
 *
 * Matches (Phase 5): `matches:manage` = create, edit, set the Playing XI and toss, start, finalize. `scoring:write` = score a match
 * (non-super-admins only the match assigned to them; checked in the service). `scoring:correct` = reopen a finalized match.
 * `commentary:write` = add manual commentary.
 *
 * Auction (Phase 6): `auction:read` = see auctions, pools, budgets, history and reports (never private player contact details).
 * `auction:setup` = create and configure auctions, teams, purses and the player pool, and move an auction through draft ->
 * scheduled -> ready (or cancel it). `auction:manage` = run the auction room: start, pause, resume, complete, open lots, sell,
 * mark unsold, cancel a round. `auction:bid` = register bids on behalf of a team (the auctioneer's desk). A team-representative
 * role is NOT implemented yet; see docs/PROJECT_ARCHITECTURE.md for the proposal.
 *
 * Every role lists its permissions explicitly (no "everything except"), so adding a new permission
 * can never silently grant it to an existing role. Only superAdmin receives all permissions.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  superAdmin: PERMISSIONS,
  admin: [
    "dashboard:view", "league:read", "seasons:manage", "tournaments:manage", "matches:manage", "scoring:write", "scoring:correct",
    "commentary:write", "teams:manage", "players:manage", "registrations:review", "auction:read", "auction:setup", "content:manage", "streams:manage", "sponsors:manage",
  ],
  // Phase 5: scorers no longer hold matches:manage. They score matches ASSIGNED to them; creating, editing and finalizing
  // matches is an administrator job. (Nothing used the old grant.)
  scorer: ["dashboard:view", "league:read", "scoring:write", "commentary:write"],
  editor: ["dashboard:view", "league:read", "content:manage", "streams:manage", "sponsors:manage", "commentary:write"],
  // Phase 3: auctionManager is read-only on league data. `players:manage` also unlocks players' phone, address and
  // date of birth, which the auction does not need.
  auctionManager: ["dashboard:view", "league:read", "auction:read", "auction:manage", "auction:bid"],
};

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
