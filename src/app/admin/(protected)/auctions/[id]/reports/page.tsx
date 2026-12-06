import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { AuctionTabs, LotStatusBadge, Money, RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { BackLink, LoadError, loadFound, PageTitle } from "@/components/admin/league/page-kit";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/auth/guard";
import { CATEGORY_LABELS } from "@/lib/constants/auction";
import { getReportData } from "@/lib/repositories/auction-views";
import { listEvents } from "@/lib/repositories/auctions";
import { formatDate, formatTime } from "@/lib/utils/format";

export const metadata = { title: "Auction reports" };
export const dynamic = "force-dynamic";
const EXPORTS = [["results", "Results"], ["teams", "Team summary"], ["unsold", "Unsold players"], ["bids", "All bids"], ["activity", "Activity log"]] as const;

export default async function AuctionReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const res = user.preview ? ({ status: "error" } as const) : await loadFound(async () => {
    const d = await getReportData(id);
    return d ? { ...d, events: await listEvents(id, 25) } : null;
  });
  if (res.status === "missing") notFound();
  const data = res.status === "ok" ? res.data : null;
  const names = new Map((data?.teams ?? []).map((t) => [t.teamId, t.name]));
  const r = data?.report;
  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/admin/auctions">All auctions</BackLink>
      {!data || !r ? <div className="mt-6"><LoadError preview={user.preview} /></div> : (
        <>
          <PageTitle title={data.auction.name} badges={<RunStatusBadge status={data.auction.status} />} description="Everything here is calculated from the auction records. CSV files open in Excel and Google Sheets."
            actions={EXPORTS.map(([k, l]) => <Button key={k} asChild variant="outline" size="sm"><a href={`/api/admin/auctions/${id}/export?report=${k}`}><Download className="h-4 w-4" aria-hidden />{l}</a></Button>)} />
          <AuctionTabs id={id} active="/reports" />
          <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
            {[["Sold", r.totals.sold], ["Unsold", r.totals.unsold], ["Still to go", r.totals.open], ["Total spent", <Money key="s" amount={r.totals.spent} />], ["Highest price", <Money key="h" amount={r.totals.highest} />]].map(([l, v]) => (
              <div key={l as string} className="rounded-lg border border-chalk/10 bg-pitch-800/50 p-4"><dt className="text-sm text-chalk-mute">{l}</dt><dd className="font-display text-3xl tabular-nums text-gold">{v}</dd></div>))}
          </dl>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card className="lg:col-span-2"><CardHeader><CardTitle>Team summary</CardTitle></CardHeader><CardContent className="px-0">
              <Table><THead><tr><TH>Team</TH><TH>Spent</TH><TH>Remaining</TH><TH>Bought</TH><TH>Squad</TH><TH>Average price</TH></tr></THead>
                <TBody>{r.teams.map((t) => <TR key={t.teamId}><TD className="font-medium">{t.name}</TD><TD><Money amount={t.spent} /></TD><TD><Money amount={t.remainingPurse} className="text-gold" /></TD><TD className="tabular-nums">{t.playersBought}</TD><TD className="tabular-nums">{t.squadSize}</TD><TD><Money amount={t.averagePrice} /></TD></TR>)}</TBody></Table>
            </CardContent></Card>
            <Card><CardHeader><CardTitle>Highest-priced players</CardTitle></CardHeader><CardContent className="px-0">
              {r.topPriced.length ? <Table><THead><tr><TH>Player</TH><TH>Team</TH><TH>Price</TH></tr></THead><TBody>{r.topPriced.map((p) => <TR key={p.id}><TD>{p.name}</TD><TD className="text-chalk-dim">{names.get(p.soldToTeamId ?? "")}</TD><TD><Money amount={p.soldPrice} className="text-gold" /></TD></TR>)}</TBody></Table> : <p className="px-5 text-chalk-mute">No sales yet.</p>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle>By category</CardTitle></CardHeader><CardContent className="px-0">
              {r.categories.length ? <Table><THead><tr><TH>Category</TH><TH>Pool</TH><TH>Sold</TH><TH>Unsold</TH><TH>Spent</TH></tr></THead><TBody>{r.categories.map((c) => <TR key={c.category}><TD>{CATEGORY_LABELS[c.category]}</TD><TD className="tabular-nums">{c.total}</TD><TD className="tabular-nums">{c.sold}</TD><TD className="tabular-nums">{c.unsold}</TD><TD><Money amount={c.spent} /></TD></TR>)}</TBody></Table> : <p className="px-5 text-chalk-mute">The pool is empty.</p>}
            </CardContent></Card>
            <Card className="lg:col-span-2"><CardHeader><CardTitle>Sold players in purchase order</CardTitle></CardHeader><CardContent className="px-0">
              {r.soldInOrder.length ? <Table><THead><tr><TH>#</TH><TH>Player</TH><TH>Team</TH><TH>Base</TH><TH>Final</TH><TH>Bids</TH></tr></THead><TBody>{r.soldInOrder.map((p) => <TR key={p.id}><TD className="tabular-nums text-chalk-mute">{p.soldSeq}</TD><TD className="font-medium">{p.name}</TD><TD>{names.get(p.soldToTeamId ?? "")}</TD><TD><Money amount={p.basePrice} /></TD><TD><Money amount={p.soldPrice} className="text-gold" /></TD><TD className="tabular-nums">{p.bidCount}</TD></TR>)}</TBody></Table> : <p className="px-5 text-chalk-mute">Nothing has been sold yet.</p>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle>Unsold players</CardTitle></CardHeader><CardContent className="px-0">
              {r.unsold.length ? <Table><THead><tr><TH>Player</TH><TH>Base</TH><TH>Status</TH></tr></THead><TBody>{r.unsold.map((p) => <TR key={p.id}><TD>{p.name}</TD><TD><Money amount={p.basePrice} /></TD><TD><LotStatusBadge status={p.status} /></TD></TR>)}</TBody></Table> : <p className="px-5 text-chalk-mute">No unsold players.</p>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle>Recent activity</CardTitle></CardHeader><CardContent>
              <ul className="space-y-1.5 text-sm">{data.events.length ? data.events.map((e) => <li key={e.id} className="flex justify-between gap-3"><span className="text-chalk-dim">{e.type.replace("_", " ")}{e.teamId ? ` · ${names.get(e.teamId) ?? ""}` : ""}{e.amount !== null ? ` · ৳${e.amount.toLocaleString("en-IN")}` : ""}</span><span className="text-chalk-mute">{e.at ? `${formatDate(e.at)} ${formatTime(e.at)}` : ""}</span></li>) : <li className="text-chalk-mute">Nothing yet.</li>}</ul>
            </CardContent></Card>
          </div>
        </>
      )}
    </div>
  );
}
