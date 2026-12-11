import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "gpl-rules-test-league",
    firestore: { rules: readFileSync("firebase/firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "seasons/s1"), { name: "S1", status: "archived" });
    await setDoc(doc(db, "teams/t1"), { name: "Red Hawks", status: "inactive" });
    await setDoc(doc(db, "players/active"), { fullName: "A", status: "active" });
    await setDoc(doc(db, "players/retired"), { fullName: "R", status: "retired" });
    await setDoc(doc(db, "players/inactive"), { fullName: "I", status: "inactive" });
    await setDoc(doc(db, "players/active/private/profile"), { phoneNumber: "01712345678", dateOfBirth: "2000-01-01" });
    await setDoc(doc(db, "tournaments/draft"), { status: "draft" });
    await setDoc(doc(db, "tournaments/live"), { status: "ongoing" });
    await setDoc(doc(db, "seasonTeams/s1_t1"), { seasonId: "s1", teamId: "t1", ownerName: "Karim" });
    await setDoc(doc(db, "seasonPlayers/s1_active"), { seasonId: "s1", playerId: "active", registrationStatus: "rejected" });
    await setDoc(doc(db, "seasonPlayers/s1_active/history/h1"), { type: "add" });
    await setDoc(doc(db, "settings/currentSeason"), { seasonId: "s1" });
  });
});

const ROLES = ["superAdmin", "admin", "scorer", "editor", "auctionManager"] as const;
const anon = () => env.unauthenticatedContext().firestore();
const as = (role?: string) => env.authenticatedContext("u", role ? { role } : {}).firestore();

describe("public league data", () => {
  it("serves seasons (all statuses, including archived), teams and season teams to everyone", async () => {
    await assertSucceeds(getDoc(doc(anon(), "seasons/s1")));
    await assertSucceeds(getDoc(doc(anon(), "teams/t1")));
    await assertSucceeds(getDoc(doc(anon(), "seasonTeams/s1_t1")));
  });
  it("shows active and retired players publicly, hides inactive ones from the public but not staff", async () => {
    await assertSucceeds(getDoc(doc(anon(), "players/active")));
    await assertSucceeds(getDoc(doc(anon(), "players/retired")));
    await assertFails(getDoc(doc(anon(), "players/inactive")));
    await assertSucceeds(getDoc(doc(as("admin"), "players/inactive")));
    await assertFails(getDoc(doc(as(), "players/inactive")));
  });
  it("a listing query must be constrained to public players", async () => {
    await assertFails(getDocs(collection(anon(), "players")));
    await assertSucceeds(getDocs(query(collection(anon(), "players"), where("status", "in", ["active", "retired"]))));
  });
  it("hides draft tournaments from the public", async () => {
    await assertSucceeds(getDoc(doc(anon(), "tournaments/live")));
    await assertFails(getDoc(doc(anon(), "tournaments/draft")));
    await assertSucceeds(getDoc(doc(as("editor"), "tournaments/draft")));
  });
});

describe("private and server-only league data", () => {
  it("denies player contact details and date of birth to everyone, including super admin", async () => {
    await assertFails(getDoc(doc(anon(), "players/active/private/profile")));
    for (const r of ROLES) await assertFails(getDoc(doc(as(r), "players/active/private/profile")));
  });
  it("denies season player records (registration status) and squad history to every client", async () => {
    await assertFails(getDoc(doc(anon(), "seasonPlayers/s1_active")));
    await assertFails(getDocs(collection(anon(), "seasonPlayers")));
    for (const r of ROLES) {
      await assertFails(getDoc(doc(as(r), "seasonPlayers/s1_active")));
      await assertFails(getDoc(doc(as(r), "seasonPlayers/s1_active/history/h1")));
    }
  });
  it("denies the current-season lock document", async () => {
    await assertFails(getDoc(doc(anon(), "settings/currentSeason")));
    await assertFails(getDoc(doc(as("superAdmin"), "settings/currentSeason")));
  });
});

describe("no client can write league data, whatever the role", () => {
  const targets = ["seasons/s1", "teams/t1", "players/active", "players/active/private/profile", "tournaments/live", "seasonTeams/s1_t1", "seasonPlayers/s1_active", "settings/currentSeason", "playerCategories/gold", "matchCards/m1", "settings/site"];
  it("denies create, update and delete", async () => {
    for (const r of [undefined, ...ROLES]) {
      for (const t of targets) {
        const db = as(r);
        await assertFails(setDoc(doc(db, t), { status: "active" }));
        await assertFails(updateDoc(doc(db, t), { status: "active" }));
        await assertFails(deleteDoc(doc(db, t)));
      }
    }
  });
  it("keeps price categories, match images and site settings server-only: nobody can read them from a client", async () => {
    for (const r of [undefined, ...ROLES]) for (const p of ["playerCategories/gold", "matchCards/m1", "settings/site"]) await assertFails(getDoc(doc(as(r), p)));
  });
  it("prevents promoting yourself into a squad or switching the current season from a client", async () => {
    await assertFails(setDoc(doc(as("admin"), "seasonPlayers/s1_me"), { teamId: "t1" }));
    await assertFails(updateDoc(doc(as("superAdmin"), "seasons/s1"), { isCurrent: true }));
  });
});
