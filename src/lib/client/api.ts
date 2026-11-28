"use client";
/** Browser helpers for the admin API. Errors are thrown as Error(message) with the server's safe message. */

export async function apiRequest<T = unknown>(method: "POST" | "PATCH" | "PUT" | "DELETE", url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

export async function uploadImage(kind: string, entityId: string, file: Blob): Promise<{ url: string }> {
  const form = new FormData();
  form.set("kind", kind);
  form.set("entityId", entityId);
  form.set("file", file, "upload");
  const res = await fetch("/api/admin/uploads", { method: "POST", body: form });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) throw new Error(data.error ?? "The upload failed. Please try again.");
  return { url: data.url };
}

/**
 * Downscales and re-encodes in the browser (max edge, WebP with JPEG fallback) so uploads stay small and fast
 * on village mobile connections. The server independently re-validates type and size; this is only an optimisation.
 */
export async function optimizeImage(file: File, maxEdge: number): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose a JPEG, PNG or WebP image.");
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That image could not be read."); });
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.85));
  const webp = await toBlob("image/webp");
  const out = webp && webp.type === "image/webp" ? webp : await toBlob("image/jpeg");
  if (!out) throw new Error("That image could not be processed.");
  return out;
}
