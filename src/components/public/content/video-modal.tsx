"use client";
import { trackEvent } from "@/lib/analytics/track";
import { Play } from "lucide-react";
import { useState } from "react";
import { YouTubeEmbed } from "@/components/public/content/youtube-embed";
import { RemoteImage } from "@/components/shared/remote-image";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { isYouTubeId } from "@/domain/content-rules";
import { formatDate } from "@/lib/utils/format";

const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/**
 * A video card that plays in a modal on the same page. The player is only mounted while the modal is open, so closing it
 * stops the video, and nothing is loaded from YouTube until somebody presses play. The /videos/[id] page still exists for
 * direct links and search engines.
 */
export function VideoCard({ id, title, youtubeId, publishedAt }: { id: string; title: string; youtubeId: string; publishedAt?: string }) {
  const [open, setOpen] = useState(false);
  if (!isYouTubeId(youtubeId)) return null;
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) trackEvent("video_play", { video_id: id, title }); }}>
      <DialogTrigger asChild>
        <button type="button" data-video-id={id} className="group block w-full text-left">
          <span className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-pitch-700">
            <RemoteImage src={thumb(youtubeId)} alt="" width={480} height={360} className="absolute inset-0 h-full w-full object-cover" />
            <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gold text-pitch-950 transition-transform group-hover:scale-105">
              <Play className="h-6 w-6 translate-x-0.5" aria-hidden />
            </span>
          </span>
          <span className="mt-3 block text-lg font-medium leading-snug group-hover:text-gold">{title}<span className="sr-only"> (plays in a window)</span></span>
          {publishedAt ? <span className="block text-sm text-chalk-mute">{formatDate(publishedAt)}</span> : null}
        </button>
      </DialogTrigger>
      <DialogContent title={title} className="max-w-4xl p-4 pt-5">
        {open ? <YouTubeEmbed id={youtubeId} title={title} autoplay /> : null}
      </DialogContent>
    </Dialog>
  );
}
