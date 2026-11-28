import { revalidateTag } from "next/cache";
import { handle, ok } from "@/lib/api/respond";
import { assertSameOrigin, HttpError, requirePermission } from "@/lib/auth/guard";
import { LEAGUE_TAG } from "@/lib/constants/cache";
import { isStorageConfigured } from "@/lib/firebase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { UPLOAD_KIND_CONFIG } from "@/lib/storage/kinds";
import { attachImage, firebaseImageStore, removeImage } from "@/lib/services/uploads";
import { uploadTargetSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Vercel rejects bodies over 4.5 MB before our code runs. Refuse anything near that early, without reading it. */
const MAX_BODY_BYTES = 4.6 * 1024 * 1024;

function authorizeKind(kind: keyof typeof UPLOAD_KIND_CONFIG) {
  return requirePermission(UPLOAD_KIND_CONFIG[kind].permission);
}

/** multipart/form-data: kind, entityId, file. The server picks the object name and decides the content type from the bytes. */
export function POST(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const form = await req.formData().catch(() => { throw new HttpError(400, "Invalid upload."); });
    const target = uploadTargetSchema.parse({ kind: form.get("kind"), entityId: form.get("entityId") });
    const actor = await authorizeKind(target.kind); // permission depends on what is being uploaded
    if (!rateLimit(`upload:${actor.uid}`, 30, 60_000)) throw new HttpError(429, "Too many uploads. Wait a minute and try again.");
    if (!isStorageConfigured()) throw new HttpError(503, "Image storage is not configured on this site yet. See docs/SETUP.md.");
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose an image to upload.");
    if (file.size > MAX_BODY_BYTES) throw new HttpError(400, "That file is too large.");
    const result = await attachImage(actor, { ...target, bytes: Buffer.from(await file.arrayBuffer()), store: firebaseImageStore() });
    revalidateTag(LEAGUE_TAG);
    return ok(result, { status: 201 });
  });
}

export function DELETE(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const json = await req.json().catch(() => { throw new HttpError(400, "Invalid request body."); });
    const target = uploadTargetSchema.parse(json);
    const actor = await authorizeKind(target.kind);
    if (!isStorageConfigured()) throw new HttpError(503, "Image storage is not configured on this site yet.");
    await removeImage(actor, { ...target, store: firebaseImageStore() });
    revalidateTag(LEAGUE_TAG);
    return ok();
  });
}
