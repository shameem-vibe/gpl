import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VideoCard } from "./video-modal";

describe("VideoCard", () => {
  it("is a button (not a link to another page) and loads no player until it is opened", () => {
    const html = renderToStaticMarkup(createElement(VideoCard, { id: "v1", title: "Final highlights", youtubeId: "dQw4w9WgXcQ" }));
    expect(html).toContain("<button");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("<iframe");
    expect(html).toContain("Final highlights");
  });
  it("renders nothing for an invalid YouTube id", () => {
    expect(renderToStaticMarkup(createElement(VideoCard, { id: "v1", title: "x", youtubeId: "bad id" }))).toBe("");
  });
});
