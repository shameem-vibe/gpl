import { describe, expect, it } from "vitest";
import { applicationActionSchema, applicationListQuerySchema, noteSchema, registrationFormSchema, respondSchema, trackSchema } from "./registration";

const valid = {
  seasonId: "gpl-season-1", fullName: "Rahim Uddin", dateOfBirth: "2000-05-10", phoneNumber: "01712345678", email: "",
  village: "Gobindapur", address: "Ward 3, Gobindapur", playingRole: "all_rounder", battingStyle: "right_hand", bowlingStyle: "right_arm_spin",
  previousExperience: "", previousTeam: "", preferredJerseyNumber: "", additionalInformation: "", consent: true, website: "",
};
const parse = (o: object) => registrationFormSchema.safeParse({ ...valid, ...o });

describe("registration form schema", () => {
  it("accepts a complete application and normalises it", () => {
    const r = registrationFormSchema.parse({ ...valid, phoneNumber: "+880 1712-345678", email: "A@B.co", preferredJerseyNumber: "7" });
    expect(r.phoneNumber).toBe("01712345678");
    expect(r.email).toBe("a@b.co");
    expect(r.preferredJerseyNumber).toBe(7);
    expect(registrationFormSchema.parse(valid).preferredJerseyNumber).toBeNull();
    expect(registrationFormSchema.parse({ ...valid, bowlingStyle: undefined }).bowlingStyle).toBe("none");
  });
  it("rejects every missing required field", () => {
    for (const k of ["seasonId", "fullName", "dateOfBirth", "phoneNumber", "village", "playingRole", "battingStyle", "consent"]) {
      const rest: Record<string, unknown> = { ...valid };
      delete rest[k];
      expect(registrationFormSchema.safeParse(rest).success, k).toBe(false);
    }
  });
  it("rejects invalid values", () => {
    expect(parse({ phoneNumber: "12345" }).success).toBe(false);
    expect(parse({ phoneNumber: "01012345678" }).success).toBe(false);
    expect(parse({ email: "nope" }).success).toBe(false);
    expect(parse({ dateOfBirth: "2030-01-01" }).success).toBe(false);
    expect(parse({ dateOfBirth: "2000-02-31" }).success).toBe(false);
    expect(parse({ fullName: "A" }).success).toBe(false);
    expect(parse({ playingRole: "captain" }).success).toBe(false);
    expect(parse({ battingStyle: "ambidextrous" }).success).toBe(false);
    expect(parse({ preferredJerseyNumber: "100" }).success).toBe(false);
    expect(parse({ preferredJerseyNumber: "abc" }).success).toBe(false);
    expect(parse({ additionalInformation: "x".repeat(1001) }).success).toBe(false);
    expect(parse({ seasonId: "../etc" }).success).toBe(false);
  });
  it("requires consent to be exactly true", () => {
    expect(parse({ consent: false }).success).toBe(false);
    expect(parse({ consent: "true" }).success).toBe(false);
    expect(parse({ consent: undefined }).success).toBe(false);
  });
  it("rejects the honeypot being filled", () => {
    expect(parse({ website: "http://spam.example" }).success).toBe(false);
  });
  it("cannot be used to set status, player, team, notes or any internal field", () => {
    for (const extra of [{ status: "approved" }, { playerId: "p1" }, { teamId: "t1" }, { internalNotes: "x" }, { applicationReference: "GPL-2026-AAAAAAAA" }, { reviewedBy: "me" }, { profileImageUrl: "https://x" }]) {
      expect(parse(extra).success).toBe(false);
    }
  });
});

describe("browser to server round trip", () => {
  // The form posts the PARSED output. The server parses it again, so parse must be idempotent for every field.
  it("accepts its own output (no email, no jersey, default bowling style)", () => {
    const once = registrationFormSchema.parse(valid);
    expect(once.email).toBeNull();
    expect(registrationFormSchema.parse(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
  it("accepts its own output with every optional field filled", () => {
    const once = registrationFormSchema.parse({ ...valid, email: "A@B.co", phoneNumber: "+8801712345678", preferredJerseyNumber: "10", previousTeam: "XI", previousExperience: "x", additionalInformation: "y" });
    expect(registrationFormSchema.parse(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
});

describe("tracking and reply schemas", () => {
  it("normalises the reference and phone", () => {
    const t = trackSchema.parse({ reference: " gpl-2026-abcd2345 ", phoneNumber: "+8801712345678" });
    expect(t).toEqual({ reference: "GPL-2026-ABCD2345", phoneNumber: "01712345678" });
  });
  it("rejects malformed references and extra fields", () => {
    expect(trackSchema.safeParse({ reference: "12345", phoneNumber: "01712345678" }).success).toBe(false);
    expect(trackSchema.safeParse({ reference: "GPL-2026-ABCD2345", phoneNumber: "01712345678", status: "approved" }).success).toBe(false);
    expect(trackSchema.safeParse({ reference: "GPL-2026-ABCD234O", phoneNumber: "01712345678" }).success).toBe(false); // letter O is not in the alphabet
  });
  it("a reply needs real content", () => {
    const base = { reference: "GPL-2026-ABCD2345", phoneNumber: "01712345678" };
    expect(respondSchema.safeParse({ ...base, message: "ok" }).success).toBe(false);
    expect(respondSchema.safeParse({ ...base, message: "Here is my corrected age proof." }).success).toBe(true);
  });
});

describe("admin schemas", () => {
  it("validates actions strictly", () => {
    expect(applicationActionSchema.safeParse({ action: "reject", reason: "Too young" }).success).toBe(true);
    expect(applicationActionSchema.safeParse({ action: "delete" }).success).toBe(false);
    expect(applicationActionSchema.safeParse({ action: "approve", status: "x" }).success).toBe(false);
    expect(applicationActionSchema.safeParse({ action: "approve", linkPlayerId: "../x" }).success).toBe(false);
    expect(noteSchema.safeParse({ text: "x" }).success).toBe(false);
    expect(noteSchema.safeParse({ text: "Called the father, fine." }).success).toBe(true);
  });
  it("parses list filters and ignores junk", () => {
    expect(applicationListQuerySchema.safeParse({ status: "approved", sort: "name", from: "2026-11-01" }).success).toBe(true);
    expect(applicationListQuerySchema.safeParse({ status: "hacked" }).success).toBe(false);
    expect(applicationListQuerySchema.safeParse({ from: "yesterday" }).success).toBe(false);
  });
});

describe("Bengali input", () => {
  it("accepts a mobile number typed with Bengali digits and stores it as 0-9", () => {
    const r = registrationFormSchema.safeParse({ ...valid, phoneNumber: "০১৭১২৩৪৫৬৭৮" });
    expect(r.success && r.data.phoneNumber).toBe("01712345678");
    expect(trackSchema.safeParse({ reference: "GPL-2026-ABCD2345", phoneNumber: "+৮৮০১৭১২৩৪৫৬৭৮" }).success).toBe(true);
  });
  it("accepts a Bengali name, village and address", () => {
    const r = registrationFormSchema.safeParse({ ...valid, fullName: "মোঃ রহিম উদ্দিন", village: "গোবিন্দপুর", address: "ওয়ার্ড ৩, গোবিন্দপুর" });
    expect(r.success).toBe(true);
  });
  it("still rejects a bad number", () => expect(registrationFormSchema.safeParse({ ...valid, phoneNumber: "০১২৩" }).success).toBe(false));
});

describe("address and photo are optional", () => {
  it("accepts an application without an address or a photo link and defaults them", () => {
    const { address: _a, ...noAddress } = valid as Record<string, unknown>; void _a;
    const r = registrationFormSchema.safeParse(noAddress);
    expect(r.success).toBe(true);
    if (r.success) { expect(r.data.address).toBe(""); expect(r.data.photoUrl).toBeNull(); }
  });
  it("still rejects an over-long address", () => expect(registrationFormSchema.safeParse({ ...valid, address: "x".repeat(300) }).success).toBe(false));
});

