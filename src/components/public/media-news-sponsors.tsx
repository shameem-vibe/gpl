import Link from "next/link";
import { Newspaper, Play, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { RemoteImage } from "@/components/shared/remote-image";
import { formatDate } from "@/lib/utils/format";
import type { PublicNews, PublicSponsor, PublicVideo } from "@/lib/repositories/public-content";

const CATEGORY_LABELS: Record<string, string> = { announcement: "Announcement", fixtures: "Fixtures", results: "Results", auction: "Auction", general: "General" };
export const categoryLabel = (c: string) => CATEGORY_LABELS[c] ?? "News";
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export function VideoGrid({ videos }: { videos: PublicVideo[] }) {
  if (!videos.length) return <EmptyState icon={Video} title="No highlights yet" description="Match highlights will be posted after each game." />;
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {videos.map((v) => (
        <li key={v.id}>
          <Link href={`/videos/${v.id}`} className="group block">
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-pitch-700">
              <RemoteImage src={youtubeThumb(v.youtubeId)} alt="" width={480} height={360} className="absolute inset-0 h-full w-full object-cover" />
              <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gold text-pitch-950 transition-transform group-hover:scale-105">
                <Play className="h-6 w-6 translate-x-0.5" aria-hidden />
              </span>
            </div>
            <h3 className="mt-3 text-lg font-medium leading-snug group-hover:text-gold">{v.title}</h3>
            {v.publishedAt ? <p className="text-sm text-chalk-mute">{formatDate(v.publishedAt)}</p> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function NewsList({ news }: { news: PublicNews[] }) {
  if (!news.length) return <EmptyState icon={Newspaper} title="No news yet" description="Announcements from the organisers will appear here." />;
  return (
    <ul className="divide-y divide-chalk/10 border-y border-chalk/10">
      {news.map((n) => (
        <li key={n.id}>
          <Link href={`/news/${n.id}`} className="grid gap-1 py-5 hover:bg-pitch-800/40 md:grid-cols-[9rem_1fr] md:gap-6">
            <span className="flex items-center gap-2 text-sm text-chalk-mute md:block">
              {n.publishedAt ? <time dateTime={n.publishedAt}>{formatDate(n.publishedAt)}</time> : null}
              <Badge variant="neutral" className="md:mt-2">{categoryLabel(n.category)}</Badge>
            </span>
            <span>
              <span className="block text-2xl font-semibold leading-snug">{n.title}</span>
              <span className="mt-1 block text-chalk-dim">{n.excerpt}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SponsorStrip({ sponsors }: { sponsors: PublicSponsor[] }) {
  if (!sponsors.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-4">
      {sponsors.map((s) => {
        const box = `flex items-center justify-center rounded-md border border-chalk/10 px-6 text-center text-chalk-dim ${s.tier === "title" ? "h-24 min-w-56 text-xl" : "h-16 min-w-40"}`;
        const inner = <RemoteImage src={s.logoUrl} alt={s.name} width={200} height={80} className="max-h-full max-w-full object-contain py-2" fallback={<span>{s.name}</span>} />;
        return (
          <li key={s.id}>
            {s.websiteUrl ? <a href={s.websiteUrl} target="_blank" rel="noopener noreferrer sponsored" aria-label={`${s.name} (opens in a new tab)`} className={`${box} hover:border-gold/50`}>{inner}</a> : <span className={box}>{inner}</span>}
          </li>
        );
      })}
    </ul>
  );
}
