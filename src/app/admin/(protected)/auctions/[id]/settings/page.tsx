import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { AuctionForm } from "@/components/admin/auction/auction-form";
import { BackLink, LoadError, loadFound, PageTitle } from "@/components/admin/league/page-kit";
import { requirePagePermission } from "@/lib/auth/guard";
import { isFinished } from "@/domain/auction-rules";
import { getAuction } from "@/lib/repositories/auctions";
import { listSeasons } from "@/lib/repositories/seasons";
import { listTournaments } from "@/lib/repositories/tournaments";

export const metadata = { title: "Auction settings" };

export default async function AuctionSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, allowed } = await requirePagePermission("auction:setup");
  if (!allowed) return <AccessDenied />;
  const res = user.preview ? ({ status: "error" } as const) : await loadFound(async () => {
    const auction = await getAuction(id);
    return auction ? { auction, seasons: await listSeasons(), tournaments: await listTournaments({}) } : null;
  });
  if (res.status === "missing") notFound();
  const data = res.status === "ok" ? res.data : null;
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href={`/admin/auctions/${id}`}>Back to auction</BackLink>
      <PageTitle title="Auction settings" />
      {!data?.auction ? <div className="mt-6"><LoadError preview={user.preview} /></div> : isFinished(data.auction.status) ? <p className="mt-6 text-chalk-mute">A completed or cancelled auction can no longer be edited.</p> : (
        <AuctionForm auction={data.auction} seasons={data.seasons.map((s) => ({ id: s.id, name: s.name }))} tournaments={data.tournaments.map((t) => ({ id: t.id, name: t.name, seasonId: t.seasonId }))} />
      )}
    </div>
  );
}
