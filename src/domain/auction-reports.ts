import { squadCountOf } from "@/domain/auction-rules";
import type { AuctionCategory, AuctionPlayer, AuctionTeam } from "@/types/auction";
import { AUCTION_CATEGORIES } from "@/types/auction";

export interface TeamReport {
  teamId: string; name: string; initialPurse: number; adjustment: number; spent: number; remainingPurse: number;
  playersBought: number; squadSize: number; averagePrice: number; byCategory: Partial<Record<AuctionCategory, number>>;
}
export interface CategoryReport { category: AuctionCategory; total: number; sold: number; unsold: number; spent: number }
export interface AuctionReport {
  teams: TeamReport[]; categories: CategoryReport[]; soldInOrder: AuctionPlayer[]; topPriced: AuctionPlayer[]; unsold: AuctionPlayer[];
  totals: { sold: number; unsold: number; open: number; spent: number; averagePrice: number; highest: number };
}

/** Derived entirely from the pool and the team records: there is no separate "results" copy that could drift. */
export function buildReport(teams: readonly AuctionTeam[], players: readonly AuctionPlayer[]): AuctionReport {
  const sold = players.filter((p) => p.status === "sold").sort((a, b) => (a.soldSeq ?? 0) - (b.soldSeq ?? 0));
  const spent = sold.reduce((n, p) => n + (p.soldPrice ?? 0), 0);
  return {
    teams: teams.map((t) => ({
      teamId: t.teamId, name: t.name, initialPurse: t.initialPurse, adjustment: t.adjustment, spent: t.spent, remainingPurse: t.remainingPurse,
      playersBought: t.playersBought, squadSize: squadCountOf(t), averagePrice: t.playersBought ? Math.round(t.spent / t.playersBought) : 0, byCategory: t.categoryCounts,
    })),
    categories: AUCTION_CATEGORIES.map((c) => {
      const inCat = players.filter((p) => p.category === c);
      const s = inCat.filter((p) => p.status === "sold");
      return { category: c, total: inCat.length, sold: s.length, unsold: inCat.filter((p) => p.status === "unsold").length, spent: s.reduce((n, p) => n + (p.soldPrice ?? 0), 0) };
    }).filter((c) => c.total > 0),
    soldInOrder: sold,
    topPriced: [...sold].sort((a, b) => (b.soldPrice ?? 0) - (a.soldPrice ?? 0)).slice(0, 10),
    unsold: players.filter((p) => p.status === "unsold"),
    totals: {
      sold: sold.length, unsold: players.filter((p) => p.status === "unsold").length, open: players.filter((p) => p.status === "pending" || p.status === "on_auction").length,
      spent, averagePrice: sold.length ? Math.round(spent / sold.length) : 0, highest: sold.reduce((n, p) => Math.max(n, p.soldPrice ?? 0), 0),
    },
  };
}

/** RFC 4180 quoting, plus a leading apostrophe on cells a spreadsheet could execute as a formula (CSV injection). */
export function csvCell(v: string | number | null): string {
  let s = v === null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (rows: ReadonlyArray<ReadonlyArray<string | number | null>>) => `\uFEFF${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
