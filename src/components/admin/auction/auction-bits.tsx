import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { LiveBadge } from "@/components/ui/badge";
import { AUCTION_RUN_LABELS, LOT_STATUS_LABELS } from "@/lib/constants/auction";
import { formatBdt } from "@/lib/utils/format";
import type { AuctionRunStatus, LotStatus } from "@/types/auction";

export function RunStatusBadge({ status }: { status: AuctionRunStatus }) {
  if (status === "live") return <LiveBadge />;
  const v = status === "ready" ? "win" : status === "scheduled" || status === "paused" ? "gold" : status === "completed" ? "win" : "neutral";
  return <Badge variant={v}>{AUCTION_RUN_LABELS[status]}</Badge>;
}
export const LotStatusBadge = ({ status }: { status: LotStatus }) => (
  <Badge variant={status === "sold" ? "win" : status === "on_auction" ? "live" : status === "pending" ? "gold" : "neutral"}>{LOT_STATUS_LABELS[status]}</Badge>
);
export const Money = ({ amount, className }: { amount: number | null | undefined; className?: string }) => <span className={`tabular-nums ${className ?? ""}`}>{amount === null || amount === undefined ? "—" : formatBdt(amount)}</span>;

const TABS = [
  { slug: "", label: "Overview" }, { slug: "/teams", label: "Teams and budgets" }, { slug: "/players", label: "Player pool" },
  { slug: "/live", label: "Auction room" }, { slug: "/reports", label: "Reports" },
];
export function AuctionTabs({ id, active }: { id: string; active: string }) {
  return (
    <nav aria-label="Auction sections" className="mt-6 flex flex-wrap gap-1 border-b border-chalk/10">
      {TABS.map((t) => (
        <Link key={t.slug} href={`/admin/auctions/${id}${t.slug}`} aria-current={t.slug === active ? "page" : undefined}
          className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${t.slug === active ? "border-gold text-gold" : "border-transparent text-chalk-dim hover:text-chalk"}`}>{t.label}</Link>
      ))}
    </nav>
  );
}
