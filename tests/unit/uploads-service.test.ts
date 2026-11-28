import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "test-bucket", adminBucket: () => { throw new Error("not used"); } };
});

import { actor, seasonInput, teamInput } from "../helpers/league-env";
import { attachImage, removeImage, type ImageStore } from "@/lib/services/uploads";
import { changeSeasonStatus, createSeason } from "@/lib/services/seasons";
import { createTeam } from "@/lib/services/teams";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0]);
let store: ImageStore & { put: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };

beforeEach(() => {
  h.db.reset();
  store = { put: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
});

describe("image uploads", () => {
  it("stores a validated image under a server-chosen public path and records the URL", async () => {
    const { id } = await createTeam(actor, teamInput);
    const { url } = await attachImage(actor, { kind: "team-logo", entityId: id, bytes: png, store });
    const path = store.put.mock.calls[0]![0] as string;
    expect(path).toMatch(new RegExp(`^public/teams/${id}/logo-[0-9a-f-]{36}\\.png$`));
    expect(store.put.mock.calls[0]![2]).toBe("image/png");
    expect(h.db.read(`teams/${id}`)).toMatchObject({ logoUrl: url, logoPath: path });
    expect(h.db.all("auditLogs").some((a) => a.action === "image.upload")).toBe(true);
  });
  it("rejects non-images, oversize and empty files before touching storage", async () => {
    const { id } = await createTeam(actor, teamInput);
    await expect(attachImage(actor, { kind: "team-logo", entityId: id, bytes: Buffer.from("<svg onload=alert(1)>".padEnd(30)), store })).rejects.toMatchObject({ status: 400 });
    await expect(attachImage(actor, { kind: "team-logo", entityId: id, bytes: Buffer.alloc(0), store })).rejects.toMatchObject({ status: 400 });
    await expect(attachImage(actor, { kind: "team-logo", entityId: id, bytes: Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]), store })).rejects.toMatchObject({ status: 400 });
    expect(store.put).not.toHaveBeenCalled();
  });
  it("404s for a missing entity without uploading", async () => {
    await expect(attachImage(actor, { kind: "player-photo", entityId: "ghost", bytes: png, store })).rejects.toMatchObject({ status: 404 });
    expect(store.put).not.toHaveBeenCalled();
  });
  it("deletes the previous object when an image is replaced", async () => {
    const { id } = await createTeam(actor, teamInput);
    await attachImage(actor, { kind: "team-logo", entityId: id, bytes: png, store });
    const first = store.put.mock.calls[0]![0];
    await attachImage(actor, { kind: "team-logo", entityId: id, bytes: png, store });
    expect(store.remove).toHaveBeenCalledWith(first);
  });
  it("cleans up the new object if the database update is refused (archived season)", async () => {
    const { id } = await createSeason(actor, seasonInput);
    await attachImage(actor, { kind: "season-logo", entityId: id, bytes: png, store });
    await changeSeasonStatus(actor, id, "activate");
    await changeSeasonStatus(actor, id, "complete");
    await changeSeasonStatus(actor, id, "archive");
    store.put.mockClear();
    await expect(attachImage(actor, { kind: "season-banner", entityId: id, bytes: png, store })).rejects.toMatchObject({ status: 409 });
    expect(store.remove).toHaveBeenCalledWith(store.put.mock.calls[0]![0]);
  });
  it("removes an image and its object", async () => {
    const { id } = await createTeam(actor, teamInput);
    await attachImage(actor, { kind: "team-logo", entityId: id, bytes: png, store });
    await removeImage(actor, { kind: "team-logo", entityId: id, store });
    expect(h.db.read(`teams/${id}`)).toMatchObject({ logoUrl: null, logoPath: null });
    await expect(removeImage(actor, { kind: "team-logo", entityId: id, store })).rejects.toMatchObject({ status: 400 });
  });
});
