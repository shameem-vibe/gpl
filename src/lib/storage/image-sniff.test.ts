import { describe, expect, it } from "vitest";
import { sniffImage } from "./image-sniff";
import { isStorageImageUrl, publicImageUrl } from "./urls";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);

describe("image sniffing", () => {
  it("recognises JPEG, PNG and WebP by content", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.ext).toBe("png");
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0, 0]);
    expect(sniffImage(webp)?.mime).toBe("image/webp");
  });
  it("rejects SVG, GIF, HTML, executables and short or empty input", () => {
    const enc = (s: string) => new TextEncoder().encode(s.padEnd(20, " "));
    expect(sniffImage(enc("<svg xmlns='http://www.w3.org/2000/svg'><script>"))).toBeNull();
    expect(sniffImage(enc("GIF89a"))).toBeNull();
    expect(sniffImage(enc("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImage(bytes(0x4d, 0x5a, 0x90))).toBeNull(); // Windows executable
    expect(sniffImage(new Uint8Array(0))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });
  it("only trusts Firebase Storage image URLs", () => {
    const url = publicImageUrl("b.firebasestorage.app", "public/teams/t1/logo-x.png");
    expect(isStorageImageUrl(url)).toBe(true);
    expect(url).toContain("public%2Fteams%2Ft1%2Flogo-x.png");
    expect(isStorageImageUrl("https://evil.example/x.png")).toBe(false);
    expect(isStorageImageUrl("javascript:alert(1)")).toBe(false);
    expect(isStorageImageUrl(null)).toBe(false);
  });
});
