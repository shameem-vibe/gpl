import type { Role } from "@/types/domain";

export const actor = { uid: "admin1", email: "admin@gpl.test", displayName: "Admin", role: "admin" as Role };

export const seasonInput = {
  name: "GPL Season 1", year: 2026, description: "",
  startDate: "2026-12-01", endDate: "2026-12-31", registrationStartDate: "2026-11-01", registrationEndDate: "2026-11-30",
  logoUrl: null as string | null, bannerUrl: null as string | null,
};
export const teamInput = { name: "Red Hawks", shortName: "RH", primaryColor: "#E5484D", secondaryColor: "#FFFFFF", description: "", ownerName: "Karim", logoUrl: null as string | null };
export const playerInput = {
  fullName: "Rahim Uddin", dateOfBirth: "2000-05-10", phoneNumber: "01712345678", email: null, address: "Ward 3, Gobindapur",
  village: "Gobindapur", battingStyle: "right_hand" as const, bowlingStyle: "right_arm_medium" as const, playingRole: "all_rounder" as const,
  jerseyNumber: null, biography: "", previousExperience: "", profileImageUrl: null as string | null,
};
