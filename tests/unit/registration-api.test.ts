import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types/domain";

const m = vi.hoisted(() => ({
  getCurrentAdmin: vi.fn(), revalidateTag: vi.fn(), verifyAppCheckToken: vi.fn(async (_t: string) => undefined), durable: vi.fn(async (..._a: unknown[]) => true),
  svc: {
    submitApplication: vi.fn(async () => ({ reference: "GPL-2026-ABCD2345", seasonId: "s1", seasonName: "S1" })),
    trackApplication: vi.fn(async () => ({ applicationReference: "GPL-2026-ABCD2345", status: "submitted" })),
    respondToRequest: vi.fn(async () => undefined),
    approveApplication: vi.fn(async () => ({ playerId: "p1", created: true, alreadyApproved: false })),
    changeApplicationStatus: vi.fn(async () => undefined),
    addInternalNote: vi.fn(async () => undefined),
    setRegistrationEnabled: vi.fn(async () => undefined),
  },
}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => m.getCurrentAdmin(), SESSION_COOKIE: "gpl_session" }));
vi.mock("next/cache", () => ({ revalidateTag: m.revalidateTag }));
vi.mock("@/lib/firebase/admin", () => ({ verifyAppCheckToken: (t: string) => m.verifyAppCheckToken(t) }));
vi.mock("@/lib/security/durable-rate-limit", () => ({ durableRateLimit: (...a: unknown[]) => m.durable(...a) }));
vi.mock("@/lib/services/registration", () => m.svc);
vi.mock("@/lib/services/registration-admin", () => m.svc);
vi.mock("@/lib/services/seasons", () => m.svc);

import * as submit from "@/app/api/registration/route";
import * as track from "@/app/api/registration/track/route";
import * as respond from "@/app/api/registration/respond/route";
import * as status from "@/app/api/admin/registrations/[id]/status/route";
import * as notes from "@/app/api/admin/registrations/[id]/notes/route";
import * as toggle from "@/app/api/admin/seasons/[id]/registration/route";
import { __resetRateLimit } from "@/lib/security/rate-limit";
import { registrationFormSchema } from "@/lib/validation/registration";

const HOST = "gpl.test";
const valid = {
  seasonId: "gpl-season-1", fullName: "Rahim Uddin", dateOfBirth: "2000-05-10", phoneNumber: "01712345678", email: "", village: "Gobindapur",
  address: "Ward 3, Gobindapur", playingRole: "batsman", battingStyle: "right_hand", photoUrl: "https://i.imgur.com/rahim.jpg", consent: true, website: "",
};
let ipCounter = 0;
/** every request comes from a fresh IP unless a test pins one, so unrelated tests never trip the burst limiter */
const headers = (extra: Record<string, string> = {}) => ({ host: HOST, origin: `https://${HOST}`, "x-forwarded-for": `198.51.100.${++ipCounter % 250}`, ...extra });
/** The application is a JSON body; the optional photograph is just a link inside it. */
const submitReq = (data: unknown, h: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/registration`, { method: "POST", headers: { "content-type": "application/json", ...headers(h) }, body: typeof data === "string" ? data : JSON.stringify(data) });
const json = (path: string, body: unknown, h: Record<string, string> = {}) =>
  new Request(`https://${HOST}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers(h) }, body: JSON.stringify(body) });
const ctx = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });
const as = (role: Role | null, extra = {}) => m.getCurrentAdmin.mockResolvedValue(role ? { uid: "actor", email: "a@b.co", displayName: "A", role, ...extra } : null);

beforeEach(() => {
  vi.clearAllMocks(); __resetRateLimit();
  m.durable.mockResolvedValue(true);
  delete process.env.REGISTRATION_REQUIRE_APPCHECK;
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/registration (public)", () => {
  it("accepts a valid application and returns only the reference and season", async () => {
    const res = await submit.POST(submitReq(valid));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ reference: "GPL-2026-ABCD2345", seasonId: "s1", seasonName: "S1" });
    const [input] = m.svc.submitApplication.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(input).toMatchObject({ fullName: "Rahim Uddin", phoneNumber: "01712345678", bowlingStyle: "none", photoUrl: "https://i.imgur.com/rahim.jpg" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("accepts exactly what the browser sends: the parsed form output (email null, jersey null)", async () => {
    const browserPayload = registrationFormSchema.parse(valid);
    expect(browserPayload.email).toBeNull();
    expect((await submit.POST(submitReq(browserPayload))).status).toBe(201);
  });
  it("works without a photo link: it is optional", async () => {
    const { photoUrl: _drop, ...without } = valid;
    expect((await submit.POST(submitReq(without))).status).toBe(201);
    expect((await submit.POST(submitReq({ ...valid, photoUrl: "" }))).status).toBe(201);
    expect((await submit.POST(submitReq({ ...valid, photoUrl: null }))).status).toBe(201);
  });
  it("rejects forged privileged fields, a filled honeypot, bad JSON and bad values", async () => {
    for (const extra of [{ status: "approved" }, { playerId: "p1" }, { teamId: "t1" }, { website: "http://spam" }, { photoPath: "x" }, { profileImageUrl: "https://x.com/a.jpg" }]) {
      expect((await submit.POST(submitReq({ ...valid, ...extra }))).status).toBe(400);
    }
    expect((await submit.POST(submitReq("{not json"))).status).toBe(400);
    expect((await submit.POST(submitReq({ ...valid, phoneNumber: "123" }))).status).toBe(400);
    expect(m.svc.submitApplication).not.toHaveBeenCalled();
  });
  it("rejects unsafe photo links: scripts, http, data URLs, IP addresses, credentials, local hosts", async () => {
    for (const bad of ["javascript:alert(1)", "http://example.com/a.jpg", "data:image/png;base64,AAAA", "https://127.0.0.1/a.jpg", "https://169.254.169.254/x", "https://user:pw@example.com/a.jpg", "https://localhost/a.jpg", "https://example.com:8443/a.jpg", `https://example.com/${"a".repeat(600)}`]) {
      const res = await submit.POST(submitReq({ ...valid, photoUrl: bad }));
      expect(res.status, bad).toBe(400);
    }
    expect(m.svc.submitApplication).not.toHaveBeenCalled();
  });
  it("blocks cross-origin posts", async () => {
    expect((await submit.POST(submitReq(valid, { origin: "https://evil.com" }))).status).toBe(403);
    expect(m.svc.submitApplication).not.toHaveBeenCalled();
  });
  it("fails closed in production when REGISTRATION_SECRET is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("REGISTRATION_SECRET", "");
    expect((await submit.POST(submitReq(valid))).status).toBe(503);
    expect((await track.POST(json("/api/registration/track", { reference: "GPL-2026-ABCD2345", phoneNumber: "01712345678" }))).status).toBe(503);
    expect(m.svc.submitApplication).not.toHaveBeenCalled();
    vi.stubEnv("REGISTRATION_SECRET", "x".repeat(40));
    expect((await submit.POST(submitReq(valid))).status).toBe(201);
  });
  it("requires a valid Firebase App Check token when enforcement is on", async () => {
    vi.stubEnv("REGISTRATION_REQUIRE_APPCHECK", "true");
    expect((await submit.POST(submitReq(valid))).status).toBe(403);
    m.verifyAppCheckToken.mockRejectedValueOnce(new Error("bad token"));
    expect((await submit.POST(submitReq(valid, { "x-firebase-appcheck": "forged" }))).status).toBe(403);
    expect((await submit.POST(submitReq(valid, { "x-firebase-appcheck": "good" }))).status).toBe(201);
    expect(m.verifyAppCheckToken).toHaveBeenLastCalledWith("good");
    expect(m.svc.submitApplication).toHaveBeenCalledTimes(1);
  });
  it("does not demand App Check when enforcement is off", async () => {
    expect((await submit.POST(submitReq(valid))).status).toBe(201);
    expect(m.verifyAppCheckToken).not.toHaveBeenCalled();
  });
  it("rate limits: durable limit exceeded -> 429 and nothing is stored", async () => {
    m.durable.mockResolvedValueOnce(false);
    expect((await submit.POST(submitReq(valid))).status).toBe(429);
    expect(m.svc.submitApplication).not.toHaveBeenCalled();
    expect(m.durable).toHaveBeenCalledWith("register", expect.any(String), 10, 3600);
  });
  it("rate limits: in-memory burst limit trips too", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) codes.push((await submit.POST(submitReq(valid, { "x-forwarded-for": "203.0.113.9" }))).status);
    expect(codes.slice(0, 5).every((c) => c === 201)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
  it("passes a service refusal (closed season, duplicate) through as a clean 409", async () => {
    const { HttpError } = await import("@/lib/auth/guard");
    m.svc.submitApplication.mockRejectedValueOnce(new HttpError(409, "Registration for this season has closed."));
    const res = await submit.POST(submitReq(valid));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Registration for this season has closed." });
  });
});

describe("POST /api/registration/track and /respond (public)", () => {
  const body = { reference: "gpl-2026-abcd2345", phoneNumber: "+8801712345678" };
  it("normalises input and returns what the service returns", async () => {
    const res = await track.POST(json("/api/registration/track", body));
    expect(res.status).toBe(200);
    expect(m.svc.trackApplication).toHaveBeenCalledWith({ reference: "GPL-2026-ABCD2345", phoneNumber: "01712345678" });
  });
  it("rejects malformed lookups and unknown fields without calling the service", async () => {
    for (const bad of [{ ...body, reference: "123" }, { ...body, phoneNumber: "1" }, { ...body, extra: 1 }, {}]) {
      expect((await track.POST(json("/api/registration/track", bad))).status).toBe(400);
    }
    expect(m.svc.trackApplication).not.toHaveBeenCalled();
  });
  it("is rate limited against guessing, durably", async () => {
    m.durable.mockResolvedValueOnce(false);
    expect((await track.POST(json("/api/registration/track", body))).status).toBe(429);
    expect(m.durable).toHaveBeenCalledWith("track", expect.any(String), 20, 3600);
  });
  it("blocks cross-origin lookups", async () => {
    expect((await track.POST(json("/api/registration/track", body, { origin: "https://evil.com" }))).status).toBe(403);
  });
  it("reply needs a real message and goes through the same guards", async () => {
    expect((await respond.POST(json("/api/registration/respond", { ...body, message: "ok" }))).status).toBe(400);
    expect((await respond.POST(json("/api/registration/respond", { ...body, message: "Here is my age proof." }))).status).toBe(200);
    expect(m.svc.respondToRequest).toHaveBeenCalledOnce();
    m.durable.mockResolvedValueOnce(false);
    expect((await respond.POST(json("/api/registration/respond", { ...body, message: "Here is my age proof." }))).status).toBe(429);
  });
});

const ROLES: Role[] = ["superAdmin", "admin", "scorer", "editor", "auctionManager"];
const REVIEWERS: Role[] = ["superAdmin", "admin"];
const id = ctx({ id: "reg1" });

describe.each([
  { name: "POST status", call: (r: Request) => status.POST(r, id), body: { action: "review" }, svc: "changeApplicationStatus" as const, allowed: REVIEWERS },
  { name: "POST status approve", call: (r: Request) => status.POST(r, id), body: { action: "approve" }, svc: "approveApplication" as const, allowed: REVIEWERS },
  { name: "POST notes", call: (r: Request) => notes.POST(r, id), body: { text: "Called the father" }, svc: "addInternalNote" as const, allowed: REVIEWERS },
  { name: "PATCH registration toggle", call: (r: Request) => toggle.PATCH(r, id), body: { enabled: true }, svc: "setRegistrationEnabled" as const, allowed: REVIEWERS },
])("$name", (c) => {
  const req = (h: Record<string, string> = {}, body: unknown = c.body) =>
    new Request(`https://${HOST}/api/x`, { method: c.name.startsWith("PATCH") ? "PATCH" : "POST", headers: { "content-type": "application/json", ...headers(h) }, body: JSON.stringify(body) });
  it("401 anonymous", async () => { as(null); expect((await c.call(req())).status).toBe(401); expect(m.svc[c.svc]).not.toHaveBeenCalled(); });
  for (const role of ROLES) {
    it(`${c.allowed.includes(role) ? "allows" : "forbids"} ${role}`, async () => {
      as(role);
      const res = await c.call(req());
      expect(res.status).toBe(c.allowed.includes(role) ? (c.name === "POST notes" ? 201 : 200) : 403);
      expect(m.svc[c.svc]).toHaveBeenCalledTimes(c.allowed.includes(role) ? 1 : 0);
    });
  }
  it("403 in preview mode and cross-origin; 400 on unknown fields", async () => {
    as("superAdmin", { preview: true });
    expect((await c.call(req())).status).toBe(403);
    as("superAdmin");
    expect((await c.call(req({ origin: "https://evil.com" }))).status).toBe(403);
    expect((await c.call(req({}, { ...(c.body as object), sneaky: 1 }))).status).toBe(400);
    expect(m.svc[c.svc]).not.toHaveBeenCalled();
  });
});

describe("admin status route specifics", () => {
  const post = (body: unknown) => status.POST(new Request(`https://${HOST}/x`, { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) }), id);
  it("routes approve with a player link to approval, everything else to the status service", async () => {
    as("admin");
    expect((await post({ action: "approve", linkPlayerId: "player-1", message: "Welcome" })).status).toBe(200);
    expect(m.svc.approveApplication).toHaveBeenCalledWith(expect.anything(), "reg1", { linkPlayerId: "player-1", message: "Welcome" });
    expect((await post({ action: "reject", reason: "Age limit" })).status).toBe(200);
    expect(m.svc.changeApplicationStatus).toHaveBeenCalledWith(expect.anything(), "reg1", { action: "reject", reason: "Age limit", message: undefined });
  });
  it("refuses a player link on anything but approve, and bad ids", async () => {
    as("admin");
    expect((await post({ action: "reject", reason: "x y z", linkPlayerId: "player-1" })).status).toBe(400);
    expect((await status.POST(new Request(`https://${HOST}/x`, { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify({ action: "review" }) }), ctx({ id: "../x" }))).status).toBe(400);
    expect((await post({ action: "delete" })).status).toBe(400);
  });
});
