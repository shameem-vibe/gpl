import { getSiteSettings } from "@/lib/repositories/settings";
import { followLinesOf } from "@/lib/utils/follow-lines";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { AuctionTabs, RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { LiveRoom } from "@/components/admin/auction/live-room";
import { BackLink, LoadError, loadFound, PageTitle } from "@/components/admin/league/page-kit";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { getAdminState } from "@/lib/repositories/auction-views";

export const metadata = { title: "Auction room" };
export const dynamic = "force-dynamic";

export default async function AuctionRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const res = user.preview ? ({ status: "error" } as const) : await loadFound(() => getAdminState(id));
  if (res.status === "missing") notFound();
  const state = res.status === "ok" ? res.data : null;
  // Footer lines for the sold poster. If settings cannot be read the poster simply has no follow line.
  const followLines = state ? followLinesOf(await getSiteSettings().catch(() => ({ followMessage: "", facebookUrl: "", youtubeUrl: "", instagramUrl: "", whatsappUrl: "" }))) : [];
  return (
    <div className="mx-auto max-w-7xl">
      <BackLink href={`/admin/auctions/${id}`}>Auction overview</BackLink>
      {!state ? <div className="mt-6"><LoadError preview={user.preview} /></div> : (
        <>
          <PageTitle title={state.auction.name} badges={<RunStatusBadge status={state.auction.status} />} description="Auction room. Bids, sales and budgets are all checked on the server." />
          <AuctionTabs id={id} active="/live" />
          <div className="mt-6"><LiveRoom initial={JSON.parse(JSON.stringify(state))} canOperate={can(user.role, "auction:manage")} canBid={can(user.role, "auction:bid")} followLines={followLines} /></div>
        </>
      )}
    </div>
  );
}
