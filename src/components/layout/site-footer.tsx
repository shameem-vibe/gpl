import Link from "next/link";
import { Facebook, Instagram, Mail, MapPin, MessageCircle, Phone, Youtube } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LEAGUE_LINKS, PUBLIC_NAV, SITE } from "@/lib/constants/site";
import { getPublicSettings } from "@/lib/repositories/public-content";
import { DEFAULT_SETTINGS } from "@/types/settings";

export async function SiteFooter() {
  // Settings come from the admin panel; if they cannot be read the footer still renders with the defaults.
  const cfg = await getPublicSettings().catch(() => DEFAULT_SETTINGS);
  const social = [
    { href: cfg.facebookUrl, label: "GPL on Facebook", Icon: Facebook }, { href: cfg.youtubeUrl, label: "GPL on YouTube", Icon: Youtube },
    { href: cfg.instagramUrl, label: "GPL on Instagram", Icon: Instagram }, { href: cfg.whatsappUrl, label: "GPL on WhatsApp", Icon: MessageCircle },
  ].filter((x) => x.href);
  return (
    <footer className="stripes mt-8 border-t border-chalk/10 bg-pitch-950">
      <div className="container grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-chalk-mute">{cfg.tagline || SITE.secondary}</p>
          {social.length ? (
            <div className="mt-5 flex gap-2">
              {social.map(({ href, label, Icon }) => <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="rounded-md border border-chalk/15 p-2.5 text-chalk-dim hover:border-gold hover:text-gold"><Icon className="h-5 w-5" /></a>)}
            </div>
          ) : null}
        </div>
        <nav aria-label="Footer">
          <h2 className="text-xl">Explore</h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-chalk-dim">
            {[...PUBLIC_NAV, ...LEAGUE_LINKS].map((n) => (
              <li key={n.href}><Link href={n.href} className="hover:text-gold">{n.label}</Link></li>
            ))}
          </ul>
        </nav>
        <div>
          <h2 className="text-xl">Contact</h2>
          <ul className="mt-3 space-y-2 text-chalk-dim">
            {cfg.contactLocation ? <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-gold" aria-hidden />{cfg.contactLocation}</li> : null}
            {cfg.contactPhone ? <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-gold" aria-hidden /><a href={`tel:${cfg.contactPhone.replace(/[^\d+]/g, "")}`} className="hover:text-gold">{cfg.contactPhone}</a></li> : null}
            {cfg.contactEmail ? <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-gold" aria-hidden /><a href={`mailto:${cfg.contactEmail}`} className="hover:text-gold">{cfg.contactEmail}</a></li> : null}
          </ul>
        </div>
      </div>
      <div className="border-t border-chalk/10 py-4 text-center text-sm text-chalk-mute">
        © {new Date().getFullYear()} {cfg.leagueName}.
      </div>
    </footer>
  );
}
