import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb, session: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAdmin: () => h.session(), SESSION_COOKIE: "gpl_session" }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "b", isAdminConfigured: () => true, isStorageConfigured: () => true };
});

import * as route from "@/app/api/admin/players/import/route";
import { actor, playerInput } from "../helpers/league-env";
import { importPlayers, IMPORT_BATCH_SIZE } from "@/lib/services/player-import";
import { createPlayer } from "@/lib/services/players";
import { parseCsv } from "@/lib/import/csv";
import { mapTable, type PlayerImportRow } from "@/lib/import/players";
import { ROLES, type Role } from "@/types/domain";

const csv = (lines: string[]) => mapTable(parseCsv(["Name,DOB,Mobile,Village,Role,Batting,Bowling", ...lines].join("\n"))).rows;
const row = (n: number, name: string, dob: string, phone: string, role = "Bowler", extra: Partial<PlayerImportRow["values"]> = {}): PlayerImportRow =>
  ({ line: n, values: { fullName: name, dateOfBirth: dob, phoneNumber: phone, village: "Gobindapur", playingRole: role, ...extra } });
const players = () => h.db.all("players");
beforeEach(() => h.db.reset());

describe("player import service", () => {
  it("a dry run reports what would happen and writes nothing at all", async () => {
    const out = await importPlayers(actor, csv(["Rahim Uddin,15/03/2001,01712345678,Gobindapur,Batter,Left,Right-arm fast", "Karim Mia,02/11/1998,01812345679,Gobindapur,Bowler,,"]), { dryRun: true });
    expect(out.counts).toMatchObject({ ready: 2, created: 0, invalid: 0, duplicate: 0 });
    expect(players()).toHaveLength(0);
    expect(h.db.all("auditLogs")).toHaveLength(0);
    expect(out.rows[1]!.warnings.join(" ")).toMatch(/Address left blank/);
  });
  it("creates each valid player through the normal path: public profile, private profile, audit entry", async () => {
    const out = await importPlayers(actor, csv(["Rahim Uddin,15/03/2001,01712345678,Gobindapur,Batter,Left,Right-arm fast"]), { dryRun: false });
    expect(out.counts.created).toBe(1);
    const id = out.rows[0]!.playerId!;
    expect(h.db.read(`players/${id}`)).toMatchObject({ fullName: "Rahim Uddin", village: "Gobindapur", playingRole: "batsman", battingStyle: "left_hand", bowlingStyle: "right_arm_fast", status: "active" });
    expect(h.db.read(`players/${id}/private/profile`)).toMatchObject({ phoneNumber: "01712345678", dateOfBirth: "2001-03-15" });
    expect(JSON.stringify(h.db.read(`players/${id}`))).not.toMatch(/01712345678|2001-03-15/);   // private data stays out of the public document
    const actions = h.db.all("auditLogs").map((l) => l.action);
    expect(actions).toContain("player.create");
    expect(actions).toContain("player.import");
  });
  it("reports invalid rows with the row number and every problem, and still imports the good ones", async () => {
    const out = await importPlayers(actor, [row(2, "Good One", "01/01/2000", "01712345678"), row(3, "X", "nonsense", "123", "Goalie")], { dryRun: false });
    expect(out.rows.map((r) => r.status)).toEqual(["created", "invalid"]);
    expect(out.rows[1]!.line).toBe(3);
    expect(out.rows[1]!.errors.length).toBeGreaterThanOrEqual(3);
    expect(players()).toHaveLength(1);
  });
  it("skips a person who is already in the player list (same name and date of birth) and never overwrites them", async () => {
    await createPlayer(actor, { ...playerInput });
    const out = await importPlayers(actor, [row(2, "Rahim Uddin", "10/05/2000", "01999999999", "Batter")], { dryRun: false });
    expect(out.rows[0]).toMatchObject({ status: "duplicate", matchedPlayer: { name: "Rahim Uddin" } });
    expect(players()).toHaveLength(1);
    expect(players()[0]!.playingRole).toBe("all_rounder");   // untouched
  });
  it("treats the same name and mobile number as the same person even if the date of birth was mistyped", async () => {
    await createPlayer(actor, { ...playerInput });
    const out = await importPlayers(actor, [row(2, "Rahim Uddin", "11/05/2000", "01712345678")], { dryRun: false });
    expect(out.rows[0]!.status).toBe("duplicate");
    expect(players()).toHaveLength(1);
  });
  it("imports a different person who shares a mobile number (family phone) but warns about it", async () => {
    await createPlayer(actor, { ...playerInput });
    const out = await importPlayers(actor, [row(2, "Younger Brother", "01/01/2005", "01712345678")], { dryRun: false });
    expect(out.rows[0]).toMatchObject({ status: "created", matchedPlayer: { name: "Rahim Uddin" } });
    expect(out.rows[0]!.warnings.join(" ")).toMatch(/Shares a mobile number with Rahim Uddin/);
    expect(players()).toHaveLength(2);
  });
  it("catches the same person twice in one file", async () => {
    const out = await importPlayers(actor, [row(2, "Karim Mia", "02/11/1998", "01812345679"), row(7, "karim mia", "02/11/1998", "01899999999"), row(9, "Karim Mia", "03/03/1999", "01812345679")], { dryRun: false });
    expect(out.rows.map((r) => r.status)).toEqual(["created", "duplicate", "duplicate"]);
    expect(out.rows[1]!.errors.join(" ")).toMatch(/also on row 2/);
    expect(players()).toHaveLength(1);
  });
  it("importing the same file twice creates nobody the second time", async () => {
    const rows = csv(["Rahim Uddin,15/03/2001,01712345678,Gobindapur,Batter,,", "Karim Mia,02/11/1998,01812345679,Gobindapur,Bowler,,"]);
    expect((await importPlayers(actor, rows, { dryRun: false })).counts.created).toBe(2);
    const again = await importPlayers(actor, rows, { dryRun: false });
    expect(again.counts).toMatchObject({ created: 0, duplicate: 2 });
    expect(players()).toHaveLength(2);
  });
  it("a row that cannot be saved does not stop the others", async () => {
    const real = h.db.runTransaction.bind(h.db);
    let n = 0;
    const spy = vi.spyOn(h.db, "runTransaction").mockImplementation(((fn: never) => { n++; return n === 2 ? Promise.reject(new Error("boom")) : real(fn); }) as never);
    const out = await importPlayers(actor, [row(2, "First Ok", "01/01/2000", "01712345678"), row(3, "Will Fail", "01/01/2000", "01812345679"), row(4, "Third Ok", "01/01/2001", "01912345678")], { dryRun: false });
    spy.mockRestore();
    expect(out.rows.map((r) => r.status)).toEqual(["created", "failed", "created"]);
    expect(out.rows[1]!.errors[0]).toMatch(/Could not be saved/);
    expect(players()).toHaveLength(2);
  });
  it("refuses an empty request and an oversized batch", async () => {
    await expect(importPlayers(actor, [], { dryRun: true })).rejects.toMatchObject({ status: 400 });
    const many = Array.from({ length: IMPORT_BATCH_SIZE + 1 }, (_, i) => row(i + 2, `Player ${i}`, "01/01/2000", `0171234${String(1000 + i)}`));
    await expect(importPlayers(actor, many, { dryRun: true })).rejects.toMatchObject({ status: 400 });
  });
  it("handles a full batch with a mix of everything", async () => {
    const rows = Array.from({ length: IMPORT_BATCH_SIZE }, (_, i) => row(i + 2, `Player Number${String.fromCharCode(65 + i)}`, "01/01/2000", `01712${String(300000 + i)}`, i % 5 === 0 ? "nonsense" : "Bowler"));
    const out = await importPlayers(actor, rows, { dryRun: false });
    expect(out.counts.invalid).toBe(5);
    expect(out.counts.created).toBe(20);
    expect(players()).toHaveLength(20);
  });
});

const HOST = "gpl.test";
const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/admin/players/import`, { method: "POST", headers: { "content-type": "application/json", host: HOST, origin: `https://${HOST}`, ...headers }, body: JSON.stringify(body) });
const as = (role: Role | null) => h.session.mockResolvedValue(role ? { uid: "u1", email: "a@b.co", displayName: "A", role } : null);
const body = { dryRun: true, rows: [{ line: 2, values: { fullName: "Rahim Uddin", dateOfBirth: "15/03/2001", phoneNumber: "01712345678", village: "Gobindapur", playingRole: "Bowler" } }] };

describe("POST /api/admin/players/import", () => {
  it("rejects anonymous callers", async () => { as(null); expect((await route.POST(req(body))).status).toBe(401); });
  it.each(ROLES)("role %s", async (role) => {
    as(role);
    const res = await route.POST(req(body));
    expect(res.status).toBe(role === "superAdmin" || role === "admin" ? 200 : 403);
  });
  it("blocks cross-origin requests", async () => { as("admin"); expect((await route.POST(req(body, { origin: "https://evil.example" }))).status).toBe(403); });
  it("validates the request strictly: unknown fields, too many rows, oversized values, wrong types", async () => {
    as("admin");
    expect((await route.POST(req({ ...body, extra: 1 }))).status).toBe(400);
    expect((await route.POST(req({ dryRun: true, rows: [] }))).status).toBe(400);
    expect((await route.POST(req({ dryRun: true, rows: Array.from({ length: 26 }, (_, i) => ({ line: i + 2, values: { fullName: "x" } })) }))).status).toBe(400);
    expect((await route.POST(req({ dryRun: true, rows: [{ line: 2, values: { fullName: "x".repeat(2001) } }] }))).status).toBe(400);
    expect((await route.POST(req({ dryRun: true, rows: [{ line: 2, values: { role: "superAdmin" } }] }))).status).toBe(400);
    expect((await route.POST(req({ rows: body.rows }))).status).toBe(400);
  });
  it("a dry run through the route writes nothing, and a real run creates the player", async () => {
    as("admin");
    const dry = await (await route.POST(req(body))).json();
    expect(dry.counts).toMatchObject({ ready: 1, created: 0 });
    expect(players()).toHaveLength(0);
    const real = await (await route.POST(req({ ...body, dryRun: false }))).json();
    expect(real.counts.created).toBe(1);
    expect(players()).toHaveLength(1);
  });
});
