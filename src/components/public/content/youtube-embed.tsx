import { isYouTubeId } from "@/domain/content-rules";

/** Privacy-friendly YouTube embed. The id is re-validated here so a bad stored value can never become a URL. */
export function YouTubeEmbed({ id, title }: { id: string; title: string }) {
  if (!isYouTubeId(id)) return null;
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border border-chalk/10 bg-pitch-950">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}`} title={title} className="h-full w-full" loading="lazy"
        allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
      />
    </div>
  );
}
