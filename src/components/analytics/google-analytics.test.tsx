import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleAnalytics } from "./google-analytics";

afterEach(() => vi.unstubAllEnvs());

/** next/script renders nothing in static markup, so the element tree is inspected instead. */
function flat(n: ReactNode, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(n)) n.forEach((c) => flat(c, out));
  else if (n && typeof n === "object" && "props" in n) { out.push(n as ReactElement); flat((n as ReactElement<{ children?: ReactNode }>).props.children, out); }
  return out;
}
const text = (els: ReactElement[]) => JSON.stringify(els.map((e) => e.props));

describe("GoogleAnalytics", () => {
  it("loads nothing when no id is configured or the id is invalid", () => {
    vi.stubEnv("NEXT_PUBLIC_GA_ID", ""); expect(GoogleAnalytics()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_GA_ID", "G-ABC\"><script>alert(1)</script>"); expect(GoogleAnalytics()).toBeNull();
  });
  it("loads gtag with page views off (the tracker sends them) and IP anonymisation when an id is set", () => {
    vi.stubEnv("NEXT_PUBLIC_GA_ID", "G-ABCD123456");
    const out = text(flat(GoogleAnalytics()));
    expect(out).toContain("googletagmanager.com/gtag/js?id=G-ABCD123456");
    expect(out).toContain("send_page_view:false");
    expect(out).toContain("anonymize_ip:true");
    expect(out).toContain('"gaId":"G-ABCD123456"');
  });
});
