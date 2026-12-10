import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { getAllChunked, iso, oneOf, str } from "@/lib/repositories/shared";
import { PLAYER_CATEGORY_STATUSES, type PlayerCategory, type PublicPlayerCategory } from "@/types/player-category";

export const playerCategoriesCol = () => adminDb().collection(paths.playerCategories);
export const playerCategoryRef = (id: string) => playerCategoriesCol().doc(id);

export function toPlayerCategory(d: DocumentSnapshot<DocumentData>): PlayerCategory | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  const price = typeof x.basePrice === "number" && Number.isFinite(x.basePrice) ? Math.max(0, Math.trunc(x.basePrice)) : 0;
  const order = typeof x.order === "number" && Number.isFinite(x.order) ? Math.trunc(x.order) : 0;
  return {
    id: d.id, name: str(x.name), basePrice: price, color: /^#[0-9a-f]{6}$/i.test(str(x.color)) ? str(x.color).toUpperCase() : "#D4A93C", order,
    description: str(x.description), status: oneOf(PLAYER_CATEGORY_STATUSES, x.status, "active"), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}

export const toPublicPlayerCategory = (c: PlayerCategory): PublicPlayerCategory => ({ id: c.id, name: c.name, basePrice: c.basePrice, color: c.color, order: c.order });

/** Bounded read (a league has a handful of categories): ordered in memory so no index is needed. */
export async function listPlayerCategories(filter: { status?: "active" | "inactive" } = {}): Promise<PlayerCategory[]> {
  const snap = await playerCategoriesCol().limit(200).get();
  const all = snap.docs.map(toPlayerCategory).filter((c): c is PlayerCategory => c !== null);
  return (filter.status ? all.filter((c) => c.status === filter.status) : all).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export async function getPlayerCategoriesByIds(ids: string[]): Promise<PlayerCategory[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return [];
  return (await getAllChunked(unique.map(playerCategoryRef))).map(toPlayerCategory).filter((c): c is PlayerCategory => c !== null);
}
