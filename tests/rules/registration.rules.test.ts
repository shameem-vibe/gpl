import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "gpl-rules-test-registration",
    firestore: { rules: readFileSync("firebase/firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "registrations/r1"), { applicationReference: "GPL-2026-ABCD2345", seasonId: "s1", status: "submitted", fullName: "Rahim", phoneNumber: "01712345678", dateOfBirth: "2000-05-10", address: "Ward 3", photoUrl: "https://i.imgur.com/r1.jpg" });
    await setDoc(doc(db, "registrations/r1/history/h1"), { type: "submitted" });
    await setDoc(doc(db, "registrations/r1/notes/n1"), { text: "internal remark" });
    await setDoc(doc(db, "registrationRefs/GPL-2026-ABCD2345"), { registrationId: "r1" });
    await setDoc(doc(db, "registrationKeys/k1"), { registrationId: "r1" });
    await setDoc(doc(db, "rateLimits/x"), { count: 3 });
    await setDoc(doc(db, "settings/registrationApproval"), { lastRegistrationId: "r1" });
  });
});

const ROLES = ["superAdmin", "admin", "scorer", "editor", "auctionManager"] as const;
const anon = () => env.unauthenticatedContext().firestore();
const as = (role?: string) => env.authenticatedContext("u", role ? { role } : {}).firestore();
const everyone = () => [anon(), as(), ...ROLES.map((r) => as(r))];
const PRIVATE = ["registrations/r1", "registrations/r1/history/h1", "registrations/r1/notes/n1", "registrationRefs/GPL-2026-ABCD2345", "registrationKeys/k1", "rateLimits/x", "settings/registrationApproval"];

describe("registration data is server-only", () => {
  it("nobody can read applications, history, internal notes or lookup documents from a client, whatever the role", async () => {
    for (const db of everyone()) for (const path of PRIVATE) await assertFails(getDoc(doc(db, path)));
  });
  it("nobody can list or query applications (applicants cannot read other applicants' data)", async () => {
    for (const db of everyone()) {
      await assertFails(getDocs(collection(db, "registrations")));
      await assertFails(getDocs(query(collection(db, "registrations"), where("seasonId", "==", "s1"))));
      await assertFails(getDocs(query(collection(db, "registrations"), where("phoneNumber", "==", "01712345678"))));
      await assertFails(getDocs(collection(db, "registrations/r1/notes")));
      await assertFails(getDocs(collectionGroup(db, "notes")));
    }
  });
  it("nobody can create, change or delete applications: no self-approval, no status edits, no note edits", async () => {
    for (const db of everyone()) {
      await assertFails(setDoc(doc(db, "registrations/new"), { status: "approved", playerId: "p1" }));
      await assertFails(updateDoc(doc(db, "registrations/r1"), { status: "approved" }));
      await assertFails(updateDoc(doc(db, "registrations/r1"), { playerId: "p1", teamId: "t1" }));
      await assertFails(setDoc(doc(db, "registrations/r1/notes/n2"), { text: "I am great" }));
      await assertFails(updateDoc(doc(db, "registrations/r1/notes/n1"), { text: "edited" }));
      await assertFails(deleteDoc(doc(db, "registrations/r1/history/h1")));
      await assertFails(deleteDoc(doc(db, "registrations/r1")));
    }
  });
  it("nobody can forge lookup, duplicate-lock or rate-limit documents", async () => {
    for (const db of everyone()) {
      await assertFails(setDoc(doc(db, "registrationRefs/GPL-2026-ZZZZZZZZ"), { registrationId: "r1" }));
      await assertFails(deleteDoc(doc(db, "registrationKeys/k1")));
      await assertFails(setDoc(doc(db, "rateLimits/x"), { count: 0 }));
      await assertFails(setDoc(doc(db, "settings/registrationApproval"), { lastRegistrationId: "x" }));
    }
  });
  it("a public applicant cannot create a player, a season participation or a team assignment", async () => {
    for (const db of [anon(), as(), as("admin"), as("superAdmin")]) {
      await assertFails(setDoc(doc(db, "players/me"), { fullName: "Me", status: "active" }));
      await assertFails(setDoc(doc(db, "seasonPlayers/s1_me"), { teamId: "t1", registrationStatus: "approved" }));
      await assertFails(setDoc(doc(db, "players/me/private/profile"), { phoneNumber: "01712345678" }));
    }
  });
  it("player contact details stay unreadable, including through a collection-group query on `private`", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), "players/p1/private/profile"), { phoneNumber: "01712345678" }); });
    for (const db of everyone()) {
      await assertFails(getDoc(doc(db, "players/p1/private/profile")));
      await assertFails(getDocs(query(collectionGroup(db, "private"), where("phoneNumber", "==", "01712345678"))));
    }
  });
});
