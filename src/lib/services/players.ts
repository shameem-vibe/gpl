import { playerCategoryRef, toPlayerCategory } from "@/lib/repositories/player-categories";
import "server-only";
import { seasonPlayerId, slugify } from "@/domain/ids";
import { isSeasonStructureLocked, SEASON_VIOLATION_MESSAGES } from "@/domain/season-rules";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import {
  playerPrivateRef, playerRef, playersCol, seasonPlayerRef, seasonPlayersCol, toPlayer, toSeasonPlayer,
} from "@/lib/repositories/players";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { PLAYER_STATUS_LABELS } from "@/lib/constants/league";
import type { CreatePlayerInput, UpdatePlayerInput } from "@/lib/validation/league";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { Season } from "@/types/league";

const PUBLIC_FIELDS = ["fullName", "village", "battingStyle", "bowlingStyle", "playingRole", "jerseyNumber", "biography", "previousExperience", "profileImageUrl"] as const;
const PRIVATE_FIELDS = ["dateOfBirth", "phoneNumber", "email", "address"] as const;

function assertSeasonOpen(season: Season | null): Season {
  if (!season) throw notFound("Season");
  if (isSeasonStructureLocked(season.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);
  return season;
}

/** The two documents of a new player. Shared by manual creation (here) and registration approval (Phase 4) so they can never drift. */
export function buildPlayerDocs(actorUid: string, input: CreatePlayerInput) {
  return {
    publicData: {
      fullName: input.fullName, nameLower: input.fullName.toLowerCase(),
      profileImageUrl: input.profileImageUrl,
      village: input.village, battingStyle: input.battingStyle, bowlingStyle: input.bowlingStyle, playingRole: input.playingRole,
      jerseyNumber: input.jerseyNumber, biography: input.biography, previousExperience: input.previousExperience,
      status: "active",
      createdAt: serverTimestamp(), createdBy: actorUid, updatedAt: serverTimestamp(), updatedBy: actorUid, schemaVersion: 1,
    },
    privateData: {
      dateOfBirth: input.dateOfBirth, phoneNumber: input.phoneNumber, email: input.email, address: input.address, updatedAt: serverTimestamp(),
    },
  };
}

/** Splits the input so personal details only ever go to the private document. */
export async function createPlayer(actor: AdminUser, input: CreatePlayerInput): Promise<{ id: string }> {
  const base = slugify(input.fullName, "player");
  return adminDb().runTransaction(async (tx) => {
    const ref = await allocateRef(tx, playersCol(), base, true); // names collide, so always suffix
    const { publicData, privateData } = buildPlayerDocs(actor.uid, input);
    tx.create(ref, publicData);
    tx.create(playerPrivateRef(ref.id), privateData);
    auditIn(tx, { actor: actorOf(actor), action: "player.create", targetType: "player", targetId: ref.id, summary: `Created player ${input.fullName}` });
    return { id: ref.id };
  });
}

/**
 * Edits the permanent profile. Season participation documents are never read or written here,
 * so historical team assignments cannot be altered by a profile edit.
 */
export async function updatePlayer(actor: AdminUser, id: string, patch: UpdatePlayerInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toPlayer(await tx.get(playerRef(id)));
    if (!cur) throw notFound("Player");
    const priv = (await tx.get(playerPrivateRef(id))).data() ?? {};

    const publicPatch: Record<string, unknown> = {};
    const privatePatch: Record<string, unknown> = {};
    for (const k of PUBLIC_FIELDS) if (patch[k] !== undefined) publicPatch[k] = patch[k];
    for (const k of PRIVATE_FIELDS) if (patch[k] !== undefined) privatePatch[k] = patch[k];
    if (patch.fullName !== undefined) publicPatch.nameLower = patch.fullName.toLowerCase();

    const curRecord = cur as unknown as Record<string, unknown>;
    const publicChanges = diffChanges(curRecord, { ...curRecord, ...publicPatch }, PUBLIC_FIELDS);
    const privateChanges = diffChanges(priv, { ...priv, ...privatePatch }, PRIVATE_FIELDS, PRIVATE_FIELDS);
    const statusChanged = Boolean(patch.status && patch.status !== cur.status);
    if (!Object.keys(publicChanges).length && !Object.keys(privateChanges).length && !statusChanged) throw new HttpError(400, "Nothing changed.");

    tx.update(playerRef(id), { ...publicPatch, ...(statusChanged ? { status: patch.status } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
    if (Object.keys(privateChanges).length) tx.set(playerPrivateRef(id), { ...privatePatch, updatedAt: serverTimestamp() }, { merge: true });

    const changes = { ...publicChanges, ...privateChanges };
    if (Object.keys(changes).length) auditIn(tx, { actor: actorOf(actor), action: "player.update", targetType: "player", targetId: id, summary: `Edited player ${cur.fullName}`, changes });
    if (statusChanged && patch.status) {
      auditIn(tx, {
        actor: actorOf(actor), action: "player.status_change", targetType: "player", targetId: id,
        summary: `${cur.fullName}: ${PLAYER_STATUS_LABELS[cur.status]} -> ${PLAYER_STATUS_LABELS[patch.status]}`,
        changes: { status: { from: cur.status, to: patch.status } },
      });
    }
  });
}

/** Adds a player to a season's pool (no team yet). One participation record per player per season. */
export async function enrollPlayerInSeason(
  actor: AdminUser, seasonId: string,
  input: { playerId: string; jerseyNumber?: number | null; registrationStatus?: "pending" | "approved" | "rejected" },
): Promise<void> {
  const id = seasonPlayerId(seasonId, input.playerId);
  await adminDb().runTransaction(async (tx) => {
    const season = assertSeasonOpen(toSeason(await tx.get(seasonRef(seasonId))));
    const player = toPlayer(await tx.get(playerRef(input.playerId)));
    if (!player) throw notFound("Player");
    if (player.status !== "active") throw new HttpError(409, "Only active players can be enrolled in a season.");
    const existing = toSeasonPlayer(await tx.get(seasonPlayerRef(id)));
    if (existing && existing.participationStatus === "active") throw new HttpError(409, "This player is already enrolled in this season.");
    const registrationStatus = input.registrationStatus ?? "approved";
    if (existing) {
      tx.update(seasonPlayerRef(id), {
        participationStatus: "active", registrationStatus,
        ...(input.jerseyNumber !== undefined ? { jerseyNumber: input.jerseyNumber } : {}),
        updatedAt: serverTimestamp(), updatedBy: actor.uid,
      });
    } else {
      tx.create(seasonPlayerRef(id), {
        seasonId, playerId: input.playerId, teamId: null,
        jerseyNumber: input.jerseyNumber !== undefined ? input.jerseyNumber : player.jerseyNumber,
        registrationStatus, participationStatus: "active", auctionStatus: "not_listed",
        createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
      });
    }
    auditIn(tx, {
      actor: actorOf(actor), action: "player.season_enroll", targetType: "seasonPlayer", targetId: id,
      summary: `Enrolled ${player.fullName} in ${season.name}${existing ? " (re-enrolled)" : ""}`,
    });
  });
}

export async function updateSeasonPlayer(
  actor: AdminUser, seasonId: string,
  patch: { playerId: string; registrationStatus?: "pending" | "approved" | "rejected"; participationStatus?: "active" | "withdrawn"; jerseyNumber?: number | null; categoryId?: string | null },
): Promise<void> {
  const id = seasonPlayerId(seasonId, patch.playerId);
  await adminDb().runTransaction(async (tx) => {
    assertSeasonOpen(toSeason(await tx.get(seasonRef(seasonId))));
    const cur = toSeasonPlayer(await tx.get(seasonPlayerRef(id)));
    if (!cur) throw notFound("Season player");

    const nextCategory = patch.categoryId !== undefined ? patch.categoryId : (cur.categoryId ?? null);
    if (patch.categoryId && patch.categoryId !== (cur.categoryId ?? null)) {
      const cat = toPlayerCategory(await tx.get(playerCategoryRef(patch.categoryId)));
      if (!cat) throw new HttpError(400, "That player category does not exist.");
      if (cat.status !== "active") throw new HttpError(409, "That player category is inactive.");
    }
    const reg = patch.registrationStatus ?? cur.registrationStatus;
    const part = patch.participationStatus ?? cur.participationStatus;
    if (cur.teamId && (reg !== "approved" || part !== "active")) {
      throw new HttpError(409, "Remove the player from their squad before withdrawing or un-approving them.");
    }
    const jersey = patch.jerseyNumber !== undefined ? patch.jerseyNumber : cur.jerseyNumber;
    if (patch.jerseyNumber !== undefined && cur.teamId && jersey !== null) {
      const mates = (await tx.get(seasonPlayersCol().where("seasonId", "==", seasonId).where("teamId", "==", cur.teamId))).docs;
      if (mates.some((m) => m.id !== id && m.data().jerseyNumber === jersey)) throw new HttpError(409, "That jersey number is already used in the squad.");
    }
    const changes = {
      ...(reg !== cur.registrationStatus ? { registrationStatus: { from: cur.registrationStatus, to: reg } } : {}),
      ...(part !== cur.participationStatus ? { participationStatus: { from: cur.participationStatus, to: part } } : {}),
      ...(jersey !== cur.jerseyNumber ? { jerseyNumber: { from: cur.jerseyNumber === null ? null : String(cur.jerseyNumber), to: jersey === null ? null : String(jersey) } } : {}),
      ...(nextCategory !== (cur.categoryId ?? null) ? { categoryId: { from: cur.categoryId ?? null, to: nextCategory } } : {}),
    };
    if (!Object.keys(changes).length) throw new HttpError(400, "Nothing changed.");
    tx.update(seasonPlayerRef(id), { registrationStatus: reg, participationStatus: part, jerseyNumber: jersey, categoryId: nextCategory, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "player.season_update", targetType: "seasonPlayer", targetId: id, summary: `Updated ${patch.playerId} in ${seasonId}`, changes });
  });
}
