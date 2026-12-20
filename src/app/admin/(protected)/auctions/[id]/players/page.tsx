import { SoldPosterButton } from "@/components/admin/auction/sold-poster-button";
import { buildSoldPoster } from "@/domain/sold-poster";
import { PLAYING_ROLE_BN } from "@/lib/constants/registration-bn";
import { getSiteSettings } from "@/lib/repositories/settings";
import { followLinesOf } from "@/lib/utils/follow-lines";
import { CategoryBadge } from "@/components/shared/category-badge";
import { listPlayerCategories } from "@/lib/repositories/player-categories";
import { notFound } from "next/navigation";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { AuctionTabs, LotStatusBadge, Money, RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { AddPlayersButton, PoolRowActions } from "@/components/admin/auction/pool-controls";
import { BackLink, FilterBar, LoadError, loadFound, PageTitle } from "@/components/admin/league/page-kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { isRunning, isSetupOpen } from "@/domain/auction-rules";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { CATEGORY_LABELS, LOT_STATUS_LABELS } from "@/lib/constants/auction";
import { getAuction, getNotes, listAuctionPlayers } from "@/lib/repositories/auctions";
import { poolListQuerySchema } from "@/lib/validation/auction";
import { AUCTION_CATEGORIES, LOT_STATUSES } from "@/types/auction";

export const metadata = { title: "Auction player pool" };

export default async function AuctionPoolPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const parsed = poolListQuerySchema.safeParse(Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, v || undefined])));
  const f = parsed.success ? parsed.data : {};
  const setup = can(user.role, "auction:setup");
  const res = user.preview ? ({ status: "error" } as const) : await loadFound(async () => {
    const auction = await getAuction(id);
    if (!auction) return null;
    const players = await listAuctionPlayers(id);
    return { auction, players, notes: await getNotes(players.map((p) => p.id)), priceCategories: await listPlayerCategories(), followLines: followLinesOf(await getSiteSettings()) };
  });
  if (res.status === "missing") notFound();
  const data = res.status === "ok" ? res.data : null;
  const a = data?.auction;
  const q = (f.q ?? "").toLowerCase();
  const rows = (data?.players ?? []).filter((p) => (!q || p.name.toLowerCase().includes(q)) && (!f.status || p.status === f.status) && (!f.category || p.category === f.category) && (!f.pc || p.priceCategoryId === f.pc));
  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/admin/auctions">All auctions</BackLink>
      {!a ? <div className="mt-6"><LoadError preview={user.preview} /></div> : (
        <>
          <PageTitle title={a.name} badges={<RunStatusBadge status={a.status} />} description="Players who will go under the hammer. Only names, roles and base prices are shown publicly; notes and contact details never leave the admin area."
            actions={setup && isSetupOpen(a.status) ? <AddPlayersButton auctionId={a.id} categories={a.rules.allowedCategories} priceCategories={data!.priceCategories} /> : null} />
          <AuctionTabs id={a.id} active="/players" />
          <FilterBar>
            <Input name="q" defaultValue={f.q ?? ""} placeholder="Search players" aria-label="Search players" className="w-52" />
            <Select name="status" defaultValue={f.status ?? ""} aria-label="Status" className="w-40"><option value="">All statuses</option>{LOT_STATUSES.map((s) => <option key={s} value={s}>{LOT_STATUS_LABELS[s]}</option>)}</Select>
            <Select name="category" defaultValue={f.category ?? ""} aria-label="Category" className="w-40"><option value="">All categories</option>{AUCTION_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
            {data!.priceCategories.length ? <Select name="pc" defaultValue={f.pc ?? ""} aria-label="Price category" className="w-44"><option value="">All price categories</option>{data!.priceCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select> : null}
            <Button type="submit" variant="outline" size="icon" aria-label="Apply filters"><Search className="h-4 w-4" /></Button>
          </FilterBar>
          <Card className="mt-6">
            {rows.length === 0 ? <p className="p-8 text-center text-chalk-mute">{data!.players.length ? "No players match your filters." : "The pool is empty. Add approved players to get started."}</p> : (
              <Table>
                <THead><tr><TH>#</TH><TH>Player</TH><TH>Category</TH><TH>Price category</TH><TH>Base</TH><TH>Status</TH><TH>Result</TH>{setup ? <TH><span className="sr-only">Actions</span></TH> : null}</tr></THead>
                <TBody>{rows.map((p) => (
                  <TR key={p.id}>
                    <TD className="tabular-nums text-chalk-mute">{p.order}</TD>
                    <TD><span className="font-medium">{p.name}</span>{p.priority ? <span className="ml-2 text-xs text-gold">Priority</span> : null}<span className="block text-xs text-chalk-mute">{p.village}{data!.notes.get(p.id) ? ` · ${data!.notes.get(p.id)}` : ""}</span></TD>
                    <TD className="text-chalk-dim">{CATEGORY_LABELS[p.category]}</TD>
                    <TD>{p.priceCategoryName ? <CategoryBadge name={p.priceCategoryName} color={data!.priceCategories.find((c) => c.id === p.priceCategoryId)?.color} /> : <span className="text-chalk-mute">—</span>}</TD>
                    <TD><Money amount={p.basePrice} /></TD>
                    <TD><LotStatusBadge status={p.status} />{p.reentries ? <span className="block text-xs text-chalk-mute">returned {p.reentries}×</span> : null}</TD>
                    <TD className="text-chalk-dim">{p.status === "sold" ? <><Money amount={p.soldPrice} className="text-gold" /><span className="block text-xs text-chalk-mute">{a.teams.find((t) => t.teamId === p.soldToTeamId)?.name}</span>{(() => { const poster = buildSoldPoster(p, a.teams, a.name, PLAYING_ROLE_BN[p.role] ?? p.role); return poster ? <SoldPosterButton className="mt-2" data={poster} followLines={data!.followLines} /> : null; })()}</> : "—"}</TD>
                    {setup ? <TD><PoolRowActions auctionId={a.id} setupOpen={isSetupOpen(a.status)} running={isRunning(a.status)} priceCategories={data!.priceCategories} p={{ playerId: p.playerId, name: p.name, category: p.category, priceCategoryId: p.priceCategoryId ?? null, basePrice: p.basePrice, order: p.order, priority: p.priority, status: p.status, notes: data!.notes.get(p.id) ?? "" }} /></TD> : null}
                  </TR>
                ))}</TBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
