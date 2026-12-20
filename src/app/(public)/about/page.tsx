import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { SponsorStrip } from "@/components/public/media-news-sponsors";
import { getCurrentPublicSeason } from "@/lib/repositories/public-league";
import { getPublicSettings, getPublicSponsors } from "@/lib/repositories/public-content";
import { SITE } from "@/lib/constants/site";
import { DEFAULT_SETTINGS } from "@/types/settings";

export const revalidate = 60;
export const metadata: Metadata = { title: "About GPL", description: SITE.description };

/** Only states what the system itself knows. No invented history: the organisers can extend this page later. */
export default async function AboutPage() {
  const [season, sponsors, cfg] = await Promise.all([getCurrentPublicSeason(), getPublicSponsors(), getPublicSettings().catch(() => DEFAULT_SETTINGS)]);
  return (
    <>
      <PageHeader title="About GPL" description={SITE.secondary} />
      <Section title="The league">
        <div className="max-w-3xl space-y-4 text-lg text-chalk-dim">
          <p>{SITE.name} is the village cricket league of Gobindapur, Bangladesh. {SITE.description}</p>
          {season ? <p>The current season is <Link className="text-gold hover:underline" href={`/seasons/${season.id}`}>{season.name}</Link>.</p> : null}
          <p>Players <Link className="text-gold hover:underline" href="/register-player">register online</Link>, teams are built through the player auction, and every ball of every match is scored live on this site.</p>
        </div>
      </Section>
      {sponsors.length ? <Section title="Sponsors and partners" className="pt-0"><SponsorStrip sponsors={sponsors} /></Section> : null}
      <Section title="Contact" className="pt-0">
        <ul className="space-y-1 text-chalk-dim">
          <li>{cfg.contactLocation || SITE.contact.location}</li>
          {cfg.contactPhone ? <li>Phone: <a className="text-gold hover:underline" href={`tel:${cfg.contactPhone.replace(/[^\d+]/g, "")}`}>{cfg.contactPhone}</a></li> : null}
          {cfg.contactEmail ? <li>Email: <a className="text-gold hover:underline" href={`mailto:${cfg.contactEmail}`}>{cfg.contactEmail}</a></li> : null}
        </ul>
      </Section>
    </>
  );
}
