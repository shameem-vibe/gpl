/** Safe to import from client components (no server-only code). */
const ORIGIN = "https://firebasestorage.googleapis.com";

/** Deterministic public download URL. Access is controlled by storage.rules (public/** is readable, never writable). */
export const publicImageUrl = (bucket: string, path: string) => `${ORIGIN}/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media`;

/** Defence in depth: only ever render images that point at our Storage origin. */
export const isStorageImageUrl = (url: string | null | undefined): url is string =>
  typeof url === "string" && url.startsWith(`${ORIGIN}/v0/b/`);
