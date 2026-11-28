import type { Role } from "@/types/domain";

/** Single source of truth for RBAC. Server code calls can(); the UI only uses it to hide controls. */
export const PERMISSIONS = [
  "dashboard:view", "league:read", "seasons:manage", "tournaments:manage", "matches:manage", "scoring:write", "teams:manage",
  "players:manage", "registrations:review", "auction:manage", "auction:bid", "content:manage",
  "streams:manage", "sponsors:manage", "users:manage", "settings:manage", "audit:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * League data (Phase 3): `league:read` = view seasons, tournaments, teams, players and squads in the admin UI (no private
 * player contact details); `seasons:manage`, `tournaments:manage`, `teams:manage` (also squads) and `players:manage`
 * (also private details) = change them.
 *
 * Every role lists its permissions explicitly (no "everything except"), so adding a new permission
 * can never silently grant it to an existing role. Only superAdmin receives all permissions.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  superAdmin: PERMISSIONS,
  admin: [
    "dashboard:view", "league:read", "seasons:manage", "tournaments:manage", "matches:manage", "teams:manage", "players:manage",
    "registrations:review", "content:manage", "streams:manage", "sponsors:manage",
  ],
  scorer: ["dashboard:view", "league:read", "matches:manage", "scoring:write"],
  editor: ["dashboard:view", "league:read", "content:manage", "streams:manage", "sponsors:manage"],
  // Phase 3: auctionManager is read-only on league data. `players:manage` also unlocks players' phone, address and
  // date of birth, which the auction does not need.
  auctionManager: ["dashboard:view", "league:read", "auction:manage", "auction:bid"],
};

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
