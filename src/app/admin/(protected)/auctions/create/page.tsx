import { AccessDenied } from "@/components/admin/access-denied";
import { AuctionForm } from "@/components/admin/auction/auction-form";
import { BackLink, LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { requirePagePermission } from "@/lib/auth/guard";
import { listSeasons } from "@/lib/repositories/seasons";
import { listTournaments } from "@/lib/repositories/tournaments";

export const metadata = { title: "New auction" };

export default async function CreateAuctionPage() {
  const { user, allowed } = await requirePagePermission("auction:setup");
  if (!allowed) return <AccessDenied />;
  const data = user.preview ? null : await load(async () => ({ seasons: (await listSeasons()).filter((s) => s.status !== "completed" && s.status !== "archived"), tournaments: await listTournaments({}) }));
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href="/admin/auctions">All auctions</BackLink>
      <PageTitle title="New auction" description="The auction starts as a draft. Add teams and players, then mark it ready." />
      {data === null ? <div className="mt-6"><LoadError preview={user.preview} /></div> : data.seasons.length === 0 ? <p className="mt-6 text-chalk-mute">Create an open season first.</p> : (
        <AuctionForm seasons={data.seasons.map((s) => ({ id: s.id, name: s.name }))} tournaments={data.tournaments.map((t) => ({ id: t.id, name: t.name, seasonId: t.seasonId }))} />
      )}
    </div>
  );
}
