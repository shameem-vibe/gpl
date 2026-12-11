import "server-only";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { siteSettingsRef, toSiteSettings } from "@/lib/repositories/settings";
import { actorOf, auditIn, diffChanges } from "@/lib/services/shared";
import type { UpdateSettingsInput } from "@/lib/validation/settings";
import { DEFAULT_SETTINGS } from "@/types/settings";

const KEYS = Object.keys(DEFAULT_SETTINGS);

/** Merges a partial update into the settings document (created on first save). Every changed field is audited. */
export async function updateSiteSettings(actor: AdminUser, patch: UpdateSettingsInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(siteSettingsRef());
    const cur = toSiteSettings(snap.data());
    const next = { ...cur, ...patch };
    if (next.announcementEnabled && !next.announcementText.trim()) throw new HttpError(400, "Write the announcement text, or switch the banner off.");
    const changes = diffChanges(cur as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, KEYS);
    if (!Object.keys(changes).length) throw new HttpError(400, "Nothing changed.");
    tx.set(siteSettingsRef(), { ...next, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1 }, { merge: true });
    auditIn(tx, { actor: actorOf(actor), action: "settings.update", targetType: "settings", targetId: "site", summary: `Changed site settings: ${Object.keys(changes).join(", ")}`, changes });
  });
}
