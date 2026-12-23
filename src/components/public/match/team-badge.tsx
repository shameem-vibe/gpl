import { RemoteImage } from "@/components/shared/remote-image";
import { cn } from "@/lib/utils/cn";
import { safeTeamColor } from "@/lib/utils/team-theme";

/**
 * A team's logo in a round white plate, for match cards, headers and tables. The whole logo is always shown (it is fitted
 * inside the circle, never cropped or stretched). With no logo, or a link that does not load, the team's short name is
 * shown in its colour instead. Decorative: the team name is always written next to it.
 */
export function TeamBadge({ name, shortName, logoUrl, color, size = 56, highlight = false, className }: {
  name: string; shortName?: string | null; logoUrl?: string | null; color?: string | null; size?: number; highlight?: boolean; className?: string;
}) {
  const label = Array.from((shortName || name || "?").trim()).slice(0, 3).join("").toUpperCase();
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center rounded-full bg-white shadow-md ring-2", highlight ? "ring-gold" : "ring-white/60", className)} style={{ width: size, height: size }}>
      <RemoteImage src={logoUrl} alt="" width={size} height={size} className="h-full w-full rounded-full object-contain p-[13%]"
        fallback={<span aria-hidden className="font-display font-bold leading-none" style={{ color: safeTeamColor(color), fontSize: Math.round(size * 0.34) }}>{label}</span>} />
    </span>
  );
}
