import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types/domain";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb, session: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), isAdminConfigured: () => true };
});
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: h.revalidateTag, unstable_cache: (fn: unknown) => fn }));

import { parseYouTubeId, toParagraphs } from "@/domain/content-rules";
import { contentSchemas } from "@/lib/validation/content";
import { createContent, updateContent } from "@/lib/services/content";
import * as collection from "@/app/api/admin/content/[kind]/route";
import * as item from "@/app/api/admin/content/[kind]/[id]/route";
import { actor } from "../helpers/league-env";

const HOST = "gpl.test";
const mk = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/x`, { method, headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const actions = () => h.db.all("auditLogs").map((a) => a.action as string);

beforeEach(() => { h.db.reset(); vi.clearAllMocks(); });

describe("YouTube ids", () => {
  const ID = "dQw4w9WgXcQ";
  it.each([
    [ID, ID], [`https://www.youtube.com/watch?v=${ID}&t=5`, ID], [`https://youtu.be/${ID}`, ID], [`https://youtube.com/live/${ID}?feature=share`, ID],
    [`https://www.youtube.com/embed/${ID}`, ID], [`https://m.youtube.com/shorts/${ID}`, ID],
  ])("accepts %s", (input, id) => expect(parseYouTubeId(input)).toBe(id));
  it.each(["", "short", "https://evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "https://youtube.com.evil.io/watch?v=dQw4w9WgXcQ", `https://youtube.com/watch?v=${ID}x`])("rejects %j", (input) => expect(parseYouTubeId(input)).toBeNull());
  it("splits plain text into paragraphs and never interprets markup", () => {
    expect(toParagraphs("One\n\n\nTwo <b>x</b>\n\n")).toEqual(["One", "Two <b>x</b>"]);
  });
});

describe("content validation", () => {
  it("refuses non-https sponsor links and unknown fields", () => {
    const base = { name: "Acme", tier: "gold" };
    expect(contentSchemas.sponsors.create.safeParse({ ...base, websiteUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(contentSchemas.sponsors.create.safeParse({ ...base, websiteUrl: "http://acme.test" }).success).toBe(false);
    expect(contentSchemas.sponsors.create.safeParse({ ...base, websiteUrl: "https://acme.test" }).success).toBe(true);
    expect(contentSchemas.sponsors.create.safeParse({ ...base, role: "superAdmin" }).success).toBe(false);
  });
  it("stores only the YouTube id", () => {
    const r = contentSchemas.videos.create.parse({ title: "Highlights", youtubeId: "https://youtu.be/dQw4w9WgXcQ" });
    expect(r.youtubeId).toBe("dQw4w9WgXcQ");
    expect(r.status).toBe("draft");
  });
  it("rejects an empty patch", () => expect(contentSchemas.news.update.safeParse({}).success).toBe(false));
});

describe("content service", () => {
  const news = { title: "Registration is open", excerpt: "Sign up now", body: "Hello", category: "announcement" as const, coverImageUrl: null, status: "draft" as const };
  it("creates a draft without a publish date", async () => {
    const { id } = await createContent(actor as never, "news", news);
    expect(id).toBe("registration-is-open");
    expect(h.db.read(`news/${id}`)).toMatchObject({ status: "draft", publishedAt: null, createdBy: "admin1" });
    expect(actions()).toEqual(["content.create"]);
  });
  it("stamps publishedAt once, keeps it when unpublished and republished, and audits each step", async () => {
    const { id } = await createContent(actor as never, "news", news);
    await updateContent(actor as never, "news", id, { status: "published" });
    const first = h.db.read(`news/${id}`)!.publishedAt;
    expect(first).toBeTruthy();
    await updateContent(actor as never, "news", id, { status: "draft" });
    await updateContent(actor as never, "news", id, { status: "published" });
    expect(h.db.read(`news/${id}`)!.publishedAt).toBe(first);
    expect(actions()).toEqual(["content.create", "content.publish", "content.unpublish", "content.publish"]);
  });
  it("logs a field edit and refuses a no-op or a missing document", async () => {
    const { id } = await createContent(actor as never, "news", news);
    await updateContent(actor as never, "news", id, { title: "New title" });
    expect(actions()).toContain("content.update");
    await expect(updateContent(actor as never, "news", id, { title: "New title" })).rejects.toMatchObject({ status: 400 });
    await expect(updateContent(actor as never, "news", "nope", { title: "x" })).rejects.toMatchObject({ status: 404 });
  });
  it("manages streams with a live flag and no status", async () => {
    const { id } = await createContent(actor as never, "streams", { title: "Match 1", youtubeId: "dQw4w9WgXcQ", matchId: null, isLive: false });
    await updateContent(actor as never, "streams", id, { isLive: true });
    expect(h.db.read(`streams/${id}`)).toMatchObject({ isLive: true });
    expect(h.db.read(`streams/${id}`)).not.toHaveProperty("status");
  });
});

describe("content API authorization", () => {
  const ROLES: Role[] = ["superAdmin", "admin", "scorer", "editor", "auctionManager"];
  const allowed: Record<string, Role[]> = {
    news: ["superAdmin", "admin", "editor"], videos: ["superAdmin", "admin", "editor"],
    sponsors: ["superAdmin", "admin", "editor"], streams: ["superAdmin", "admin", "editor"],
  };
  const body: Record<string, unknown> = {
    news: { title: "Title here", excerpt: "Sum", body: "Body", category: "general" },
    videos: { title: "Title here", youtubeId: "dQw4w9WgXcQ" },
    sponsors: { name: "Acme", tier: "gold" },
    streams: { title: "Title here", youtubeId: "dQw4w9WgXcQ" },
  };
  for (const kind of Object.keys(allowed)) {
    for (const role of ROLES) {
      it(`${kind}: ${role} is ${allowed[kind]!.includes(role) ? "allowed" : "denied"}`, async () => {
        as(role);
        const res = await collection.POST(mk("POST", body[kind]), { params: Promise.resolve({ kind }) });
        expect(res.status).toBe(allowed[kind]!.includes(role) ? 201 : 403);
        if (res.status === 403) expect(h.db.all(kind)).toHaveLength(0);
      });
    }
  }
  it("rejects anonymous, cross-origin and unknown kinds before touching data", async () => {
    as(null);
    expect((await collection.POST(mk("POST", body.news), { params: Promise.resolve({ kind: "news" }) })).status).toBe(401);
    as("admin");
    expect((await collection.POST(mk("POST", body.news, { origin: "https://evil.test" }), { params: Promise.resolve({ kind: "news" }) })).status).toBe(403);
    expect((await collection.POST(mk("POST", body.news), { params: Promise.resolve({ kind: "users" }) })).status).toBe(404);
    expect(h.db.all("news")).toHaveLength(0);
  });
  it("rejects forged fields and malformed ids, and invalidates the cache on success", async () => {
    as("admin");
    expect((await collection.POST(mk("POST", { ...(body.news as object), status: "published", publishedAt: "2020-01-01" }), { params: Promise.resolve({ kind: "news" }) })).status).toBe(400);
    expect((await item.PATCH(mk("PATCH", { title: "x1x" }), { params: Promise.resolve({ kind: "news", id: "../x" }) })).status).toBe(400);
    expect((await collection.POST(mk("POST", body.news), { params: Promise.resolve({ kind: "news" }) })).status).toBe(201);
    expect(h.revalidateTag).toHaveBeenCalledWith("content");
  });
  it("blocks preview mode", async () => {
    h.session.mockResolvedValue({ uid: "preview", email: "p@x", role: "superAdmin", preview: true });
    expect((await collection.POST(mk("POST", body.news), { params: Promise.resolve({ kind: "news" }) })).status).toBe(403);
  });
});
