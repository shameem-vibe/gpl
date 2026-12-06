import type { Metadata } from "next";
import { Gavel } from "lucide-react";
import { AuctionView } from "@/components/public/auction/auction-view";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { getCurrentPublicAuctionId, getPublicAuction } from "@/lib/repositories/auction-views";

export const metadata: Metadata = { title: "Auction", description: "Follow the GPL player auction live: every bid, every sale, every squad." };
export const revalidate = 10;

export default async function Page() {
  const id = await getCurrentPublicAuctionId().catch(() => null);
  const auction = id ? await getPublicAuction(id).catch(() => null) : null;
  if (!auction) {
    return (<><PageHeader title="Auction" description="The GPL player auction, live." /><div className="container py-12"><EmptyState icon={Gavel} title="No auction to show yet" description="When the organisers schedule the player auction, it will appear here and update live." /></div></>);
  }
  return <AuctionView initial={auction} />;
}
