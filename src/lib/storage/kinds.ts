import type { Permission } from "@/domain/permissions";
import type { UploadKind } from "@/lib/validation/league";

export interface UploadKindConfig {
  permission: Permission;
  /** Hard server-side limit. Vercel rejects request bodies over 4.5 MB, so stay below that. */
  maxBytes: number;
  /** Where the image URL/path are stored. */
  collection: "seasons" | "tournaments" | "teams" | "players";
  urlField: "logoUrl" | "bannerUrl" | "profileImageUrl";
  pathField: "logoPath" | "bannerPath" | "profileImagePath";
  folder: (entityId: string) => string;
  label: string;
}

const MB = 1024 * 1024;
export const UPLOAD_KIND_CONFIG: Record<UploadKind, UploadKindConfig> = {
  "season-logo": { permission: "seasons:manage", maxBytes: 2 * MB, collection: "seasons", urlField: "logoUrl", pathField: "logoPath", folder: (id) => `public/seasons/${id}/logo`, label: "Season logo" },
  "season-banner": { permission: "seasons:manage", maxBytes: 4 * MB, collection: "seasons", urlField: "bannerUrl", pathField: "bannerPath", folder: (id) => `public/seasons/${id}/banner`, label: "Season banner" },
  "tournament-logo": { permission: "tournaments:manage", maxBytes: 2 * MB, collection: "tournaments", urlField: "logoUrl", pathField: "logoPath", folder: (id) => `public/tournaments/${id}/logo`, label: "Tournament logo" },
  "team-logo": { permission: "teams:manage", maxBytes: 2 * MB, collection: "teams", urlField: "logoUrl", pathField: "logoPath", folder: (id) => `public/teams/${id}/logo`, label: "Team logo" },
  "player-photo": { permission: "players:manage", maxBytes: 2 * MB, collection: "players", urlField: "profileImageUrl", pathField: "profileImagePath", folder: (id) => `public/players/${id}/photo`, label: "Player photograph" },
};
