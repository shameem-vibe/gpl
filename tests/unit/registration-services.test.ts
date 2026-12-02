import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "test-bucket", isAdminConfigured: () => true };
});
const notifyMock = vi.hoisted(() => vi.fn(async () => ({ delivered: false })));
vi.mock("@/lib/notifications", async (orig) => ({ ...(await orig<typeof import("@/lib/notifications")>()), notify: notifyMock }));

import { actor, playerInput, seasonInput, teamInput } from "../helpers/league-env";
import { createSeason, setRegistrationEnabled, changeSeasonStatus } from "@/lib/services/seasons";
import { createPlayer, enrollPlayerInSeason, updatePlayer } from "@/lib/services/players";
import { createTeam, registerTeamInSeason } from "@/lib/services/teams";
import { applySquadChange } from "@/lib/services/squads";
import { respondToRequest, submitApplication, trackApplication } from "@/lib/services/registration";
import { addInternalNote, approveApplication, changeApplicationStatus, previewMatches } from "@/lib/services/registration-admin";
import { getApplication, getApplicationByReference, getApplicationStats, listApplications, listHistory, listNotes } from "@/lib/repositories/registrations";
import { registrationFormSchema, type RegistrationFormData } from "@/lib/validation/registration";
import { todayInDhaka } from "@/domain/season-rules";

const TODAY = "2026-11-15"; // inside seasonInput's registration window (2026-11-01 .. 2026-11-30)
const form = (o: Record<string, unknown> = {}): RegistrationFormData =>
  registrationFormSchema.parse({
    seasonId: "gpl-season-1", fullName: "Rahim Uddin", dateOfBirth: "2000-05-10", phoneNumber: "01712345678", email: "", village: "Gobindapur",
    address: "Ward 3, Gobindapur", playingRole: "all_rounder", battingStyle: "right_hand", bowlingStyle: "right_arm_spin",
    previousExperience: "Played school cricket", previousTeam: "Gobindapur XI", preferredJerseyNumber: "7", additionalInformation: "Available all season",
    photoUrl: "https://i.imgur.com/rahim.jpg", consent: true, website: "", ...o,
  });
const all = (col: string) => h.db.all(col);
const actions = () => all("auditLogs").map((a) => a.action as string);

async function openSeason(name = "GPL Season 1", enable = true) {
  const { id } = await createSeason(actor, { ...seasonInput, name });
  if (enable) await setRegistrationEnabled(actor, id, true);
  return id;
}
async function submit(o: Record<string, unknown> = {}) {
  return submitApplication(form(o), TODAY);
}
async function submitted(o: Record<string, unknown> = {}) {
  const r = await submit(o);
  const app = (await getApplicationByReference(r.reference))!;
  return { ...r, app, id: app.id };
}

beforeEach(() => { h.db.reset(); notifyMock.mockClear(); });

describe("public submission", () => {
  it("stores a valid application with reference, history, the optional photo link and audit", async () => {
    await openSeason();
    const r = await submit();
    expect(r.reference).toMatch(/^GPL-2026-[A-HJ-NP-Z2-9]{8}$/);
    expect(r.seasonName).toBe("GPL Season 1");
    const doc = all("registrations")[0]!;
    expect(doc).toMatchObject({ status: "submitted", seasonId: "gpl-season-1", playerId: null, phoneNumber: "01712345678", nameLower: "rahim uddin", applicationReference: r.reference });
    expect(doc.id).toMatch(/^[a-f0-9]{32}$/); // unguessable id, not the reference
    expect(doc.photoUrl).toBe("https://i.imgur.com/rahim.jpg");
    expect(doc).not.toHaveProperty("photoPath"); // nothing is stored outside Firestore
    expect(all(`registrations/${doc.id}/history`)).toHaveLength(1);
    expect(h.db.read(`registrationRefs/${r.reference}`)).toMatchObject({ registrationId: doc.id });
    expect(actions()).toContain("registration.submit");
    expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ type: "application_submitted", applicationReference: r.reference }));
  });
  it("keeps personal data out of the audit log", async () => {
    await openSeason();
    await submit();
    expect(JSON.stringify(all("auditLogs"))).not.toMatch(/Rahim|01712345678|2000-05-10|Ward 3/);
  });
  it("cannot create an application by setting status or player (fields are server-controlled)", async () => {
    await openSeason();
    await submit();
    expect(all("registrations")[0]).toMatchObject({ status: "submitted", playerId: null, reviewedBy: null });
    expect(all("players")).toHaveLength(0);
    expect(all("seasonPlayers")).toHaveLength(0);
  });
  it("the photograph is optional: an application without a link is accepted and has no photo", async () => {
    await openSeason();
    await submit({ photoUrl: "" });
    expect(all("registrations")[0]).toMatchObject({ photoUrl: null, status: "submitted" });
    expect((await getApplication(all("registrations")[0]!.id))!.photoUrl).toBeNull();
  });
  it("unsafe photo links never reach the service (the schema refuses them)", () => {
    for (const bad of ["javascript:alert(1)", "http://example.com/a.jpg", "data:image/png;base64,AAAA", "https://127.0.0.1/a.jpg", "https://u:p@example.com/a.jpg"]) {
      expect(registrationFormSchema.safeParse({ ...form(), photoUrl: bad }).success, bad).toBe(false);
    }
  });
  it("is refused when registration is switched off, not started, closed or the season is locked", async () => {
    await openSeason("GPL Season 1", false);
    await expect(submit()).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/not open/i) });
    await setRegistrationEnabled(actor, "gpl-season-1", true);
    await expect(submitApplication(form(), "2026-10-31")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/not opened yet/i) });
    await expect(submitApplication(form(), "2026-12-01")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/closed/i) });
    await changeSeasonStatus(actor, "gpl-season-1", "activate");
    await changeSeasonStatus(actor, "gpl-season-1", "complete");
    await expect(submit()).rejects.toMatchObject({ status: 409 });
    expect(all("registrations")).toHaveLength(0);
  });
  it("cannot target a season by manipulating the request: unknown, closed or other seasons all fail the same server check", async () => {
    await openSeason("GPL Season 1");
    await openSeason("Other Season", false);
    await expect(submit({ seasonId: "does-not-exist" })).rejects.toMatchObject({ status: 409 });
    await expect(submit({ seasonId: "other-season" })).rejects.toMatchObject({ status: 409 });
    expect(all("registrations")).toHaveLength(0);
  });
  it("blocks a duplicate live application for the same person and season, but not for another season", async () => {
    await openSeason("GPL Season 1");
    await openSeason("Season Two");
    await submit();
    await expect(submit({ fullName: "Rahim U." })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/already exists/i) });
    expect(all("registrations")).toHaveLength(1);
    await submit({ seasonId: "season-two" });
    expect(all("registrations")).toHaveLength(2);
  });
  it("lets different people share a phone number (family) and blocks only the same phone AND birth date", async () => {
    await openSeason();
    await submit();
    await submit({ fullName: "Karim Uddin", dateOfBirth: "2004-01-02" }); // same phone, different person
    expect(all("registrations")).toHaveLength(2);
  });
  it("generates a unique reference per application", async () => {
    await openSeason();
    const refs = new Set<string>();
    for (let i = 0; i < 12; i++) refs.add((await submit({ dateOfBirth: `2000-01-${String(i + 1).padStart(2, "0")}` })).reference);
    expect(refs.size).toBe(12);
  });
});

describe("tracking by reference and phone", () => {
  it("returns only safe status information", async () => {
    await openSeason();
    const { reference, id } = await submitted();
    await addInternalNote(actor, id, "SECRET internal remark");
    await changeApplicationStatus(actor, id, { action: "review" });
    const s = await trackApplication({ reference, phoneNumber: "01712345678" });
    expect(s).toMatchObject({ applicationReference: reference, seasonName: "GPL Season 1", status: "under_review", statusLabel: "Under review", canRespond: false });
    const json = JSON.stringify(s);
    for (const secret of ["SECRET", "01712345678", "2000-05-10", "Ward 3", "Rahim", "photoUrl", "imgur", id, "playerId"]) expect(json).not.toContain(secret);
    expect(Object.keys(s).sort()).toEqual(["applicationReference", "canRespond", "message", "seasonName", "status", "statusLabel", "submittedAt", "updatedAt"]);
  });
  it("gives the same answer for a wrong phone, an unknown reference and a malformed lookup (no oracle)", async () => {
    await openSeason();
    const { reference } = await submitted();
    const wrongPhone = await trackApplication({ reference, phoneNumber: "01898765432" }).catch((e) => e);
    const unknown = await trackApplication({ reference: "GPL-2026-ZZZZZZZZ", phoneNumber: "01712345678" }).catch((e) => e);
    expect(wrongPhone.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(wrongPhone.message).toBe(unknown.message);
  });
  it("shows the rejection reason to the applicant but never an internal note", async () => {
    await openSeason();
    const { reference, id } = await submitted();
    await addInternalNote(actor, id, "Looks fake, check ID");
    await changeApplicationStatus(actor, id, { action: "reject", reason: "Outside the age limit" });
    const s = await trackApplication({ reference, phoneNumber: "01712345678" });
    expect(s.message).toBe("Outside the age limit");
    expect(JSON.stringify(s)).not.toContain("fake");
  });
});

describe("additional information requests", () => {
  it("keeps one application: the reply is added to its history and it returns to the queue", async () => {
    await openSeason();
    const { reference, id } = await submitted();
    await changeApplicationStatus(actor, id, { action: "request_info", message: "Please confirm your date of birth" });
    expect((await trackApplication({ reference, phoneNumber: "01712345678" })).canRespond).toBe(true);
    await respondToRequest({ reference, phoneNumber: "01712345678", message: "Born on 10 May 2000, certificate attached at the ground." });
    expect(all("registrations")).toHaveLength(1);
    const app = (await getApplication(id))!;
    expect(app).toMatchObject({ status: "submitted", responseCount: 1 });
    const events = await listHistory(id);
    expect(events.map((e) => e.type)).toEqual(["submitted", "status_change", "applicant_response"]);
    expect(events[2]!.detail).toMatch(/certificate/);
    expect((await listApplications()).items[0]!.hasUnreadResponse).toBe(true);
  });
  it("refuses a reply when nothing was requested, or with the wrong phone", async () => {
    await openSeason();
    const { reference, id } = await submitted();
    await expect(respondToRequest({ reference, phoneNumber: "01712345678", message: "Hello there" })).rejects.toMatchObject({ status: 409 });
    await changeApplicationStatus(actor, id, { action: "request_info", message: "Need a clearer photo" });
    await expect(respondToRequest({ reference, phoneNumber: "01898765432", message: "Hello there" })).rejects.toMatchObject({ status: 404 });
    expect((await getApplication(id))!.status).toBe("additional_info_requested");
  });
});

describe("admin status changes", () => {
  it("follows the lifecycle, records history and audit, and updates timestamps", async () => {
    await openSeason();
    const { id } = await submitted();
    await changeApplicationStatus(actor, id, { action: "review" });
    await changeApplicationStatus(actor, id, { action: "waitlist", message: "We will call you" });
    await changeApplicationStatus(actor, id, { action: "review" });
    const app = (await getApplication(id))!;
    expect(app).toMatchObject({ status: "under_review", reviewedBy: "admin1" });
    expect(app.reviewedAt).not.toBeNull();
    const ev = await listHistory(id);
    expect(ev.filter((e) => e.type === "status_change").map((e) => `${e.from}>${e.to}`)).toEqual(["submitted>under_review", "under_review>waitlisted", "waitlisted>under_review"]);
    expect(actions()).toEqual(expect.arrayContaining(["registration.review", "registration.waitlist"]));
  });
  it("rejects invalid transitions and missing required text", async () => {
    await openSeason();
    const { id } = await submitted();
    await expect(changeApplicationStatus(actor, id, { action: "reject" })).rejects.toMatchObject({ status: 400 });
    await expect(changeApplicationStatus(actor, id, { action: "request_info", message: "x" })).rejects.toMatchObject({ status: 400 });
    await expect(changeApplicationStatus(actor, id, { action: "reopen" })).rejects.toMatchObject({ status: 409 });
    await changeApplicationStatus(actor, id, { action: "review" });
    await expect(changeApplicationStatus(actor, id, { action: "review" })).rejects.toMatchObject({ status: 409 });
    await expect(changeApplicationStatus(actor, "ffffffffffffffffffffffffffffffff", { action: "review" })).rejects.toMatchObject({ status: 404 });
  });
  it("rejecting releases the duplicate lock so the person can re-apply; re-opening re-claims it", async () => {
    await openSeason();
    const first = await submitted();
    await changeApplicationStatus(actor, first.id, { action: "reject", reason: "Incomplete photo" });
    expect(await getApplication(first.id)).toMatchObject({ status: "rejected", rejectionReason: "Incomplete photo" });
    const second = await submitted(); // allowed again
    await expect(changeApplicationStatus(actor, first.id, { action: "reopen" })).rejects.toMatchObject({ status: 409 }); // would create two live applications
    await changeApplicationStatus(actor, second.id, { action: "reject", reason: "Duplicate" });
    await changeApplicationStatus(actor, first.id, { action: "reopen" });
    expect(await getApplication(first.id)).toMatchObject({ status: "under_review", rejectionReason: null });
  });
  it("internal notes are append-only, attributed, and never copied to the audit log", async () => {
    await openSeason();
    const { id } = await submitted();
    await addInternalNote(actor, id, "Spoke to his father, fine");
    await addInternalNote(actor, id, "Second note");
    const notes = await listNotes(id);
    expect(notes.map((n) => n.text)).toEqual(["Spoke to his father, fine", "Second note"]);
    expect(notes[0]).toMatchObject({ byUid: "admin1" });
    expect(JSON.stringify(all("auditLogs"))).not.toContain("his father");
    await expect(addInternalNote(actor, "ffffffffffffffffffffffffffffffff", "x note")).rejects.toMatchObject({ status: 404 });
  });
  it("sends notifications through the provider interface without failing the change", async () => {
    await openSeason();
    const { id } = await submitted();
    notifyMock.mockRejectedValueOnce(new Error("provider down"));
    await changeApplicationStatus(actor, id, { action: "review" }).catch(() => undefined);
    expect((await getApplication(id))!.status).toBe("under_review");
  });
});

describe("approval", () => {
  it("creates a permanent player on the Phase 3 schema, season participation, links the application and audits it", async () => {
    await openSeason();
    const { id, reference } = await submitted();
    const r = await approveApplication(actor, id, {});
    expect(r).toMatchObject({ created: true, alreadyApproved: false });
    const player = h.db.read(`players/${r.playerId}`)!;
    expect(player).toMatchObject({ fullName: "Rahim Uddin", nameLower: "rahim uddin", village: "Gobindapur", playingRole: "all_rounder", battingStyle: "right_hand", bowlingStyle: "right_arm_spin", jerseyNumber: 7, status: "active" });
    expect(player.previousExperience).toBe("Played school cricket\nPrevious team or tournament: Gobindapur XI");
    expect(JSON.stringify(player)).not.toMatch(/01712345678|2000-05-10|Ward 3|Available all season/); // public doc stays public-safe
    expect(h.db.read(`players/${r.playerId}/private/profile`)).toMatchObject({ phoneNumber: "01712345678", dateOfBirth: "2000-05-10", address: "Ward 3, Gobindapur" });
    expect(h.db.read(`seasonPlayers/gpl-season-1_${r.playerId}`)).toMatchObject({ teamId: null, registrationStatus: "approved", participationStatus: "active", auctionStatus: "not_listed", jerseyNumber: 7 });
    expect(await getApplication(id)).toMatchObject({ status: "approved", playerId: r.playerId });
    expect(actions()).toEqual(expect.arrayContaining(["registration.approve", "registration.player_created"]));
    expect(JSON.stringify(all("auditLogs"))).not.toMatch(/01712345678|2000-05-10|Ward 3/);
    expect((await listHistory(id)).map((e) => e.type)).toEqual(expect.arrayContaining(["status_change", "player_created"]));
    expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ type: "application_approved", applicationReference: reference }));
  });
  it("never assigns a team", async () => {
    await openSeason();
    const { id } = await submitted();
    const { playerId } = await approveApplication(actor, id, {});
    expect(h.db.read(`seasonPlayers/gpl-season-1_${playerId}`)!.teamId).toBeNull();
    expect(all("seasonTeams")).toHaveLength(0);
  });
  it("a new player gets the applicant's photo link, and no file is copied or stored anywhere", async () => {
    await openSeason();
    const { id } = await submitted();
    const { playerId } = await approveApplication(actor, id, {});
    expect(h.db.read(`players/${playerId}`)).toMatchObject({ profileImageUrl: "https://i.imgur.com/rahim.jpg" });
    expect(h.db.read(`players/${playerId}`)).not.toHaveProperty("profileImagePath");
  });
  it("an application without a photo creates a player without one", async () => {
    await openSeason();
    const { id } = await submitted({ photoUrl: "" });
    const { playerId } = await approveApplication(actor, id, {});
    expect(h.db.read(`players/${playerId}`)).toMatchObject({ profileImageUrl: null });
  });
  it("linking never replaces an existing player's photo", async () => {
    await openSeason();
    const { id: existing } = await createPlayer(actor, { ...playerInput, profileImageUrl: "https://example.com/old.jpg" });
    const { id } = await submitted();
    await approveApplication(actor, id, { linkPlayerId: existing });
    expect(h.db.read(`players/${existing}`)).toMatchObject({ profileImageUrl: "https://example.com/old.jpg" });
  });
  it("is idempotent: repeating the approval creates nothing new", async () => {
    await openSeason();
    const { id } = await submitted();
    const first = await approveApplication(actor, id, {});
    const counts = [all("players").length, all("seasonPlayers").length, all("auditLogs").length];
    const again = await approveApplication(actor, id, {});
    expect(again).toMatchObject({ playerId: first.playerId, alreadyApproved: true, created: false });
    expect([all("players").length, all("seasonPlayers").length, all("auditLogs").length]).toEqual(counts);
  });
  it("two simultaneous approvals produce exactly one player and one participation", async () => {
    await openSeason();
    const { id } = await submitted();
    const results = await Promise.allSettled([approveApplication(actor, id, {}), approveApplication(actor, id, {})]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
    expect(all("players")).toHaveLength(1);
    expect(all("seasonPlayers")).toHaveLength(1);
  });
  it("refuses to create a duplicate: a strong match must be linked instead", async () => {
    await openSeason();
    const { id: existing } = await createPlayer(actor, { ...playerInput, phoneNumber: "01898765432" }); // same name + dob, new phone
    const { id } = await submitted();
    const preview = await previewMatches((await getApplication(id))!);
    expect(preview.strong.map((m) => m.playerId)).toEqual([existing]);
    await expect(approveApplication(actor, id, {})).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/already exists/i) });
    expect(all("players")).toHaveLength(1);
    expect(all("seasonPlayers")).toHaveLength(0);
    expect((await getApplication(id))!.status).toBe("submitted");
  });
  it("links an existing player after identity verification, without overwriting their profile", async () => {
    await openSeason();
    const { id: existing } = await createPlayer(actor, { ...playerInput, village: "Old Village", biography: "Veteran opener" });
    await updatePlayer(actor, existing, { jerseyNumber: 3 });
    const before = h.db.read(`players/${existing}`)!;
    const privBefore = h.db.read(`players/${existing}/private/profile`)!;
    const { id } = await submitted();
    const r = await approveApplication(actor, id, { linkPlayerId: existing });
    expect(r).toMatchObject({ playerId: existing, created: false });
    expect(h.db.read(`players/${existing}`)).toEqual(before);
    expect(h.db.read(`players/${existing}/private/profile`)).toEqual(privBefore);
    expect(all("players")).toHaveLength(1);
    expect(h.db.read(`seasonPlayers/gpl-season-1_${existing}`)).toMatchObject({ registrationStatus: "approved", participationStatus: "active" });
    expect(await getApplication(id)).toMatchObject({ status: "approved", playerId: existing });
    expect(actions()).toContain("registration.player_linked");
  });
  it("refuses to link to someone whose identity does not match (wrong person, relative, other date of birth)", async () => {
    await openSeason();
    const { id: other } = await createPlayer(actor, { ...playerInput, fullName: "Salma Begum", dateOfBirth: "1975-01-01" }); // same phone, different person
    const { id: namesake } = await createPlayer(actor, { ...playerInput, dateOfBirth: "1999-12-12", phoneNumber: "01999999999" }); // same name, other dob
    const { id } = await submitted();
    await expect(approveApplication(actor, id, { linkPlayerId: other })).rejects.toMatchObject({ status: 409 });
    await expect(approveApplication(actor, id, { linkPlayerId: namesake })).rejects.toMatchObject({ status: 409 });
    await expect(approveApplication(actor, id, { linkPlayerId: "no-such-player" })).rejects.toMatchObject({ status: 404 });
    expect(all("seasonPlayers")).toHaveLength(0);
    expect((await getApplication(id))!.status).toBe("submitted");
  });
  it("a different person on the same phone number can still be created as a new player", async () => {
    await openSeason();
    await createPlayer(actor, { ...playerInput, fullName: "Salma Begum", dateOfBirth: "1975-01-01" });
    const { id } = await submitted();
    const r = await approveApplication(actor, id, {});
    expect(r.created).toBe(true);
    expect(all("players")).toHaveLength(2);
  });
  it("never duplicates season participation and preserves previous seasons and teams", async () => {
    const s1 = await openSeason("GPL Season 1");
    const s2 = await openSeason("Season Two");
    await changeSeasonStatus(actor, s1, "activate");
    const { id: team } = await createTeam(actor, teamInput);
    await registerTeamInSeason(actor, s1, { teamId: team });
    const { id: existing } = await createPlayer(actor, playerInput);
    await enrollPlayerInSeason(actor, s1, { playerId: existing });
    await applySquadChange(actor, s1, { action: "add", teamId: team, playerId: existing });
    const season1 = h.db.read(`seasonPlayers/${s1}_${existing}`)!;
    const { id } = await submitted({ seasonId: s2 });
    await approveApplication(actor, id, { linkPlayerId: existing });
    expect(h.db.read(`seasonPlayers/${s1}_${existing}`)).toEqual(season1); // history untouched
    expect(h.db.read(`seasonPlayers/${s2}_${existing}`)).toMatchObject({ teamId: null, registrationStatus: "approved" });
    expect(all("seasonPlayers")).toHaveLength(2);
  });
  it("when the player is already enrolled in the season, approval links without creating a second record", async () => {
    const s = await openSeason();
    const { id: existing } = await createPlayer(actor, playerInput);
    await enrollPlayerInSeason(actor, s, { playerId: existing });
    const { id } = await submitted();
    await approveApplication(actor, id, { linkPlayerId: existing });
    expect(all("seasonPlayers")).toHaveLength(1);
  });
  it("is refused for a completed season and for ineligible statuses", async () => {
    const s = await openSeason();
    const a = await submitted();
    await changeApplicationStatus(actor, a.id, { action: "reject", reason: "Not eligible" });
    await expect(approveApplication(actor, a.id, {})).rejects.toMatchObject({ status: 409 });
    await changeApplicationStatus(actor, a.id, { action: "reopen" });
    await changeSeasonStatus(actor, s, "activate");
    await changeSeasonStatus(actor, s, "complete");
    await expect(approveApplication(actor, a.id, {})).rejects.toMatchObject({ status: 409 });
    expect(all("players")).toHaveLength(0);
  });
  it("a failed transaction leaves nothing half-written and the application stays approvable", async () => {
    await openSeason();
    const { id } = await submitted();
    const run = h.db.runTransaction.bind(h.db);
    h.db.runTransaction = (async () => { throw new Error("commit failed"); }) as typeof h.db.runTransaction;
    await expect(approveApplication(actor, id, {})).rejects.toThrow("commit failed");
    h.db.runTransaction = run;
    expect(all("players")).toHaveLength(0);
    expect(all("seasonPlayers")).toHaveLength(0);
    expect((await getApplication(id))!.status).toBe("submitted");
    expect((await approveApplication(actor, id, {})).created).toBe(true); // retry succeeds
  });
});

describe("listing, search and statistics", () => {
  async function seed() {
    const s = await openSeason();
    const s2 = await openSeason("Season Two");
    const a = await submitted({ fullName: "Abdul Karim", dateOfBirth: "1999-01-01", phoneNumber: "01711111111" });
    const b = await submitted({ fullName: "Abir Hossain", dateOfBirth: "1999-02-02", phoneNumber: "01722222222" });
    const c = await submitted({ fullName: "Zahid Ali", dateOfBirth: "1999-03-03", phoneNumber: "01733333333", seasonId: s2 });
    await changeApplicationStatus(actor, b.id, { action: "review" });
    await approveApplication(actor, c.id, {});
    return { s, s2, a, b, c };
  }
  it("reports real counts per status, for all seasons and per season", async () => {
    const { s, s2 } = await seed();
    expect(await getApplicationStats()).toEqual({ total: 3, submitted: 1, under_review: 1, approved: 1, rejected: 0, waitlisted: 0, additional_info_requested: 0 });
    expect(await getApplicationStats(s)).toMatchObject({ total: 2, submitted: 1, under_review: 1, approved: 0 });
    expect(await getApplicationStats(s2)).toMatchObject({ total: 1, approved: 1 });
  });
  it("filters by season and status, and sorts", async () => {
    const { s } = await seed();
    expect((await listApplications({ seasonId: s })).items).toHaveLength(2);
    expect((await listApplications({ status: "approved" })).items.map((i) => i.fullName)).toEqual(["Zahid Ali"]);
    expect((await listApplications({ sort: "name" })).items.map((i) => i.fullName)).toEqual(["Abdul Karim", "Abir Hossain", "Zahid Ali"]);
  });
  it("searches by name prefix, by reference and by phone", async () => {
    const { a } = await seed();
    expect((await listApplications({ q: "ab" })).items.map((i) => i.fullName)).toEqual(["Abdul Karim", "Abir Hossain"]);
    expect((await listApplications({ q: "ab", status: "under_review" })).items.map((i) => i.fullName)).toEqual(["Abir Hossain"]);
    const byRef = await listApplications({ q: a.reference.toLowerCase() });
    expect(byRef).toMatchObject({ mode: "reference" });
    expect(byRef.items.map((i) => i.id)).toEqual([a.id]);
    const byPhone = await listApplications({ q: "+8801722222222" });
    expect(byPhone).toMatchObject({ mode: "phone" });
    expect(byPhone.items.map((i) => i.fullName)).toEqual(["Abir Hossain"]);
    expect((await listApplications({ q: "nobody" })).items).toHaveLength(0);
  });
  it("filters by submission date and paginates without repeats", async () => {
    await seed();
    const today = todayInDhaka(); // the filter works in Bangladesh days, so the test must too (UTC would fail for 6 hours a day)
    expect((await listApplications({ from: today, to: today })).items).toHaveLength(3);
    expect((await listApplications({ from: "2000-01-01", to: "2000-01-02" })).items).toHaveLength(0);
    const p1 = await listApplications({ limit: 2, sort: "name" });
    const p2 = await listApplications({ limit: 2, sort: "name", after: p1.nextCursor! });
    expect([...p1.items, ...p2.items].map((i) => i.fullName)).toEqual(["Abdul Karim", "Abir Hossain", "Zahid Ali"]);
    expect(p2.nextCursor).toBeNull();
  });
  it("list rows never contain phone, date of birth, email or address", async () => {
    await seed();
    const json = JSON.stringify((await listApplications()).items);
    for (const x of ["01711111111", "1999-01-01", "Ward 3", "phoneNumber", "dateOfBirth", "address", "email"]) expect(json).not.toContain(x);
  });
});

describe("season registration switch", () => {
  it("new seasons start closed, the toggle is audited, and locked seasons cannot be switched", async () => {
    const id = await openSeason("GPL Season 1", false);
    expect(h.db.read(`seasons/${id}`)).toMatchObject({ registrationEnabled: false });
    await setRegistrationEnabled(actor, id, true);
    await expect(setRegistrationEnabled(actor, id, true)).rejects.toMatchObject({ status: 400 });
    expect(actions()).toContain("season.registration_toggle");
    await changeSeasonStatus(actor, id, "activate");
    await changeSeasonStatus(actor, id, "complete");
    await expect(setRegistrationEnabled(actor, id, false)).rejects.toMatchObject({ status: 409 });
  });
  it("a season created before Phase 4 (no flag) counts as closed", async () => {
    const id = await openSeason("GPL Season 1", false);
    const doc = h.db.read(`seasons/${id}`)!;
    delete (doc as Record<string, unknown>).registrationEnabled;
    h.db.seed(`seasons/${id}`, doc);
    await expect(submit()).rejects.toMatchObject({ status: 409 });
  });
});

describe("missing Firestore index (collection-group phone lookup not deployed)", () => {
  /** Makes the collection-group query fail exactly as Firestore does when the index has not been deployed. */
  function breakCollectionGroupIndex() {
    const original = h.db.collectionGroup.bind(h.db);
    const failing = { where: () => failing, limit: () => failing, get: async () => { throw Object.assign(new Error("9 FAILED_PRECONDITION: The query requires a COLLECTION_GROUP_ASC index for collection private and field phoneNumber."), { code: 9 }); } };
    h.db.collectionGroup = (() => failing) as unknown as typeof h.db.collectionGroup;
    return () => { h.db.collectionGroup = original; };
  }

  it("the preview fails with a clear, actionable 503 (so the admin page can show it) instead of a raw database error", async () => {
    await openSeason();
    const { id } = await submitted();
    const restore = breakCollectionGroupIndex();
    const err = await previewMatches((await getApplication(id))!).catch((e) => e);
    restore();
    expect(err).toMatchObject({ status: 503 });
    expect(err.message).toMatch(/firebase-tools deploy --only firestore:indexes/);
    expect(err.message).not.toMatch(/COLLECTION_GROUP_ASC/); // no raw internals shown to the administrator
  });
  it("approval is refused, never approving without the duplicate check, and nothing is written", async () => {
    await openSeason();
    const { id } = await submitted();
    const restore = breakCollectionGroupIndex();
    await expect(approveApplication(actor, id, {})).rejects.toMatchObject({ status: 503 });
    restore();
    expect(all("players")).toHaveLength(0);
    expect(all("seasonPlayers")).toHaveLength(0);
    expect((await getApplication(id))!.status).toBe("submitted");
    expect((await approveApplication(actor, id, {})).created).toBe(true); // works as soon as the index exists
  });
  it("everything that does not need the lookup keeps working: review, reject, notes, and approving by linking", async () => {
    await openSeason();
    const { id: existing } = await createPlayer(actor, playerInput);
    const a = await submitted();
    const restore = breakCollectionGroupIndex();
    await changeApplicationStatus(actor, a.id, { action: "review" });
    await addInternalNote(actor, a.id, "Checked with the club");
    const linked = await approveApplication(actor, a.id, { linkPlayerId: existing }); // verified directly against that player
    restore();
    expect(linked).toMatchObject({ playerId: existing, created: false });
    expect((await getApplication(a.id))!.status).toBe("approved");
  });
  it("an unrelated database error is NOT disguised as a missing index", async () => {
    await openSeason();
    const { id } = await submitted();
    const original = h.db.collectionGroup.bind(h.db);
    const broken = { where: () => broken, limit: () => broken, get: async () => { throw new Error("network down"); } };
    h.db.collectionGroup = (() => broken) as unknown as typeof h.db.collectionGroup;
    const err = await previewMatches((await getApplication(id))!).catch((e) => e);
    h.db.collectionGroup = original;
    expect(err.message).toBe("network down");
    expect(err.status).toBeUndefined();
  });
});

