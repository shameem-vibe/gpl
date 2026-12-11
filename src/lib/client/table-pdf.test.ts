import { describe, expect, it } from "vitest";
import { pageCount, ROWS_PER_PAGE } from "./table-pdf";

describe("table pdf paging", () => {
  it("splits rows across pages and always has at least one page", () => {
    expect(ROWS_PER_PAGE).toBeGreaterThan(10);
    expect(pageCount(0)).toBe(1);
    expect(pageCount(ROWS_PER_PAGE)).toBe(1);
    expect(pageCount(ROWS_PER_PAGE + 1)).toBe(2);
    expect(pageCount(ROWS_PER_PAGE * 3)).toBe(3);
  });
});
