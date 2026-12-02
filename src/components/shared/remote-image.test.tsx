import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RemoteImage } from "./remote-image";

const html = (src: string | null, fallback?: string) =>
  renderToStaticMarkup(createElement(RemoteImage, { src, alt: "x", width: 10, height: 10, fallback: fallback ? createElement("span", null, fallback) : null }));

describe("RemoteImage", () => {
  it("renders a safe https link with no Referer, lazy loading and no optimiser", () => {
    const out = html("https://i.imgur.com/p.jpg");
    expect(out).toContain("<img");
    expect(out).toContain('src="https://i.imgur.com/p.jpg"');
    expect(out).toContain('referrerPolicy="no-referrer"');
    expect(out).toContain('loading="lazy"');
  });
  it("never renders unsafe or missing links, and shows the fallback instead", () => {
    for (const bad of ["javascript:alert(1)", "http://example.com/a.jpg", "data:image/png;base64,AAAA", "https://127.0.0.1/a.jpg", "https://u:p@example.com/a.jpg", "", null]) {
      const out = html(bad, "FALLBACK");
      expect(out, String(bad)).not.toContain("<img");
      expect(out, String(bad)).toContain("FALLBACK");
    }
  });
  it("shows nothing at all when there is no fallback", () => {
    expect(html(null)).toBe("");
  });
});
