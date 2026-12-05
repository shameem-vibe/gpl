import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), isAdminConfigured: () => true };
});
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
import { __resetRateLimit } from "@/lib/security/rate-limit";
import { GET } from "@/app/api/public/matches/[id]/live/route";

const call = (id: string, ip = "1.1.1.1") => GET(new Request("https://gpl.test/api/public/matches/x/live", { headers: { "x-forwarded-for": ip } }), { params: Promise.resolve({ id }) });
beforeEach(() => {
  h.db.reset(); __resetRateLimit();
  h.db.seed("matches/pub", { published: true, status: "live", live: { runs: 5 }, finalized: false, toss: null, result: null, battingFirstTeamId: "a", scorerUid: "SECRET", notes: "SECRET" });
  h.db.seed("matches/draft", { published: false, status: "scheduled" });
  h.db.seed("matches/pub/snapshots/scorecard", { phase: "in_play", innings: [], lastSeq: 3, version: 1 });
  h.db.seed("matches/pub/balls/000001", { seq: 1, kind: "event", innings: 1, overLabel: "0.1", label: "4", commentary: "FOUR!" });
  h.db.seed("matches/pub/balls/000002", { seq: 2, kind: "event", innings: 1, overLabel: "0.2", label: "6", commentary: "SIX!" });
  h.db.seed("matches/pub/balls/000003", { seq: 3, kind: "void", voids: 2, commentary: "removed" });
});

describe("GET /api/public/matches/[id]/live", () => {
  it("serves a published match with short CDN caching, hides cancelled balls, and leaks no private fields", async () => {
    const res = await call("pub");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=5");
    const body = await res.json();
    expect(body.state).toMatchObject({ lastSeq: 3 });
    expect(body.feed.map((f: { seq: number }) => f.seq)).toEqual([1]);
    expect(JSON.stringify(body)).not.toContain("SECRET");
    expect(Object.keys(body.match).sort()).toEqual(["battingFirstTeamId", "finalized", "live", "result", "status", "toss"]);
  });
  it("404s for unpublished or unknown matches and malformed ids", async () => {
    expect((await call("draft")).status).toBe(404);
    expect((await call("nope")).status).toBe(404);
    expect((await call("../x")).status).toBe(404);
  });
  it("rate limits a single address", async () => {
    let last = 200;
    for (let i = 0; i < 62; i++) last = (await call("pub", "9.9.9.9")).status;
    expect(last).toBe(429);
    expect((await call("pub", "8.8.8.8")).status).toBe(200);
  });
});
