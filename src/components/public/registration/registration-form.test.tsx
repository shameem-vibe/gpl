import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/firebase/client", () => ({ getAppCheckToken: async () => null }));

import { RegistrationForm } from "./registration-form";

const season = (id: string, name: string, isCurrent = false) => ({ id, name, year: 2026, registrationEndDate: "2026-11-30", isCurrent });
const render = (seasons = [season("s1", "GPL Season 1", true)]) => renderToStaticMarkup(createElement(RegistrationForm, { seasons, defaultSeasonId: seasons[0]!.id }));

describe("public registration form", () => {
  it("no longer asks for a photograph or a full address, and has no file input anywhere", () => {
    const html = render();
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain('id="photoUrl"');
    expect(html).not.toContain('id="address"');
    expect(html).not.toContain("Photograph link");
    expect(html).not.toContain("Full address");
    expect(html).not.toContain("ছবির লিংক");
    expect(html).not.toContain("পূর্ণ ঠিকানা");
  });
  it("keeps the village field and says only the phone and date of birth stay private", () => {
    const html = render();
    expect(html).toContain('id="village"');
    expect(html).toContain("Your phone and date of birth stay private.");
    expect(html).not.toMatch(/phone, address/);
  });
  it("contains every field the brief asks for", () => {
    const html = render();
    for (const id of ["fullName", "dateOfBirth", "phoneNumber", "email", "village", "playingRole", "battingStyle", "bowlingStyle", "previousExperience", "previousTeam", "preferredJerseyNumber", "additionalInformation"]) expect(html, id).toContain(`id="${id}"`);
    for (const label of ["Batsman", "Bowler", "All-rounder", "Wicketkeeper", "Right-hand bat", "Left-hand bat", "Right-arm fast", "Right-arm medium", "Right-arm spin", "Left-arm fast", "Left-arm medium", "Left-arm spin", "Not applicable"]) expect(html, label).toContain(label);
  });
  it("has the consent checkbox and a hidden honeypot, and marks required fields", () => {
    const html = render();
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("privacy policy");
    expect(html).toContain('id="website"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toMatch(/Full name<span[^>]*> \*/);
  });
  it("shows a season selector only when more than one season is open", () => {
    expect(render()).not.toContain('id="seasonId" ');
    const many = render([season("s1", "GPL Season 1", true), season("s2", "Winter Cup")]);
    expect(many).toContain("Winter Cup");
    expect(many).toContain("GPL Season 1 (current)");
  });
  it("shows every field with a Bengali name next to the English one, in Hind Siliguri", () => {
    const html = render();
    for (const bn of ["পূর্ণ নাম", "জন্ম তারিখ", "মোবাইল নম্বর", "গ্রাম", "খেলার ভূমিকা", "ব্যাটিং স্টাইল", "বোলিং স্টাইল", "আবেদন জমা দিন", "কীভাবে আবেদন করবেন"]) expect(html, bn).toContain(bn);
    expect(html).toContain('lang="bn"');
    expect(html).toContain("font-bn");
    expect(html).toContain("ডানহাতি ব্যাটসম্যান (Right-hand bat)");
  });
});
