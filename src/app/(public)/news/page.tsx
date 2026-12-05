import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { NewsList } from "@/components/public/media-news-sponsors";
import { getPublicNewsList } from "@/lib/repositories/public-content";

export const revalidate = 60;
export const metadata: Metadata = { title: "News", description: "Announcements from the GPL organisers." };

export default async function NewsPage() {
  const news = await getPublicNewsList(50);
  return (
    <>
      <PageHeader title="News" description="Announcements from the GPL organisers." />
      <div className="container py-12"><NewsList news={news} /></div>
    </>
  );
}
