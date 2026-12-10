import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "b", isAdminConfigured: () => true, isStorageConfigured: () => true };
});

import { actor, playerInput, seasonInput } from "../helpers/league-env";
import { createPlayerCategorySchema, updatePlayerCategorySchema } from "@/lib/validation/player-category";
import { updateSeasonPlayerSchema } from "@/lib/validation/league";
import { addPlayersSchema, createAuctionSchema, updatePoolPlayerSchema } from "@/lib/validation/auction";
import { changeSeasonStatus, createSeason } from "@/lib/services/seasons";
import { createPlayer, enrollPlayerInSeason, updateSeasonPlayer } from "@/lib/services/players";
import { createPlayerCategory, updatePlayerCategory } from "@/lib/services/player-categories";
import { addPoolPlayers, createAuction, updatePoolPlayer } from "@/lib/services/auctions";
import { listPlayerCategories } from "@/lib/repositories/player-categories";

const raw = (path: string) => h.db.read(path) as Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
const getAuctionPlayer = async (a: string, p: string) => raw(`auctionPlayers/${a}_${p}`);
const getSeasonPlayer = async (s: string, p: string) => raw(`seasonPlayers/${s}_${p}`);
const mkCat = (name: string, basePrice: number, extra: Record<string, unknown> = {}) => createPlayerCategory(actor, createPlayerCategorySchema.parse({ name, basePrice, ...extra }));

interface World { s: string; a: string; players: string[] }
async function boot(rulesOver: Record<string, unknown> = {}): Promise<World> {
  h.db.reset();
  const { id: s } = await createSeason(actor, seasonInput);
  await changeSeasonStatus(actor, s, "activate");
  const players: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const { id } = await createPlayer(actor, { ...playerInput, fullName: `Player ${i}`, phoneNumber: `01712${String(100000 + i)}`, playingRole: "batsman" });
    await enrollPlayerInSeason(actor, s, { playerId: id });
    players.push(id);
  }
  const rules = { initialPurse: 100_000, minBidIncrement: 1_000, quickIncrements: [1_000], minSquadSize: 2, maxSquadSize: 4, minBasePrice: 2_000, categoryBasePrices: { batsman: 3_000 }, categoryLimits: {}, allowedCategories: ["batsman", "bowler", "all_rounder", "wicketkeeper", "special"], allowUnsoldReentry: true, ...rulesOver };
  const { id: a } = await createAuction(actor, createAuctionSchema.parse({ name: "GPL Auction", seasonId: s, publicVisible: true, showPublicPurses: true, rules }));
  return { s, a, players };
}

beforeEach(() => h.db?.reset());

describe("player category management", () => {
  it("creates categories with a base price and audits it", async () => {
    h.db.reset();
    const { id } = await mkCat("Gold", 10_000, { color: "#d4a93c", order: 2 });
    expect(id).toBe("gold");
    expect(raw(`playerCategories/${id}`)).toMatchObject({ name: "Gold", basePrice: 10_000, color: "#D4A93C", order: 2, status: "active" });
    expect(h.db.all("auditLogs").some((e) => e.action === "category.create" && e.targetId === id)).toBe(true);
  });
  it("rejects a duplicate name (case-insensitive) on create and rename", async () => {
    h.db.reset();
    await mkCat("Gold", 10_000);
    await expect(mkCat("gold", 5_000)).rejects.toThrow(/already exists/);
    const { id } = await mkCat("Silver", 6_000);
    await expect(updatePlayerCategory(actor, id, { name: "GOLD" })).rejects.toThrow(/already exists/);
  });
  it("edits price and name, deactivates, and lists in order", async () => {
    h.db.reset();
    const b = (await mkCat("B", 4_000, { order: 2 })).id, a = (await mkCat("A", 8_000, { order: 1 })).id;
    await updatePlayerCategory(actor, a, { basePrice: 9_000 });
    await updatePlayerCategory(actor, b, updatePlayerCategorySchema.parse({ status: "inactive" }));
    expect((await listPlayerCategories()).map((c) => [c.name, c.basePrice, c.status])).toEqual([["A", 9_000, "active"], ["B", 4_000, "inactive"]]);
    expect((await listPlayerCategories({ status: "active" })).map((c) => c.name)).toEqual(["A"]);
    await expect(updatePlayerCategory(actor, a, { basePrice: 9_000 })).rejects.toThrow(/Nothing changed/);
    await expect(updatePlayerCategory(actor, "missing", { basePrice: 1 })).rejects.toThrow(/not found/i);
  });
  it("validates input", () => {
    expect(createPlayerCategorySchema.safeParse({ name: "A", basePrice: 0 }).success).toBe(false);
    expect(createPlayerCategorySchema.safeParse({ name: "A", basePrice: 10.5 }).success).toBe(false);
    expect(createPlayerCategorySchema.safeParse({ name: "A", basePrice: 100, color: "red" }).success).toBe(false);
    expect(createPlayerCategorySchema.safeParse({ name: "A", basePrice: 100, status: "inactive" }).success).toBe(false);
    expect(createPlayerCategorySchema.safeParse({ name: "গোল্ড", basePrice: 100 }).success).toBe(true);
    expect(updatePlayerCategorySchema.safeParse({}).success).toBe(false);
  });
});

describe("tagging a player with a category", () => {
  it("tags, clears and rejects unknown or inactive categories", async () => {
    const w = await boot();
    const gold = (await mkCat("Gold", 10_000)).id, old = (await mkCat("Old", 1_000)).id;
    await updatePlayerCategory(actor, old, { status: "inactive" });
    await updateSeasonPlayer(actor, w.s, { playerId: w.players[0]!, categoryId: gold });
    expect((await getSeasonPlayer(w.s, w.players[0]!))?.categoryId).toBe(gold);
    await expect(updateSeasonPlayer(actor, w.s, { playerId: w.players[0]!, categoryId: "nope" })).rejects.toThrow(/does not exist/);
    await expect(updateSeasonPlayer(actor, w.s, { playerId: w.players[0]!, categoryId: old })).rejects.toThrow(/inactive/);
    await updateSeasonPlayer(actor, w.s, { playerId: w.players[0]!, categoryId: null });
    expect((await getSeasonPlayer(w.s, w.players[0]!))?.categoryId).toBeNull();
    expect(updateSeasonPlayerSchema.safeParse({ categoryId: "../x" }).success).toBe(false);
  });
});

describe("category base price in the auction pool", () => {
  it("uses the player's tagged category price, then the role price, and copies both onto the pool player", async () => {
    const w = await boot();
    const gold = (await mkCat("Gold", 10_000)).id;
    await updateSeasonPlayer(actor, w.s, { playerId: w.players[0]!, categoryId: gold });
    await addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[0]!, w.players[1]!] }));
    const tagged = await getAuctionPlayer(w.a, w.players[0]!), untagged = await getAuctionPlayer(w.a, w.players[1]!);
    expect(tagged).toMatchObject({ basePrice: 10_000, priceCategoryId: gold, priceCategoryName: "Gold" });
    expect(untagged).toMatchObject({ basePrice: 3_000, priceCategoryId: null });
  });
  it("a category chosen in the dialog applies to everyone and tags them for the season", async () => {
    const w = await boot();
    const plat = (await mkCat("Platinum", 20_000)).id;
    const r = await addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[0]!, w.players[1]!], priceCategoryId: plat }));
    expect(r.added).toHaveLength(2);
    expect((await getAuctionPlayer(w.a, w.players[1]!))?.basePrice).toBe(20_000);
    expect((await getSeasonPlayer(w.s, w.players[1]!))?.categoryId).toBe(plat);
  });
  it("an explicit price beats the category; a price below the auction minimum is skipped; bad categories are refused", async () => {
    const w = await boot();
    const cheap = (await mkCat("Cheap", 500)).id, gold = (await mkCat("Gold", 10_000)).id, off = (await mkCat("Off", 7_000)).id;
    await updatePlayerCategory(actor, off, { status: "inactive" });
    const low = await addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[0]!], priceCategoryId: cheap }));
    expect(low.added).toEqual([]);
    expect(low.skipped[0]?.reason).toMatch(/below the minimum/);
    await addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[1]!], priceCategoryId: gold, basePrice: 12_000 }));
    expect((await getAuctionPlayer(w.a, w.players[1]!))?.basePrice).toBe(12_000);
    await expect(addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[2]!], priceCategoryId: "nope" }))).rejects.toThrow(/does not exist/);
    await expect(addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[2]!], priceCategoryId: off }))).rejects.toThrow(/inactive/);
  });
  it("editing a category's price never changes players already in a pool", async () => {
    const w = await boot();
    const gold = (await mkCat("Gold", 10_000)).id;
    await addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[0]!], priceCategoryId: gold }));
    await updatePlayerCategory(actor, gold, { basePrice: 15_000, name: "Gold+" });
    expect(await getAuctionPlayer(w.a, w.players[0]!)).toMatchObject({ basePrice: 10_000, priceCategoryName: "Gold" });
  });
  it("changing a pooled player's category resets the base price; clearing it keeps the price", async () => {
    const w = await boot();
    const gold = (await mkCat("Gold", 10_000)).id;
    await addPoolPlayers(actor, w.a, addPlayersSchema.parse({ playerIds: [w.players[0]!] }));
    await updatePoolPlayer(actor, w.a, w.players[0]!, updatePoolPlayerSchema.parse({ priceCategoryId: gold }));
    expect(await getAuctionPlayer(w.a, w.players[0]!)).toMatchObject({ basePrice: 10_000, priceCategoryName: "Gold" });
    expect((await getSeasonPlayer(w.s, w.players[0]!))?.categoryId).toBe(gold);
    await updatePoolPlayer(actor, w.a, w.players[0]!, updatePoolPlayerSchema.parse({ priceCategoryId: null }));
    expect(await getAuctionPlayer(w.a, w.players[0]!)).toMatchObject({ basePrice: 10_000, priceCategoryId: null, priceCategoryName: null });
  });
});
