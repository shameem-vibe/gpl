import Link from "next/link";
import { cn } from "@/lib/utils/cn";

/**
 * The official GPL logo (public/images/gpl-logo-hd.png: white artwork on a transparent background, made for the dark site
 * theme). The image keeps its own proportions (never stretched). `compact` shows the logo alone (admin sidebar).
 */
export function Logo({ className, compact = false, href = "/" }: { className?: string; compact?: boolean; href?: string }) {
  return (
    <Link href={href} aria-label="Gobindapur Premier League, home" className={cn("flex items-center gap-3", className)}>
      {/* A plain <img>: it is one small static file, so Next's image optimiser adds nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/gpl-logo-hd.png" alt="" width={585} height={427} fetchPriority="high" className={cn("w-auto shrink-0", compact ? "h-10" : "h-12")} />
      {compact ? null : <span className="hidden max-w-[7rem] text-[11px] leading-tight text-chalk-mute sm:block">Gobindapur Premier League</span>}
    </Link>
  );
}
