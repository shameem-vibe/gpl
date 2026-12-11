import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "b", isAdminConfigured: () => true, isStorageConfigured: () => true };
});

import { actor } from "../helpers/league-env";
import { decodeCardImage, sniffImageType } from "@/domain/match-card-image";
import { matchNewsSchema } from "@/lib/validation/match-news";
import { updateSettingsSchema } from "@/lib/validation/settings";
import { matchNewsId, postMatchNews } from "@/lib/services/match-news";
import { updateSiteSettings } from "@/lib/services/settings";
import { getSiteSettings } from "@/lib/repositories/settings";
import { getMatchCard } from "@/lib/repositories/match-cards";
import { toNews } from "@/lib/repositories/content";
import { DEFAULT_SETTINGS } from "@/types/settings";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]);
const b64 = (b: Buffer) => b.toString("base64");
const raw = (p: string) => h.db.read(p) as Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
const input = (over: Record<string, unknown> = {}) => matchNewsSchema.parse({ title: "Blue Lions-কে ৫৪ রানে পরাজিত করল Red Hawks", excerpt: "সংক্ষেপে", body: "প্রথম অনুচ্ছেদ\n\nদ্বিতীয় অনুচ্ছেদ", status: "published", image: b64(JPEG), ...over });
const seedMatch = (over: Record<string, unknown> = {}) => h.db.seed("matches/m1", { seasonId: "s", tournamentId: "t", matchNumber: 3, teamAId: "a", teamBId: "b", teamNames: { a: "A", b: "B" }, finalized: true, published: true, status: "completed", result: { type: "tie" }, ...over });

beforeEach(() => h.db.reset());

describe("card image validation", () => {
  it("accepts JPEG and PNG by their bytes and refuses everything else", () => {
    expect(sniffImageType(JPEG)).toBe("image/jpeg");
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(decodeCardImage(`data:image/jpeg;base64,${b64(JPEG)}`).contentType).toBe("image/jpeg");
    expect(() => decodeCardImage(b64(Buffer.from("<svg onload=alert(1)>".repeat(20))))).toThrow(/JPEG or PNG/);
    expect(() => decodeCardImage("not base64 !!")).toThrow(/not valid/);
    expect(() => decodeCardImage(b64(Buffer.concat([JPEG, Buffer.alloc(800 * 1024)])))).toThrow(/too large/);
  });
  it("is enforced by the schema, and unknown fields are rejected", () => {
    expect(matchNewsSchema.safeParse({ title: "abc", excerpt: "abc", body: "x", status: "published", image: b64(Buffer.alloc(300, 1)) }).success).toBe(false);
    expect(matchNewsSchema.safeParse({ title: "abc", excerpt: "abc", body: "x", status: "published", image: b64(JPEG), category: "auction" }).success).toBe(false);
  });
});

describe("postMatchNews", () => {
  it("creates one article per match with its image, and updates it instead of duplicating", async () => {
    seedMatch();
    const first = await postMatchNews(actor, "m1", input());
    expect(first).toEqual({ id: matchNewsId("m1"), created: true });
    const doc = raw("news/match-m1")!;
    expect(doc).toMatchObject({ category: "results", status: "published", matchId: "m1", coverImageUrl: null });
    expect(doc.cardImageUrl).toMatch(/^\/api\/match-card\/m1\?v=\d+$/);
    expect(toNews({ id: "x", exists: true, data: () => doc } as never)?.cardImageUrl).toBe(doc.cardImageUrl);
    expect((await getMatchCard("m1"))?.contentType).toBe("image/jpeg");
    const again = await postMatchNews(actor, "m1", input({ title: "নতুন শিরোনাম", status: "draft", image: b64(PNG) }));
    expect(again.created).toBe(false);
    expect(h.db.all("news")).toHaveLength(1);
    expect(raw("news/match-m1")).toMatchObject({ title: "নতুন শিরোনাম", status: "draft" });
    expect((await getMatchCard("m1"))?.contentType).toBe("image/png");
    const actions = h.db.all("auditLogs").map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["content.create", "content.publish", "content.update", "content.unpublish"]));
  });
  it("refuses a missing or unfinished match", async () => {
    await expect(postMatchNews(actor, "nope", input())).rejects.toThrow(/not found/i);
    seedMatch({ finalized: false });
    await expect(postMatchNews(actor, "m1", input())).rejects.toThrow(/finalized/);
    expect(h.db.all("news")).toHaveLength(0);
    expect(raw("matchCards/m1")).toBeUndefined();
  });
});

describe("site settings", () => {
  it("returns the defaults until something is saved, then merges and audits changes", async () => {
    expect(await getSiteSettings()).toEqual(DEFAULT_SETTINGS);
    await updateSiteSettings(actor, updateSettingsSchema.parse({ facebookUrl: "https://facebook.com/gpl", announcementEnabled: true, announcementText: "রেজিস্ট্রেশন চলছে" }));
    const s = await getSiteSettings();
    expect(s).toMatchObject({ facebookUrl: "https://facebook.com/gpl", announcementEnabled: true, announcementText: "রেজিস্ট্রেশন চলছে", leagueName: DEFAULT_SETTINGS.leagueName });
    expect(h.db.all("auditLogs").some((a) => a.action === "settings.update")).toBe(true);
    await expect(updateSiteSettings(actor, { facebookUrl: "https://facebook.com/gpl" })).rejects.toThrow(/Nothing changed/);
  });
  it("only accepts https links, valid emails and a banner with text", () => {
    for (const bad of [{ facebookUrl: "javascript:alert(1)" }, { youtubeUrl: "http://x.com" }, { announcementLink: "//evil.com" }, { contactEmail: "nope" }, { unknown: 1 }, {}]) expect(updateSettingsSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(updateSettingsSchema.safeParse({ announcementEnabled: true, announcementText: "" }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ facebookUrl: "", contactEmail: "" }).success).toBe(true);
  });
  it("never lets a bad stored link reach the page", async () => {
    h.db.seed("settings/site", { facebookUrl: "javascript:alert(1)", youtubeUrl: "https://youtube.com/@gpl" });
    const s = await getSiteSettings();
    expect(s.facebookUrl).toBe("");
    expect(s.youtubeUrl).toBe("https://youtube.com/@gpl");
  });
});
