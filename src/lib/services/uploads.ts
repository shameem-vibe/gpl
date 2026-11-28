import "server-only";
import { randomUUID } from "node:crypto";
import type { Transaction } from "@/lib/firebase/admin";
import { isSeasonDetailsLocked, isSeasonStructureLocked, SEASON_VIOLATION_MESSAGES } from "@/domain/season-rules";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminBucket, adminDb, serverTimestamp, storageBucketName } from "@/lib/firebase/admin";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { sniffImage } from "@/lib/storage/image-sniff";
import { UPLOAD_KIND_CONFIG, type UploadKindConfig } from "@/lib/storage/kinds";
import { publicImageUrl } from "@/lib/storage/urls";
import type { UploadKind } from "@/lib/validation/league";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";

/** The only thing the service needs from object storage. Swapping providers means replacing this one adapter. */
export interface ImageStore {
  put(path: string, bytes: Buffer, contentType: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export const firebaseImageStore = (): ImageStore => ({
  async put(path, bytes, contentType) {
    await adminBucket().file(path).save(bytes, { contentType, resumable: false, metadata: { cacheControl: "public, max-age=31536000, immutable" } });
  },
  async remove(path) {
    await adminBucket().file(path).delete({ ignoreNotFound: true });
  },
});

const doc = (cfg: UploadKindConfig, id: string) => adminDb().collection(cfg.collection).doc(id);

/** Per-entity edit rules. Reads only; must run before any write in the transaction. */
async function assertEditable(tx: Transaction, cfg: UploadKindConfig, data: Record<string, unknown>) {
  if (cfg.collection === "seasons") {
    const s = toSeason({ id: "x", exists: true, data: () => data } as never);
    if (s && isSeasonDetailsLocked(s.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.archived);
  }
  if (cfg.collection === "tournaments") {
    const season = toSeason(await tx.get(seasonRef(String(data.seasonId))));
    if (season && isSeasonStructureLocked(season.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);
  }
}

export async function attachImage(
  actor: AdminUser, input: { kind: UploadKind; entityId: string; bytes: Buffer; store: ImageStore },
): Promise<{ url: string }> {
  const cfg = UPLOAD_KIND_CONFIG[input.kind];
  if (input.bytes.length === 0) throw new HttpError(400, "The file is empty.");
  if (input.bytes.length > cfg.maxBytes) throw new HttpError(400, `${cfg.label} must be ${Math.round(cfg.maxBytes / 1048576)} MB or smaller.`);
  const type = sniffImage(input.bytes);
  if (!type) throw new HttpError(400, "Only JPEG, PNG or WebP images are allowed.");
  const bucket = storageBucketName();
  if (!bucket) throw new HttpError(503, "Image storage is not configured.");

  if (!(await doc(cfg, input.entityId).get()).exists) throw notFound(cfg.label.split(" ")[0] ?? "Item");

  const path = `${cfg.folder(input.entityId)}-${randomUUID()}.${type.ext}`; // server-chosen name; the client filename is never used
  const url = publicImageUrl(bucket, path);
  await input.store.put(path, input.bytes, type.mime);

  let oldPath: string | null = null;
  try {
    await adminDb().runTransaction(async (tx) => {
      const snap = await tx.get(doc(cfg, input.entityId));
      const data = snap.data();
      if (!snap.exists || !data) throw notFound("Item");
      await assertEditable(tx, cfg, data);
      oldPath = typeof data[cfg.pathField] === "string" ? (data[cfg.pathField] as string) : null;
      tx.update(snap.ref, { [cfg.urlField]: url, [cfg.pathField]: path, updatedAt: serverTimestamp(), updatedBy: actor.uid });
      auditIn(tx, {
        actor: actorOf(actor), action: "image.upload", targetType: "image", targetId: input.entityId,
        summary: `Uploaded ${cfg.label.toLowerCase()} for ${input.entityId}`, changes: { [cfg.urlField]: { from: oldPath, to: path } },
      });
    });
  } catch (e) {
    await input.store.remove(path).catch(() => undefined); // do not leave an orphan object behind
    throw e;
  }
  if (oldPath) await input.store.remove(oldPath).catch(() => undefined);
  return { url };
}

export async function removeImage(actor: AdminUser, input: { kind: UploadKind; entityId: string; store: ImageStore }): Promise<void> {
  const cfg = UPLOAD_KIND_CONFIG[input.kind];
  let oldPath: string | null = null;
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(doc(cfg, input.entityId));
    const data = snap.data();
    if (!snap.exists || !data) throw notFound(cfg.label.split(" ")[0] ?? "Item");
    await assertEditable(tx, cfg, data);
    oldPath = typeof data[cfg.pathField] === "string" ? (data[cfg.pathField] as string) : null;
    if (!data[cfg.urlField]) throw new HttpError(400, "There is no image to remove.");
    tx.update(snap.ref, { [cfg.urlField]: null, [cfg.pathField]: null, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, {
      actor: actorOf(actor), action: "image.remove", targetType: "image", targetId: input.entityId,
      summary: `Removed ${cfg.label.toLowerCase()} for ${input.entityId}`, changes: { [cfg.urlField]: { from: oldPath, to: null } },
    });
  });
  if (oldPath) await input.store.remove(oldPath).catch(() => undefined);
}
