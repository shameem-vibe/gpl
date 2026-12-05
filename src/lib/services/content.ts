import "server-only";
import { CONTENT_CONFIG } from "@/domain/content-rules";
import { slugify } from "@/domain/ids";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { contentCol, contentRef } from "@/lib/repositories/content";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { AuditLogEntry } from "@/types/domain";
import type { ContentInput } from "@/lib/validation/content";
import type { ContentKind } from "@/types/content";

const TARGET: Record<ContentKind, AuditLogEntry["targetType"]> = { news: "news", videos: "video", sponsors: "sponsor", streams: "stream" };
const TITLE_KEY: Record<ContentKind, string> = { news: "title", videos: "title", sponsors: "name", streams: "title" };
const KEYS: Record<ContentKind, readonly string[]> = {
  news: ["title", "excerpt", "body", "category", "coverImageUrl", "status"],
  videos: ["title", "description", "youtubeId", "matchId", "status"],
  sponsors: ["name", "tier", "logoUrl", "websiteUrl", "displayOrder", "status"],
  streams: ["title", "youtubeId", "matchId", "isLive"],
};
const HAS_STATUS = (k: ContentKind) => k !== "streams";

export async function createContent(actor: AdminUser, kind: ContentKind, input: ContentInput): Promise<{ id: string }> {
  const cfg = CONTENT_CONFIG[kind];
  const label = String(input[TITLE_KEY[kind]] ?? kind);
  const base = slugify(label, cfg.noun);
  return adminDb().runTransaction(async (tx) => {
    const ref = await allocateRef(tx, contentCol(kind), base);
    const published = HAS_STATUS(kind) && input.status === "published";
    tx.create(ref, {
      ...input,
      ...(kind === "sponsors" || kind === "streams" ? {} : { publishedAt: published ? serverTimestamp() : null }),
      createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
    });
    auditIn(tx, { actor: actorOf(actor), action: "content.create", targetType: TARGET[kind], targetId: ref.id, summary: `Created ${cfg.noun}: ${label}` });
    if (published) auditIn(tx, { actor: actorOf(actor), action: "content.publish", targetType: TARGET[kind], targetId: ref.id, summary: `Published ${cfg.noun}: ${label}` });
    return { id: ref.id };
  });
}

export async function updateContent(actor: AdminUser, kind: ContentKind, id: string, patch: ContentInput): Promise<void> {
  const cfg = CONTENT_CONFIG[kind];
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(contentRef(kind, id));
    const cur = snap.data();
    if (!snap.exists || !cur) throw notFound(cfg.noun[0]!.toUpperCase() + cfg.noun.slice(1));
    const merged = { ...cur, ...patch };
    const changes = diffChanges(cur, merged, KEYS[kind]);
    if (!Object.keys(changes).length) throw new HttpError(400, "Nothing changed.");
    const was = cur.status, now = merged.status;
    const publishing = HAS_STATUS(kind) && was !== "published" && now === "published";
    const unpublishing = HAS_STATUS(kind) && was === "published" && now !== "published";
    const stampPublished = publishing && !cur.publishedAt && kind !== "sponsors";
    tx.update(contentRef(kind, id), { ...patch, ...(stampPublished ? { publishedAt: serverTimestamp() } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
    const name = String(merged[TITLE_KEY[kind]] ?? id);
    const { status: _s, ...rest } = changes; void _s;
    if (Object.keys(rest).length) auditIn(tx, { actor: actorOf(actor), action: "content.update", targetType: TARGET[kind], targetId: id, summary: `Edited ${cfg.noun}: ${name}`, changes: rest });
    if (publishing) auditIn(tx, { actor: actorOf(actor), action: "content.publish", targetType: TARGET[kind], targetId: id, summary: `Published ${cfg.noun}: ${name}`, changes: { status: { from: String(was), to: "published" } } });
    if (unpublishing) auditIn(tx, { actor: actorOf(actor), action: "content.unpublish", targetType: TARGET[kind], targetId: id, summary: `Unpublished ${cfg.noun}: ${name}`, changes: { status: { from: "published", to: String(now) } } });
  });
}
