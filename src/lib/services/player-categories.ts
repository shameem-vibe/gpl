import "server-only";
import { slugify } from "@/domain/ids";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { playerCategoriesCol, playerCategoryRef, toPlayerCategory } from "@/lib/repositories/player-categories";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { CreatePlayerCategoryInput, UpdatePlayerCategoryInput } from "@/lib/validation/player-category";

const EDITABLE = ["name", "basePrice", "color", "order", "description"] as const;
const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export async function createPlayerCategory(actor: AdminUser, input: CreatePlayerCategoryInput): Promise<{ id: string }> {
  return adminDb().runTransaction(async (tx) => {
    const existing = (await tx.get(playerCategoriesCol().limit(200))).docs.map(toPlayerCategory);
    if (existing.some((c) => c && sameName(c.name, input.name))) throw new HttpError(409, "A category with this name already exists.");
    const ref = await allocateRef(tx, playerCategoriesCol(), slugify(input.name, "category"));
    tx.create(ref, { ...input, status: "active", createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1 });
    auditIn(tx, { actor: actorOf(actor), action: "category.create", targetType: "playerCategory", targetId: ref.id, summary: `Created player category ${input.name} (base price ${input.basePrice})` });
    return { id: ref.id };
  });
}

/**
 * Edits a category. A new base price applies to players added to an auction pool AFTERWARDS: pool players keep the price
 * they were added with (it is copied onto them), so a running or finished auction can never change under its bidders.
 */
export async function updatePlayerCategory(actor: AdminUser, id: string, patch: UpdatePlayerCategoryInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toPlayerCategory(await tx.get(playerCategoryRef(id)));
    if (!cur) throw notFound("Category");
    if (patch.name !== undefined && !sameName(patch.name, cur.name)) {
      const all = (await tx.get(playerCategoriesCol().limit(200))).docs.map(toPlayerCategory);
      if (all.some((c) => c && c.id !== id && sameName(c.name, patch.name!))) throw new HttpError(409, "A category with this name already exists.");
    }
    const { status, ...rest } = patch;
    const changes = diffChanges(cur as unknown as Record<string, unknown>, { ...cur, ...rest } as unknown as Record<string, unknown>, EDITABLE);
    const statusChanged = Boolean(status && status !== cur.status);
    if (!Object.keys(changes).length && !statusChanged) throw new HttpError(400, "Nothing changed.");
    tx.update(playerCategoryRef(id), { ...rest, ...(statusChanged ? { status } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
    if (Object.keys(changes).length) auditIn(tx, { actor: actorOf(actor), action: "category.update", targetType: "playerCategory", targetId: id, summary: `Edited player category ${cur.name}`, changes });
    if (statusChanged && status) {
      auditIn(tx, { actor: actorOf(actor), action: "category.status_change", targetType: "playerCategory", targetId: id, summary: `${cur.name}: ${cur.status} -> ${status}`, changes: { status: { from: cur.status, to: status } } });
    }
  });
}
