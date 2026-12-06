import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { AuctionTabs, Money, RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { AddTeamButton, TeamRowActions } from "@/components/admin/auction/team-controls";
import { BackLink, LoadError, loadFound, PageTitle } from "@/components/admin/league/page-kit";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { isFinished, isSetupOpen, maxAllowedBid, squadCountOf } from "@/domain/auction-rules";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { getAuction, listAuctionTeams } from "@/lib/repositories/auctions";
import { listSeasonTeams, listTeams } from "@/lib/repositories/teams";

export const metadata = { title: "Auction teams" };

export default async function AuctionTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const res = user.preview ? ({ status: "error" } as const) : await loadFound(async () => {
    const auction = await getAuction(id);
    if (!auction) return null;
    const [teams, registered, all] = await Promise.all([listAuctionTeams(id), listSeasonTeams(auction.seasonId), listTeams({})]);
    return { auction, teams, registered, names: new Map(all.map((t) => [t.id, t.name])) };
  });
  if (res.status === "missing") notFound();
  const data = res.status === "ok" ? res.data : null;
  const a = data?.auction;
  const setup = can(user.role, "auction:setup");
  const inAuction = new Set(data?.teams.map((t) => t.teamId));
  const options = (data?.registered ?? []).filter((r) => !inAuction.has(r.teamId)).map((r) => ({ id: r.teamId, name: data?.names.get(r.teamId) ?? r.teamId }));
  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/admin/auctions">All auctions</BackLink>
      {!a ? <div className="mt-6"><LoadError preview={user.preview} /></div> : (
        <>
          <PageTitle title={a.name} badges={<RunStatusBadge status={a.status} />} description="Team purses and squads. Every figure is calculated on the server."
            actions={setup && isSetupOpen(a.status) ? <AddTeamButton auctionId={a.id} options={options} defaultPurse={a.rules.initialPurse} /> : null} />
          <AuctionTabs id={a.id} active="/teams" />
          <Card className="mt-6">
            {data!.teams.length === 0 ? <p className="p-8 text-center text-chalk-mute">No teams yet. Add the teams that will bid.</p> : (
              <Table>
                <THead><tr><TH>Team</TH><TH>Purse</TH><TH>Spent</TH><TH>Remaining</TH><TH>Squad</TH><TH>Max next bid</TH>{setup ? <TH><span className="sr-only">Actions</span></TH> : null}</tr></THead>
                <TBody>{data!.teams.map((t) => {
                  const count = squadCountOf(t);
                  const max = maxAllowedBid(a.rules, { remainingPurse: t.remainingPurse, squadCount: count, categoryCounts: t.categoryCounts });
                  return (
                    <TR key={t.id}>
                      <TD><span className="flex items-center gap-2.5 font-medium"><span aria-hidden className="h-3 w-1.5 rounded-sm" style={{ background: t.primaryColor }} />{t.name}</span></TD>
                      <TD><Money amount={t.initialPurse + t.adjustment} />{t.adjustment ? <span className="block text-xs text-chalk-mute">incl. {t.adjustment > 0 ? "+" : ""}{t.adjustment} adjustment</span> : null}</TD>
                      <TD><Money amount={t.spent} /></TD>
                      <TD><Money amount={t.remainingPurse} className="text-gold" /></TD>
                      <TD className="tabular-nums">{count} / {a.rules.maxSquadSize}<span className="block text-xs text-chalk-mute">{t.playersBought} bought · min {a.rules.minSquadSize}</span></TD>
                      <TD>{max === null ? <span className="text-chalk-mute">Cannot bid</span> : <Money amount={max} />}</TD>
                      {setup ? <TD><TeamRowActions auctionId={a.id} teamId={t.teamId} name={t.name} initialPurse={t.initialPurse} setupOpen={isSetupOpen(a.status)} canAdjust={!isFinished(a.status)} /></TD> : null}
                    </TR>
                  );
                })}</TBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
