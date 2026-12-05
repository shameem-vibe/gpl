import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { YouTubeEmbed } from "@/components/public/content/youtube-embed";
import { getPublicVideo } from "@/lib/repositories/public-content";
import { formatDate } from "@/lib/utils/format";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) { const id = idSchema.safeParse(raw); return id.success ? getPublicVideo(id.data) : null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const v = await load((await params).id);
  return v ? { title: v.title, description: v.description || `${v.title}: GPL video.` } : { title: "Video not found", robots: { index: false } };
}

export default async function VideoPage({ params }: Props) {
  const v = await load((await params).id);
  if (!v) notFound();
  return (
    <div className="container max-w-4xl py-12">
      <Link href="/videos" className="text-sm text-gold hover:underline">All videos</Link>
      <h1 className="mt-4 text-4xl md:text-5xl">{v.title}</h1>
      {v.publishedAt ? <p className="mt-2 text-chalk-mute">{formatDate(v.publishedAt)}</p> : null}
      <div className="mt-6"><YouTubeEmbed id={v.youtubeId} title={v.title} /></div>
      {v.description ? <p className="mt-6 whitespace-pre-line text-lg text-chalk-dim">{v.description}</p> : null}
      {v.matchId ? <p className="mt-6"><Link href={`/matches/${v.matchId}`} className="text-gold hover:underline">View the match</Link></p> : null}
    </div>
  );
}
