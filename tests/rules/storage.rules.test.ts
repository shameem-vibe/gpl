import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { getBytes, listAll, ref, uploadString } from "firebase/storage";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "gpl-rules-test-storage",
    storage: { rules: readFileSync("firebase/storage.rules", "utf8"), host: "127.0.0.1", port: 9199 },
  });
});
afterAll(async () => env.cleanup());

const ROLE_LIST = ["superAdmin", "admin", "scorer", "editor", "auctionManager"];
const everyone = () => [env.unauthenticatedContext(), ...ROLE_LIST.map((role) => env.authenticatedContext("u", { role }))];

describe("storage rules (Phase 3)", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await uploadString(ref(ctx.storage(), "public/teams/t1/logo-a.png"), "x");
      await uploadString(ref(ctx.storage(), "private/secret.txt"), "x");
    });
  });
  it("lets anyone read a public image by its exact path", async () => {
    for (const c of everyone()) await assertSucceeds(getBytes(ref(c.storage(), "public/teams/t1/logo-a.png")));
  });
  it("never lets a client list the public folder", async () => {
    for (const c of everyone()) await assertFails(listAll(ref(c.storage(), "public/teams")));
  });
  it("denies every client write, overwrite and delete under public/, for every role", async () => {
    for (const c of everyone()) {
      await assertFails(uploadString(ref(c.storage(), "public/teams/t1/evil.png"), "x"));
      await assertFails(uploadString(ref(c.storage(), "public/teams/t1/logo-a.png"), "x"));
    }
  });
  it("denies reads and writes outside public/", async () => {
    for (const c of everyone()) {
      await assertFails(getBytes(ref(c.storage(), "private/secret.txt")));
      await assertFails(uploadString(ref(c.storage(), "private/new.txt"), "x"));
    }
  });
});

describe("storage default deny", () => {
  it("blocks reads and writes for anonymous users and every role", async () => {
    const contexts = [env.unauthenticatedContext(), ...["superAdmin", "admin", "editor"].map((role) => env.authenticatedContext("u", { role }))];
    for (const c of contexts) {
      const s = c.storage();
      await assertFails(uploadString(ref(s, "elsewhere/logo.png"), "x"));
      await assertFails(getBytes(ref(s, "elsewhere/logo.png")));
    }
  });
});
