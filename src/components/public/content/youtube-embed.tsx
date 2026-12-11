import { isYouTubeId } from "@/domain/content-rules";

/** Privacy-friendly YouTube embed. The id is re-validated here so a bad stored value can never become a URL. */
export function YouTubeEmbed({ id, title, autoplay = false }: { id: string; title: string; autoplay?: boolean }) {
  if (!isYouTubeId(id)) return null;
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border border-chalk/10 bg-pitch-950">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}${autoplay ? "?autoplay=1&rel=0" : ""}`} title={title} className="h-full w-full" loading={autoplay ? "eager" : "lazy"}
        allow={`${autoplay ? "autoplay; " : ""}accelerometer; encrypted-media; picture-in-picture; fullscreen`} referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
      />
    </div>
  );
}
