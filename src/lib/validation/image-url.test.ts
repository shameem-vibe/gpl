import { describe, expect, it } from "vitest";
import { imageHostAllowlist, imageUrlProblem, isSafeImageUrl, optionalImageUrl } from "./image-url";

const ok = (u: string, allowed: string[] | null = null) => expect(imageUrlProblem(u, allowed)).toBeNull();
const bad = (u: string, allowed: string[] | null = null) => expect(imageUrlProblem(u, allowed), u).not.toBeNull();

describe("image URL rules", () => {
  it("accepts ordinary https image links", () => {
    ok("https://res.cloudinary.com/demo/image/upload/v1/player.jpg");
    ok("https://i.imgur.com/abc123.png");
    ok("https://example.com/a/b.webp?w=400&token=x#frag");
    ok("  https://example.com/p.jpg  ");
  });
  it("refuses every scheme except https", () => {
    for (const u of ["http://example.com/a.jpg", "javascript:alert(1)", "data:image/png;base64,AAAA", "blob:https://example.com/x", "file:///etc/passwd", "ftp://example.com/a.jpg", "//example.com/a.jpg", "example.com/a.jpg", ""]) bad(u);
  });
  it("refuses credentials, ports, IP addresses and internal host names", () => {
    for (const u of [
      "https://user:pass@example.com/a.jpg", "https://user@example.com/a.jpg", "https://example.com:8443/a.jpg",
      "https://127.0.0.1/a.jpg", "https://192.168.0.10/a.jpg", "https://169.254.169.254/latest", "https://[::1]/a.jpg", "https://[2001:db8::1]/a.jpg",
      "https://localhost/a.jpg", "https://app.localhost/a.jpg", "https://printer.local/a.jpg", "https://db.internal/a.jpg", "https://intranet/a.jpg",
    ]) bad(u);
  });
  it("limits the length", () => {
    ok(`https://example.com/${"a".repeat(470)}`);
    bad(`https://example.com/${"a".repeat(500)}`);
  });
  it("can be restricted to an allowlist of hosts, including their subdomains", () => {
    const allowed = ["res.cloudinary.com", "imgur.com"];
    ok("https://res.cloudinary.com/x.jpg", allowed);
    ok("https://i.imgur.com/x.jpg", allowed);
    bad("https://evil.com/x.jpg", allowed);
    bad("https://res.cloudinary.com.evil.com/x.jpg", allowed);
    bad("https://notimgur.com/x.jpg", allowed);
  });
  it("reads the allowlist from the environment value", () => {
    expect(imageHostAllowlist("")).toBeNull();
    expect(imageHostAllowlist(undefined)).toBeNull();
    expect(imageHostAllowlist(" Res.Cloudinary.com , i.imgur.com ,")).toEqual(["res.cloudinary.com", "i.imgur.com"]);
  });
  it("type guard accepts only safe links", () => {
    expect(isSafeImageUrl("https://example.com/a.jpg")).toBe(true);
    for (const v of ["javascript:alert(1)", "", null, undefined, "http://example.com/a.jpg"]) expect(isSafeImageUrl(v as string)).toBe(false);
  });
});

describe("optionalImageUrl schema", () => {
  it("treats empty and missing-like values as no image", () => {
    expect(optionalImageUrl.parse("")).toBeNull();
    expect(optionalImageUrl.parse("   ")).toBeNull();
    expect(optionalImageUrl.parse(null)).toBeNull();
  });
  it("keeps a valid link (trimmed) and rejects bad ones with a clear message", () => {
    expect(optionalImageUrl.parse(" https://example.com/a.jpg ")).toBe("https://example.com/a.jpg");
    const r = optionalImageUrl.safeParse("javascript:alert(1)");
    expect(r.success).toBe(false);
    expect(optionalImageUrl.safeParse(123).success).toBe(false);
    expect(optionalImageUrl.safeParse({}).success).toBe(false);
  });
});
