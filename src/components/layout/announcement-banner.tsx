import { Megaphone } from "lucide-react";
import { getPublicSettings } from "@/lib/repositories/public-content";

/** Site-wide notice set in Admin > Settings. Renders nothing unless it is switched on and has text. */
export async function AnnouncementBanner() {
  const cfg = await getPublicSettings().catch(() => null);
  if (!cfg?.announcementEnabled || !cfg.announcementText.trim()) return null;
  const inner = <><Megaphone className="h-4 w-4 shrink-0" aria-hidden /><span>{cfg.announcementText}</span></>;
  const cls = "flex items-center justify-center gap-2 bg-gold px-4 py-2 text-center text-sm font-medium text-pitch-950";
  return (
    <div role="region" aria-label="Announcement">
      {cfg.announcementLink ? <a href={cfg.announcementLink} className={`${cls} hover:bg-gold-light`}>{inner}</a> : <p className={cls}>{inner}</p>}
    </div>
  );
}
