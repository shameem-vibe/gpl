import { BallBubble } from "@/components/public/match/scorecard";
import type { CommentaryItem } from "@/types/match";

export function CommentaryFeed({ items }: { items: CommentaryItem[] }) {
  if (!items.length) return <p className="rounded-lg border border-dashed border-chalk/20 p-8 text-center text-chalk-mute">Commentary appears here ball by ball once play starts.</p>;
  return (
    <ol className="divide-y divide-chalk/10 rounded-lg border border-chalk/10" aria-live="polite" aria-label="Ball-by-ball commentary">
      {items.map((i) => (
        <li key={`${i.kind}-${i.id}`} className="flex gap-3 p-3">
          <span className="w-12 shrink-0 pt-1 text-sm tabular-nums text-chalk-mute">{i.kind === "ball" ? i.overLabel : ""}</span>
          <span className="shrink-0">{i.label ? <BallBubble label={i.label} /> : <span className="inline-block h-8 w-8" />}</span>
          <p className={`min-w-0 flex-1 ${i.kind === "manual" ? "italic text-chalk-dim" : ""}`}>{i.text}</p>
        </li>
      ))}
    </ol>
  );
}
