import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "gpl-rules-test-auction", firestore: { rules: readFileSync("firebase/firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "auctions/live"), { publicVisible: true, status: "live", current: null });
    await setDoc(doc(db, "auctions/done"), { publicVisible: true, status: "completed" });
    await setDoc(doc(db, "auctions/draft"), { publicVisible: true, status: "draft" });
    await setDoc(doc(db, "auctions/hidden"), { publicVisible: false, status: "live" });
    await setDoc(doc(db, "auctions/cancelled"), { publicVisible: true, status: "cancelled" });
    await setDoc(doc(db, "auctions/live/bids/b1"), { teamId: "t1", amount: 5000, bidderUid: "u1" });
    await setDoc(doc(db, "auctions/live/events/e1"), { type: "bid" });
    await setDoc(doc(db, "auctionTeams/live_t1"), { auctionId: "live", remainingPurse: 90000 });
    await setDoc(doc(db, "auctionPlayers/live_p1"), { auctionId: "live", name: "P" });
    await setDoc(doc(db, "auctionNotes/live_p1"), { notes: "internal" });
    await setDoc(doc(db, "auditLogs/a1"), { action: "x" });
  });
});
const anon = () => env.unauthenticatedContext().firestore();
const as = (role?: string) => env.authenticatedContext("u", role ? { role } : {}).firestore();

describe("public auction document", () => {
  it("lets anyone follow a public live, scheduled or completed auction without signing in", async () => {
    await assertSucceeds(getDoc(doc(anon(), "auctions/live")));
    await assertSucceeds(getDoc(doc(anon(), "auctions/done")));
  });
  it("hides drafts, cancelled auctions and auctions the organisers did not make public", async () => {
    for (const id of ["draft", "hidden", "cancelled"]) await assertFails(getDoc(doc(anon(), `auctions/${id}`)));
    await assertFails(getDoc(doc(as("scorer"), "auctions/draft")));
    await assertFails(getDoc(doc(as("editor"), "auctions/hidden")));
  });
  it("lets the roles that run auctions see private ones", async () => {
    for (const r of ["superAdmin", "admin", "auctionManager"]) await assertSucceeds(getDoc(doc(as(r), "auctions/draft")));
  });
  it("supports the public listing query (public auctions only)", async () => {
    await assertSucceeds(getDocs(query(collection(anon(), "auctions"), where("publicVisible", "==", true), where("status", "==", "live"))));
    await assertFails(getDocs(collection(anon(), "auctions")));
  });
});

describe("private auction data", () => {
  it("denies bids, events, team purses, the pool and notes to everyone, including staff", async () => {
    const paths = ["auctions/live/bids/b1", "auctions/live/events/e1", "auctionTeams/live_t1", "auctionPlayers/live_p1", "auctionNotes/live_p1"];
    for (const p of paths) {
      await assertFails(getDoc(doc(anon(), p)));
      for (const r of ["scorer", "editor", "auctionManager", "admin", "superAdmin"]) await assertFails(getDoc(doc(as(r), p)));
    }
    await assertFails(getDocs(collection(anon(), "auctionTeams")));
    await assertFails(getDocs(query(collection(anon(), "auctionPlayers"), where("auctionId", "==", "live"))));
  });
});

describe("writes and privilege escalation", () => {
  it("denies every client write, including from super admin and the auction manager", async () => {
    for (const ctx of [anon(), as("superAdmin"), as("auctionManager"), as("admin")]) {
      await assertFails(setDoc(doc(ctx, "auctions/new"), { status: "live" }));
      await assertFails(updateDoc(doc(ctx, "auctions/live"), { current: { bid: 1 } }));
      await assertFails(setDoc(doc(ctx, "auctions/live/bids/forged"), { amount: 1 }));
      await assertFails(updateDoc(doc(ctx, "auctionTeams/live_t1"), { remainingPurse: 99999999 }));
      await assertFails(updateDoc(doc(ctx, "auctionPlayers/live_p1"), { status: "sold" }));
    }
  });
  it("keeps audit logs super-admin only", async () => {
    await assertFails(getDoc(doc(as("auctionManager"), "auditLogs/a1")));
    await assertSucceeds(getDoc(doc(as("superAdmin"), "auditLogs/a1")));
  });
});
