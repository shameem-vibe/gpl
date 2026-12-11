import { z } from "zod";
import { text } from "@/lib/validation/league";

/** Optional https link; "" clears it. Rendered as <a href>, so nothing but https is accepted (no javascript:, data:, http:). */
const httpsLink = (label: string) => z.string().trim().max(300, `${label} is too long.`).refine((v) => {
  if (v === "") return true;
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
}, `${label} must be a full link starting with https://`);
const optText = (max: number, label: string) => z.string().trim().max(max, `${label} is too long (at most ${max} characters).`);

const fields = {
  leagueName: text(2, 80, "League name"),
  tagline: optText(120, "Tagline"),
  contactEmail: z.string().trim().max(120).refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address, or leave it empty."),
  contactPhone: optText(40, "Phone number"),
  contactLocation: optText(160, "Location"),
  facebookUrl: httpsLink("Facebook link"),
  youtubeUrl: httpsLink("YouTube link"),
  instagramUrl: httpsLink("Instagram link"),
  whatsappUrl: httpsLink("WhatsApp link"),
  followMessage: optText(80, "Follow message"),
  announcementEnabled: z.boolean(),
  announcementText: optText(200, "Announcement"),
  announcementLink: httpsLink("Announcement link"),
};

export const updateSettingsSchema = z.object(fields).partial().strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." })
  .refine((v) => !(v.announcementEnabled === true && v.announcementText !== undefined && v.announcementText === ""), { message: "Write the announcement text, or switch the banner off.", path: ["announcementText"] });
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
