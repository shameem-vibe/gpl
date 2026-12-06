import Link from "next/link";
import { Plus } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { listAuctions } from "@/lib/repositories/auctions";
import { listSeasons } from "@/lib/repositories/seasons";
import { formatDate } from "@/lib/utils/format";

export const metadata = { title: "Auctions" };

export default async function AuctionsPage() {
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const data = user.preview ? null : await load(async () => {
    const [auctions, seasons] = await Promise.all([listAuctions(), listSeasons()]);
    return { auctions, seasons: new Map(seasons.map((s) => [s.id, s.name])) };
  });
  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title="Auctions" description="Player auctions, one or more per season."
        actions={can(user.role, "auction:setup") && data ? <Button asChild><Link href="/admin/auctions/create"><Plus className="h-4 w-4" aria-hidden />New auction</Link></Button> : null} />
      <Card className="mt-6">
        {data === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : data.auctions.length === 0 ? <p className="p-8 text-center text-chalk-mute">No auctions yet.</p> : (
          <Table>
            <THead><tr><TH>Auction</TH><TH className="hidden md:table-cell">Season</TH><TH>When</TH><TH>Pool</TH><TH>Status</TH></tr></THead>
            <TBody>{data.auctions.map((a) => (
              <TR key={a.id}>
                <TD><Link href={`/admin/auctions/${a.id}`} className="font-medium hover:text-gold">{a.name}</Link><span className="block text-xs text-chalk-mute">{a.teams.length} teams{a.publicVisible ? " · public" : ""}</span></TD>
                <TD className="hidden text-chalk-mute md:table-cell">{data.seasons.get(a.seasonId) ?? "—"}</TD>
                <TD className="whitespace-nowrap text-chalk-mute">{a.scheduledAt ? formatDate(a.scheduledAt) : "Not scheduled"}</TD>
                <TD className="tabular-nums text-chalk-dim">{a.stats.sold}/{a.stats.total - a.stats.inactive} sold</TD>
                <TD><RunStatusBadge status={a.status} /></TD>
              </TR>
            ))}</TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
