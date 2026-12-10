import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { getAllChunked, iso, oneOf, str, strOrNull, intOrNull } from "@/lib/repositories/shared";
import {
  BATTING_STYLES, BOWLING_STYLES, PLAYER_STATUSES, PLAYING_ROLES,
  type Player, type PlayerPrivateProfile, type PlayerPublicProfile, type PlayerStatus, type PlayingRole,
  type SeasonPlayer, type SquadEvent,
} from "@/types/league";
import {
  AUCTION_STATUSES, PARTICIPATION_STATUSES, REGISTRATION_STATUSES,
} from "@/types/league";

export const playersCol = () => adminDb().collection(paths.players);
export const playerRef = (id: string) => playersCol().doc(id);
export const playerPrivateRef = (id: string) => adminDb().collection(paths.playerPrivate(id)).doc("profile");
export const seasonPlayersCol = () => adminDb().collection(paths.seasonPlayers);
export const seasonPlayerRef = (id: string) => seasonPlayersCol().doc(id);

/** Public-safe projection. Never reads or returns anything from the private profile or admin metadata. */
export function toPublicProfile(d: DocumentSnapshot<DocumentData>): PlayerPublicProfile | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id,
    fullName: str(x.fullName),
    profileImageUrl: strOrNull(x.profileImageUrl),
    village: str(x.village),
    battingStyle: oneOf(BATTING_STYLES, x.battingStyle, "right_hand"),
    bowlingStyle: oneOf(BOWLING_STYLES, x.bowlingStyle, "none"),
    playingRole: oneOf(PLAYING_ROLES, x.playingRole, "batsman"),
    jerseyNumber: intOrNull(x.jerseyNumber),
    biography: str(x.biography),
    previousExperience: str(x.previousExperience),
    status: oneOf(PLAYER_STATUSES, x.status, "active"),
  };
}

export function toPlayer(d: DocumentSnapshot<DocumentData>): Player | null {
  const pub = toPublicProfile(d);
  const x = d.data();
  if (!pub || !x) return null;
  return { ...pub, createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt), createdBy: strOrNull(x.createdBy) };
}

export function toPrivateProfile(d: DocumentSnapshot<DocumentData>): PlayerPrivateProfile | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return { dateOfBirth: str(x.dateOfBirth), phoneNumber: str(x.phoneNumber), email: strOrNull(x.email), address: str(x.address) };
}

export async function getPlayer(id: string): Promise<Player | null> {
  return toPlayer(await playerRef(id).get());
}
export async function getPlayerPrivate(id: string): Promise<PlayerPrivateProfile | null> {
  return toPrivateProfile(await playerPrivateRef(id).get());
}

export async function getPlayersByIds(ids: string[]): Promise<Player[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  const snaps = await getAllChunked(unique.map(playerRef));
  return snaps.map(toPlayer).filter((p): p is Player => p !== null);
}

export interface PlayerListFilter { q?: string; role?: PlayingRole; status?: PlayerStatus; after?: string | null; limit?: number }
export interface PlayerPage { players: Player[]; nextCursor: string | null }

/**
 * Keyset-paginated list ordered by lower-cased name. `q` is a case-insensitive name PREFIX search (Firestore has no
 * substring search). Combined filters need the composite indexes in firebase/firestore.indexes.json.
 */
export async function listPlayers(f: PlayerListFilter = {}): Promise<PlayerPage> {
  const limit = Math.min(Math.max(f.limit ?? 25, 1), 50);
  let q = playersCol() as FirebaseFirestore.Query;
  if (f.status) q = q.where("status", "==", f.status);
  if (f.role) q = q.where("playingRole", "==", f.role);
  const term = f.q?.trim().toLowerCase();
  if (term) q = q.where("nameLower", ">=", term).where("nameLower", "<=", `${term}\uf8ff`);
  q = q.orderBy("nameLower");
  if (f.after) {
    const cursor = await playerRef(f.after).get();
    if (cursor.exists) q = q.startAfter(cursor);
  }
  const docs = (await q.limit(limit + 1).get()).docs;
  const page = docs.slice(0, limit);
  return {
    players: page.map(toPlayer).filter((p): p is Player => p !== null),
    nextCursor: docs.length > limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

export function toSeasonPlayer(d: DocumentSnapshot<DocumentData>): SeasonPlayer | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id,
    seasonId: str(x.seasonId),
    playerId: str(x.playerId),
    teamId: strOrNull(x.teamId),
    jerseyNumber: intOrNull(x.jerseyNumber),
    registrationStatus: oneOf(REGISTRATION_STATUSES, x.registrationStatus, "pending"),
    participationStatus: oneOf(PARTICIPATION_STATUSES, x.participationStatus, "active"),
    auctionStatus: oneOf(AUCTION_STATUSES, x.auctionStatus, "not_listed"),
    auctionId: strOrNull(x.auctionId),
    categoryId: strOrNull(x.categoryId),
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
  };
}

export async function getSeasonPlayer(id: string): Promise<SeasonPlayer | null> {
  return toSeasonPlayer(await seasonPlayerRef(id).get());
}

export interface SeasonPlayerFilter {
  seasonId: string;
  /** string = that team, null = unassigned, undefined = any */
  teamId?: string | null;
  registrationStatus?: SeasonPlayer["registrationStatus"];
  participationStatus?: SeasonPlayer["participationStatus"];
  after?: string | null;
  limit?: number;
}
export interface SeasonPlayerPage { items: SeasonPlayer[]; nextCursor: string | null }

/** Equality-only filters (no composite index needed), paged by document id. */
export async function listSeasonPlayers(f: SeasonPlayerFilter): Promise<SeasonPlayerPage> {
  const limit = Math.min(Math.max(f.limit ?? 25, 1), 100);
  let q = seasonPlayersCol().where("seasonId", "==", f.seasonId) as FirebaseFirestore.Query;
  if (f.teamId !== undefined) q = q.where("teamId", "==", f.teamId);
  if (f.registrationStatus) q = q.where("registrationStatus", "==", f.registrationStatus);
  if (f.participationStatus) q = q.where("participationStatus", "==", f.participationStatus);
  if (f.after) {
    const cursor = await seasonPlayerRef(f.after).get();
    if (cursor.exists) q = q.startAfter(cursor);
  }
  const docs = (await q.limit(limit + 1).get()).docs;
  const page = docs.slice(0, limit);
  return {
    items: page.map(toSeasonPlayer).filter((p): p is SeasonPlayer => p !== null),
    nextCursor: docs.length > limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

/** A player takes part in a few seasons at most, so this read is naturally bounded. */
export async function listPlayerSeasons(playerId: string): Promise<SeasonPlayer[]> {
  const snap = await seasonPlayersCol().where("playerId", "==", playerId).limit(100).get();
  return snap.docs.map(toSeasonPlayer).filter((p): p is SeasonPlayer => p !== null);
}

export async function listSquadHistory(seasonPlayerDocId: string): Promise<SquadEvent[]> {
  const snap = await adminDb().collection(paths.seasonPlayerHistory(seasonPlayerDocId)).orderBy("at", "desc").limit(50).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      type: oneOf(["add", "remove", "transfer"] as const, x.type, "add"),
      fromTeamId: strOrNull(x.fromTeamId),
      toTeamId: strOrNull(x.toTeamId),
      jerseyNumber: intOrNull(x.jerseyNumber),
      by: str(x.by),
      at: iso(x.at),
    };
  });
}
