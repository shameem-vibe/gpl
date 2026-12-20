/** Site-wide settings edited by a Super Admin at /admin/settings. Stored in `settings/site` (server only; public pages receive the whitelisted fields). */
export interface SiteSettings {
  leagueName: string;
  tagline: string;
  contactEmail: string;
  contactPhone: string;
  contactLocation: string;
  /** Full https links, or "" when not set. */
  facebookUrl: string;
  youtubeUrl: string;
  instagramUrl: string;
  whatsappUrl: string;
  /** First line at the bottom of the post-match image, e.g. "ফলো করুন গোবিন্দপুর প্রিমিয়ার লিগ". */
  followMessage: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementLink: string;
}

export const DEFAULT_SETTINGS: SiteSettings = {
  leagueName: "Gobindapur Premier League",
  tagline: "Our Ground. Our Glory.",
  contactEmail: "club.gobindapur@gmail.com", contactPhone: "01788381680", contactLocation: "Gobindapur, Kaliganj, Satkhira",
  facebookUrl: "", youtubeUrl: "", instagramUrl: "", whatsappUrl: "",
  followMessage: "ফলো করুন Gobindapur Premier League",
  announcementEnabled: false, announcementText: "", announcementLink: "",
};

/** What every visitor may see. (Today that is all of it: nothing private lives in this document.) */
export type PublicSettings = SiteSettings;
