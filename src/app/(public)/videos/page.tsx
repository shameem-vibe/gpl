import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { VideoGrid } from "@/components/public/media-news-sponsors";
import { getPublicVideoList } from "@/lib/repositories/public-content";

export const revalidate = 60;
export const metadata: Metadata = { title: "Videos", description: "Match highlights and replays." };

export default async function VideosPage() {
  const videos = await getPublicVideoList(60);
  return (
    <>
      <PageHeader title="Videos" description="Match highlights and replays." />
      <div className="container py-12"><VideoGrid videos={videos} /></div>
    </>
  );
}
