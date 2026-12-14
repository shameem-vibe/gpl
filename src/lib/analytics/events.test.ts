import { describe, expect, it } from "vitest";
import { cleanParams, isEventName, isValidGaId, pageInfoOf } from "./events";

describe("GA id and event names", () => {
  it("accepts only a real-looking measurement id", () => {
    expect(isValidGaId("G-ABCD123456")).toBe(true);
    for (const bad of ["", "UA-12345-1", "G-", "g-abcd1234", "G-AB\"><script>", undefined, null]) expect(isValidGaId(bad as never)).toBe(false);
  });
  it("only allows known event names", () => {
    expect(isEventName("registration_success")).toBe(true);
    expect(isEventName("purchase")).toBe(false);
    expect(isEventName(undefined)).toBe(false);
  });
});

describe("cleanParams", () => {
  it("keeps short simple values and drops private-looking or invalid ones", () => {
    expect(cleanParams({ label: "  Register   now ", count: 3, ok: true })).toEqual({ label: "Register now", count: 3, ok: true });
    expect(cleanParams({ phone: "01712345678" })).toEqual({});
    expect(cleanParams({ note: "call +880 1712-345678 please" })).toEqual({});
    expect(cleanParams({ mail: "a.b@example.com" })).toEqual({});
    expect(cleanParams({ "Bad Key": "x", ok_key: "fine" })).toEqual({ ok_key: "fine" });
    expect(cleanParams({ long: "x".repeat(300) }).long).toHaveLength(100);
    expect(cleanParams(undefined)).toEqual({});
  });
});

describe("pageInfoOf", () => {
  it("classifies public pages and ids", () => {
    expect(pageInfoOf("/")).toEqual({ pageType: "home", event: "view_home", params: {} });
    expect(pageInfoOf("/matches")?.event).toBe("view_fixtures");
    expect(pageInfoOf("/matches/m-12/")).toEqual({ pageType: "match", event: "view_match", params: { match_id: "m-12" } });
    expect(pageInfoOf("/news/abc")?.event).toBe("view_news_article");
    expect(pageInfoOf("/register-player?season=1")?.pageType).toBe("registration");
    expect(pageInfoOf("/something-new")).toEqual({ pageType: "something-new", event: null, params: {} });
  });
  it("never tracks the admin panel", () => {
    for (const p of ["/admin", "/admin/login", "/admin/matches/m1"]) expect(pageInfoOf(p)).toBeNull();
  });
});
