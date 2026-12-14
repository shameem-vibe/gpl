import { afterEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "./track";

const setWindow = (w: unknown, nav: unknown = {}) => { vi.stubGlobal("window", w); vi.stubGlobal("navigator", nav); };
afterEach(() => vi.unstubAllGlobals());

describe("trackEvent", () => {
  it("sends a cleaned event through gtag", () => {
    const gtag = vi.fn();
    setWindow({ gtag });
    trackEvent("button_click", { label: " Register ", phone: "01712345678", page_type: "home" });
    expect(gtag).toHaveBeenCalledWith("event", "button_click", { label: "Register", page_type: "home" });
  });
  it("does nothing without gtag, with Do Not Track, or for an unknown event, and never throws", () => {
    const gtag = vi.fn();
    setWindow({}); expect(() => trackEvent("page_view")).not.toThrow();
    setWindow({ gtag }, { doNotTrack: "1" }); trackEvent("page_view");
    setWindow({ gtag }); trackEvent("purchase" as never);
    setWindow({ gtag: () => { throw new Error("boom"); } }); expect(() => trackEvent("page_view")).not.toThrow();
    expect(gtag).not.toHaveBeenCalled();
  });
});
