import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { categoryLabel } from "@/components/public/media-news-sponsors";
import { RemoteImage } from "@/components/shared/remote-image";
import { Badge } from "@/components/ui/badge";
import { toParagraphs } from "@/domain/content-rules";
import { getPublicNews } from "@/lib/repositories/public-content";
import { formatDate } from "@/lib/utils/format";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) { const id = idSchema.safeParse(raw); return id.success ? getPublicNews(id.data) : null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const n = await load((await params).id);
  return n ? { title: n.title, description: n.excerpt } : { title: "Article not found", robots: { index: false } };
}

export default async function NewsArticlePage({ params }: Props) {
  const n = await load((await params).id);
  if (!n) notFound();
  return (
    <article className="container max-w-3xl py-12">
      <Link href="/news" className="text-sm text-gold hover:underline">All news</Link>
      <div className="mt-4 flex items-center gap-3 text-sm text-chalk-mute">
        <Badge variant="neutral">{categoryLabel(n.category)}</Badge>
        {n.publishedAt ? <time dateTime={n.publishedAt}>{formatDate(n.publishedAt)}</time> : null}
      </div>
      <h1 className="mt-3 text-5xl md:text-6xl">{n.title}</h1>
      <p className="mt-4 text-xl text-chalk-dim">{n.excerpt}</p>
      {n.cardImageUrl ? (
        // Our own generated match image (same origin, fixed 1080x1350): a plain <img> keeps it sharp and avoids image-optimizer cost.
        // eslint-disable-next-line @next/next/no-img-element
        <div className="mt-8 flex justify-center"><img src={n.cardImageUrl} alt={`${n.title}: match summary`} width={1080} height={1350} loading="lazy" className="h-auto w-full max-w-xl rounded-lg border border-chalk/10" /></div>
      ) : null}
      {n.coverImageUrl ? <div className="mt-8 overflow-hidden rounded-lg"><RemoteImage src={n.coverImageUrl} alt="" width={960} height={540} className="h-auto w-full" /></div> : null}
      <div className="mt-8 space-y-4 text-lg leading-relaxed text-chalk-dim">{toParagraphs(n.body).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}</div>
    </article>
  );
}
