import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuctionView } from "@/components/public/auction/auction-view";
import { getPublicAuction } from "@/lib/repositories/auction-views";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 10;
type P = { params: Promise<{ id: string }> };

async function load(p: P) {
  const id = idSchema.safeParse((await p.params).id);
  return id.success ? getPublicAuction(id.data).catch(() => null) : null;
}
export async function generateMetadata(p: P): Promise<Metadata> {
  const a = await load(p);
  return a ? { title: a.name, description: `${a.name}: live bids, sold players and team squads.` } : { title: "Auction" };
}
export default async function Page(p: P) {
  const a = await load(p);
  if (!a) notFound();
  return <AuctionView initial={a} />;
}
