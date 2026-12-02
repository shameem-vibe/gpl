import { describe, expect, it } from "vitest";
import {
  APPLICATION_TRANSITIONS, availableActions, buildApplicationReference, canApplicantRespond, canApply, classifyMatch, compareNames,
  holdsDuplicateLock, normalizeReference, REFERENCE_ALPHABET, REFERENCE_PATTERN, registrationAvailability, validateActionText,
} from "./registration-rules";
import { APPLICATION_STATUSES } from "@/types/registration";

const season = { status: "upcoming" as const, registrationEnabled: true, registrationStartDate: "2026-11-01", registrationEndDate: "2026-11-30" };

describe("registration availability", () => {
  it("is open only when enabled and inside the window", () => {
    expect(registrationAvailability(season, "2026-11-15")).toBe("open");
    expect(registrationAvailability(season, "2026-11-01")).toBe("open");
    expect(registrationAvailability(season, "2026-11-30")).toBe("open");
    expect(registrationAvailability(season, "2026-10-31")).toBe("not_started");
    expect(registrationAvailability(season, "2026-12-01")).toBe("closed");
  });
  it("is disabled when the switch is off, whatever the dates say", () => {
    expect(registrationAvailability({ ...season, registrationEnabled: false }, "2026-11-15")).toBe("disabled");
  });
  it("is closed for completed and archived seasons even if dates and switch say open", () => {
    expect(registrationAvailability({ ...season, status: "completed" }, "2026-11-15")).toBe("closed");
    expect(registrationAvailability({ ...season, status: "archived" }, "2026-11-15")).toBe("closed");
    expect(registrationAvailability({ ...season, status: "active" }, "2026-11-15")).toBe("open");
  });
});

describe("application lifecycle", () => {
  it("allows the documented transitions only", () => {
    expect(canApply("review", "submitted")).toBe(true);
    expect(canApply("approve", "submitted")).toBe(true);
    expect(canApply("reject", "under_review")).toBe(true);
    expect(canApply("waitlist", "under_review")).toBe(true);
    expect(canApply("request_info", "waitlisted")).toBe(true);
    expect(canApply("review", "additional_info_requested")).toBe(true);
  });
  it("approved is terminal; nothing can be applied to it", () => {
    expect(availableActions("approved")).toEqual([]);
    for (const a of ["review", "approve", "reject", "waitlist", "request_info", "reopen"] as const) expect(canApply(a, "approved")).toBe(false);
  });
  it("rejected can only be re-opened, and re-open is only for rejected", () => {
    expect(availableActions("rejected")).toEqual(["reopen"]);
    expect(canApply("reopen", "submitted")).toBe(false);
    expect(canApply("approve", "rejected")).toBe(false);
    expect(canApply("review", "rejected")).toBe(false);
  });
  it("cannot move to the state it is already in", () => {
    expect(canApply("review", "under_review")).toBe(false);
    expect(canApply("waitlist", "waitlisted")).toBe(false);
    expect(canApply("request_info", "additional_info_requested")).toBe(false);
  });
  it("every transition target is a known status", () => {
    for (const [from, tos] of Object.entries(APPLICATION_TRANSITIONS)) for (const to of tos) { expect(APPLICATION_STATUSES).toContain(to); expect(from).not.toBe(to); }
  });
  it("only rejected applications release the duplicate lock; applicants can only reply to information requests", () => {
    expect(APPLICATION_STATUSES.filter((s) => !holdsDuplicateLock(s))).toEqual(["rejected"]);
    expect(APPLICATION_STATUSES.filter(canApplicantRespond)).toEqual(["additional_info_requested"]);
  });
  it("requires a reason to reject and a message to request information", () => {
    expect(validateActionText("reject", {})).toMatch(/reason/i);
    expect(validateActionText("reject", { reason: "  " })).toMatch(/reason/i);
    expect(validateActionText("reject", { reason: "Age limit" })).toBeNull();
    expect(validateActionText("request_info", { message: "no" })).toMatch(/information/i);
    expect(validateActionText("request_info", { message: "Please send a clearer photo" })).toBeNull();
    expect(validateActionText("approve", {})).toBeNull();
  });
});

describe("application reference", () => {
  const bytes = (n: number) => new Uint8Array(8).fill(n);
  it("matches the public format and avoids look-alike characters", () => {
    const ref = buildApplicationReference(2026, Uint8Array.from([0, 1, 2, 3, 250, 251, 252, 253]));
    expect(ref).toMatch(REFERENCE_PATTERN);
    expect(ref.startsWith("GPL-2026-")).toBe(true);
    for (const ch of "01IO") expect(REFERENCE_ALPHABET).not.toContain(ch);
    expect(buildApplicationReference(2026, bytes(0))).toBe("GPL-2026-AAAAAAAA");
  });
  it("maps every byte into the alphabet (no bias, no out-of-range)", () => {
    for (let b = 0; b < 256; b++) expect(buildApplicationReference(2026, bytes(b))).toMatch(REFERENCE_PATTERN);
  });
  it("normalises what people type", () => {
    expect(normalizeReference("  gpl-2026-abcd2345 ")).toBe("GPL-2026-ABCD2345");
    expect(normalizeReference("gpl 2026 abcd2345")).toBe("GPL2026ABCD2345"); // spaces removed; format check then fails: hyphens are required
  });
});

describe("identity matching", () => {
  const app = { fullName: "Rahim Uddin", dateOfBirth: "2000-05-10", phoneNumber: "01712345678" };
  it("compares names ignoring case, punctuation and common honorifics", () => {
    expect(compareNames("Md. Rahim Uddin", "rahim uddin")).toBe("equal");
    expect(compareNames("Rahim", "Rahim Uddin")).toBe("subset");
    expect(compareNames("Rahim Uddin", "Karim Uddin")).toBe("different");
    expect(compareNames("", "x")).toBe("different");
  });
  it("same name and date of birth is a strong match even with a new phone number", () => {
    expect(classifyMatch(app, { ...app, phoneNumber: "01898765432" })?.strength).toBe("strong");
  });
  it("same phone, date of birth and a compatible name is strong", () => {
    expect(classifyMatch(app, { ...app, fullName: "Rahim" })?.strength).toBe("strong");
  });
  it("twins sharing a phone and birthday but with different names are only a possible match", () => {
    expect(classifyMatch(app, { fullName: "Karim Uddin", dateOfBirth: "2000-05-10", phoneNumber: "01712345678" })?.strength).toBe("possible");
  });
  it("a relative on the same phone, or a namesake, is not strong", () => {
    expect(classifyMatch(app, { fullName: "Salma Begum", dateOfBirth: "1975-01-01", phoneNumber: "01712345678" })?.strength).toBe("possible");
    expect(classifyMatch(app, { ...app, dateOfBirth: "1999-01-01", phoneNumber: "01999999999" })).toBeNull();
  });
  it("explains why it matched", () => {
    expect(classifyMatch(app, app)?.reasons).toEqual(["Same name", "Same date of birth", "Same mobile number"]);
  });
});
