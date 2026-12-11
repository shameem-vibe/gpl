import { describe, expect, it } from "vitest";
import { followLinesOf } from "./follow-lines";

const base = { followMessage: "ফলো করুন GPL", facebookUrl: "", youtubeUrl: "", instagramUrl: "", whatsappUrl: "" };
describe("followLinesOf", () => {
  it("prints the message and the first two social addresses without the protocol", () => {
    expect(followLinesOf({ ...base, facebookUrl: "https://www.facebook.com/gpl/", youtubeUrl: "https://youtube.com/@gpl", instagramUrl: "https://instagram.com/gpl" }))
      .toEqual(["ফলো করুন GPL", "facebook.com/gpl  ·  youtube.com/@gpl"]);
  });
  it("copes with nothing set", () => {
    expect(followLinesOf(base)).toEqual(["ফলো করুন GPL"]);
    expect(followLinesOf({ ...base, followMessage: " " })).toEqual([]);
  });
});
