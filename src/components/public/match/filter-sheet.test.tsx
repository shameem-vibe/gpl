import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilterSheet } from "./filter-sheet";

describe("FilterSheet (phone filters)", () => {
  it("shows a single Filters button and keeps the form out of the page until it is opened", () => {
    const html = renderToStaticMarkup(<FilterSheet activeCount={0}><form id="inner-form" /></FilterSheet>);
    expect(html).toContain("Filters");
    expect(html).toContain("<button");
    expect(html).not.toContain("inner-form");
    expect(html).not.toContain("rounded-full");
  });
  it("shows how many filters are active", () => {
    const html = renderToStaticMarkup(<FilterSheet activeCount={3}>{null}</FilterSheet>);
    expect(html).toContain(">3<");
    expect(html).toContain("3 active");
  });
});
