/**
 * Validation of the post-match image the browser uploads. The bytes are checked here, not the file name or the claimed
 * type: a JPEG starts FF D8 FF, a PNG starts 89 50 4E 47. Anything else, or anything too large, is refused.
 */
export const CARD_IMAGE_MAX_BYTES = 700 * 1024;
export type CardImageType = "image/jpeg" | "image/png";

export function sniffImageType(b: Uint8Array): CardImageType | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  return null;
}

/** Decodes a base64 image (a `data:` prefix is tolerated). Throws a user-facing Error when it is not an acceptable image. */
export function decodeCardImage(base64: string): { bytes: Buffer; contentType: CardImageType } {
  const raw = base64.replace(/^data:[^,]*,/, "").trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw new Error("The image data is not valid.");
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length === 0) throw new Error("The image is empty.");
  if (bytes.length > CARD_IMAGE_MAX_BYTES) throw new Error(`The image is too large (at most ${Math.round(CARD_IMAGE_MAX_BYTES / 1024)} KB).`);
  const contentType = sniffImageType(bytes);
  if (!contentType) throw new Error("Only JPEG or PNG images are accepted.");
  return { bytes, contentType };
}
