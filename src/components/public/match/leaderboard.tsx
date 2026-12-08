import Link from "next/link";
import type { ReactNode } from "react";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export interface Col<T> { label: string; cell: (r: T) => ReactNode; strong?: boolean; hideOnMobile?: boolean }
interface Base { playerId: string; name: string; teamId: string }

/** One statistic table: rank, player (linked to the profile), team, then the figures. Rendered on the server. */
export function Leaderboard<T extends Base>({ title, rows, cols, teamNames, note }: { title: string; rows: T[]; cols: Col<T>[]; teamNames: Record<string, string>; note?: string }) {
  return (
    <section aria-label={title} className="rounded-lg border border-chalk/10 bg-pitch-800/40">
      <h3 className="border-b border-chalk/10 px-4 py-3 text-2xl">{title}</h3>
      {rows.length === 0 ? <p className="p-4 text-chalk-mute">Nothing to show yet.</p> : (
        <Table>
          <caption className="sr-only">{title}</caption>
          <THead><tr><TH className="w-8">#</TH><TH>Player</TH>{cols.map((c) => <TH key={c.label} className={`text-right ${c.hideOnMobile ? "hidden sm:table-cell" : ""}`}>{c.label}</TH>)}</tr></THead>
          <TBody>{rows.map((r, i) => (
            <TR key={r.playerId}>
              <TD className="text-chalk-mute tabular-nums">{i + 1}</TD>
              <TD><Link href={`/players/${r.playerId}`} className="font-medium hover:text-gold">{r.name}</Link><span className="block text-xs text-chalk-mute">{teamNames[r.teamId] ?? ""}</span></TD>
              {cols.map((c) => <TD key={c.label} className={`text-right tabular-nums ${c.strong ? "font-display text-xl text-gold" : ""} ${c.hideOnMobile ? "hidden sm:table-cell" : ""}`}>{c.cell(r)}</TD>)}
            </TR>
          ))}</TBody>
        </Table>
      )}
      {note ? <p className="px-4 pb-3 text-xs text-chalk-mute">{note}</p> : null}
    </section>
  );
}
