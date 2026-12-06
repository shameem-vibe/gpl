import { describe, expect, it } from "vitest";
import { isSafeImageUrl } from "@/lib/validation/image-url";

/** The auction screens render player photos with RemoteImage, which accepts any safe https link (no host allow-list crash). */
describe("player photo links on the auction screens", () => {
  it("accepts the Google thumbnail link that crashed next/image", () => {
    expect(isSafeImageUrl("https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSHOuC_8IL48aY-hO2PxP1w6aZMWqKYC9-DyfGg-vuk_g&s=10")).toBe(true);
  });
  it("still refuses unsafe links", () => {
    for (const u of ["http://example.com/a.jpg", "javascript:alert(1)", "data:image/png;base64,xx", "https://127.0.0.1/a.png", "", null, undefined]) expect(isSafeImageUrl(u as string)).toBe(false);
  });
});
