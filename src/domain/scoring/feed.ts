import type { CommentaryItem } from "@/types/match";

/**
 * Public commentary timeline: newest first. Correction records and the balls they cancelled are hidden, and manual
 * commentary (which carries the sequence number of the ball it follows) slots in right after that ball.
 */
export function buildFeed(items: readonly CommentaryItem[], limit = 60): CommentaryItem[] {
  const voided = new Set(items.flatMap((i) => (i.voids !== null ? [i.voids] : [])));
  return items
    .filter((i) => i.voids === null && !(i.kind === "ball" && voided.has(i.seq)))
    .sort((a, b) => b.seq - a.seq)
    .slice(0, limit);
}
