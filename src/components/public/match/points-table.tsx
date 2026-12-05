import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { StandingWithTeam } from "@/lib/repositories/public-matches";

const n = "text-right tabular-nums";

/** Points table. Everything shown was calculated on the server from finalized results. */
export function PointsTable({ rows, played }: { rows: StandingWithTeam[]; played: number }) {
  return (
    <div>
      <Table>
        <caption className="sr-only">Points table</caption>
        <THead><tr><TH>#</TH><TH>Team</TH><TH className={n}>P</TH><TH className={n}>W</TH><TH className={n}>L</TH><TH className={`${n} hidden sm:table-cell`}>T</TH><TH className={`${n} hidden sm:table-cell`}>NR</TH><TH className={`${n} font-bold text-gold`}>Pts</TH><TH className={n}>NRR</TH></tr></THead>
        <TBody>
          {rows.map((r, i) => (
            <TR key={r.teamId}>
              <TD className="text-chalk-mute">{i + 1}</TD>
              <TD><span className="flex items-center gap-2.5 font-medium"><span aria-hidden className="h-4 w-1.5 rounded-sm" style={{ background: r.team?.primaryColor ?? "#D4A93C" }} />{r.team?.name ?? r.teamId}</span></TD>
              <TD className={n}>{r.played}</TD><TD className={n}>{r.won}</TD><TD className={n}>{r.lost}</TD><TD className={`${n} hidden sm:table-cell`}>{r.tied}</TD><TD className={`${n} hidden sm:table-cell`}>{r.noResult}</TD>
              <TD className={`${n} font-display text-xl text-gold`}>{r.points}</TD>
              <TD className={n}>{r.nrr > 0 ? "+" : ""}{r.nrr.toFixed(3)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <p className="mt-2 text-xs text-chalk-mute">{played === 0 ? "No results yet. The table fills in as matches are finalized." : "Based on finalized league results. P played, W won, L lost, T tied, NR no result, NRR net run rate."}</p>
    </div>
  );
}
