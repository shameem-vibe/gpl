import "server-only";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { DEFAULT_SETTINGS, type SiteSettings } from "@/types/settings";

export const siteSettingsRef = () => adminDb().collection(paths.settings).doc("site");

const s = (v: unknown, d: string, max = 300) => (typeof v === "string" ? v.slice(0, max) : d);
const link = (v: unknown) => { const t = s(v, ""); try { return new URL(t).protocol === "https:" ? t : ""; } catch { return ""; } };

/** Stored values are re-checked on read (a bad link can never reach an <a href>); missing fields fall back to the defaults. */
export function toSiteSettings(x: Record<string, unknown> | undefined): SiteSettings {
  const d = DEFAULT_SETTINGS;
  if (!x) return { ...d };
  return {
    leagueName: s(x.leagueName, d.leagueName, 80) || d.leagueName, tagline: s(x.tagline, d.tagline, 120),
    contactEmail: s(x.contactEmail, d.contactEmail, 120), contactPhone: s(x.contactPhone, d.contactPhone, 40), contactLocation: s(x.contactLocation, d.contactLocation, 160),
    facebookUrl: link(x.facebookUrl), youtubeUrl: link(x.youtubeUrl), instagramUrl: link(x.instagramUrl), whatsappUrl: link(x.whatsappUrl),
    followMessage: s(x.followMessage, d.followMessage, 80),
    announcementEnabled: x.announcementEnabled === true, announcementText: s(x.announcementText, "", 200), announcementLink: link(x.announcementLink),
  };
}

export async function getSiteSettings(): Promise<SiteSettings> {
  if (!isAdminConfigured()) return { ...DEFAULT_SETTINGS };
  return toSiteSettings((await siteSettingsRef().get()).data());
}
