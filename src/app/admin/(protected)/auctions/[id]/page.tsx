import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { StatusControls } from "@/components/admin/auction/auction-controls";
import { AuctionTabs, Money, RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { BackLink, LoadError, loadFound, PageTitle } from "@/components/admin/league/page-kit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { readinessIssues } from "@/domain/auction-rules";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { CATEGORY_LABELS } from "@/lib/constants/auction";
import { getAuction, listAuctionTeams } from "@/lib/repositories/auctions";
import { getSeason } from "@/lib/repositories/seasons";
import { formatDate, formatTime } from "@/lib/utils/format";

export const metadata = { title: "Auction" };

export default async function AuctionOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const res = user.preview ? ({ status: "error" } as const) : await loadFound(async () => {
    const auction = await getAuction(id);
    return auction ? { auction, season: await getSeason(auction.seasonId), teams: await listAuctionTeams(id) } : null;
  });
  if (res.status === "missing") notFound();
  const data = res.status === "ok" ? res.data : null;
  const a = data?.auction;
  const setup = can(user.role, "auction:setup");
  const issues = a ? readinessIssues({ rules: a.rules, teamCount: a.teams.length, poolCount: a.stats.open, teams: data!.teams, scheduledAt: a.scheduledAt }) : [];
  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/admin/auctions">All auctions</BackLink>
      {!a ? <div className="mt-6"><LoadError preview={user.preview} /></div> : (
        <>
          <PageTitle title={a.name} badges={<RunStatusBadge status={a.status} />}
            description={`${data!.season?.name ?? "Season"} · ${a.venue || "Venue not set"} · ${a.scheduledAt ? `${formatDate(a.scheduledAt)}, ${formatTime(a.scheduledAt)}` : "Date not set"}`}
            actions={setup && !["completed", "cancelled"].includes(a.status) ? <Button asChild variant="outline"><Link href={`/admin/auctions/${a.id}/settings`}><Pencil className="h-4 w-4" aria-hidden />Edit settings</Link></Button> : null} />
          <AuctionTabs id={a.id} active="" />
          <PublicVisibility a={a} />
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <Card>
              <CardHeader><CardTitle>Progress</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {[["In pool", a.stats.total], ["Sold", a.stats.sold], ["Unsold", a.stats.unsold], ["Still to go", a.stats.open]].map(([l, v]) => (
                    <div key={l as string}><dt className="text-sm text-chalk-mute">{l}</dt><dd className="font-display text-4xl tabular-nums text-gold">{v}</dd></div>
                  ))}
                </dl>
                {a.status === "draft" || a.status === "scheduled" ? (
                  issues.length ? <Alert variant="info" className="mt-6"><p className="font-medium">Before this auction can be marked ready:</p><ul className="mt-1 list-disc pl-5">{issues.map((i) => <li key={i}>{i}</li>)}</ul></Alert> : <Alert variant="success" className="mt-6">Teams and players are in place. This auction can be marked ready.</Alert>
                ) : null}
                {setup ? <div className="mt-6"><StatusControls id={a.id} status={a.status} /></div> : null}
                {(a.status === "ready" || a.status === "live" || a.status === "paused") ? <p className="mt-4 text-sm text-chalk-mute">{a.status === "ready" ? "Start the auction from the auction room." : "The auction is running. Open the auction room to continue."}</p> : null}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Rules</CardTitle></CardHeader>
              <CardContent>
                <dl className="space-y-2 text-sm">
                  {[["Purse per team", <Money key="p" amount={a.rules.initialPurse} />], ["Minimum bid increment", <Money key="i" amount={a.rules.minBidIncrement} />], ["Minimum base price", <Money key="b" amount={a.rules.minBasePrice} />],
                    ["Squad size", `${a.rules.minSquadSize} to ${a.rules.maxSquadSize}`], ["Unsold players may return", a.rules.allowUnsoldReentry ? "Yes" : "No"],
                    ["Categories", a.rules.allowedCategories.map((c) => CATEGORY_LABELS[c]).join(", ")], ["Public", a.publicVisible ? (a.showPublicPurses ? "Yes, with purses" : "Yes, purses hidden") : "No"],
                  ].map(([l, v]) => <div key={l as string} className="flex justify-between gap-4 border-b border-chalk/10 pb-2"><dt className="text-chalk-mute">{l}</dt><dd className="text-right">{v}</dd></div>)}
                </dl>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

/** Tells the organiser plainly whether visitors can see this auction, and what to change if they cannot. */
function PublicVisibility({ a }: { a: { publicVisible: boolean; status: string; id: string } }) {
  const shown = a.publicVisible && ["scheduled", "ready", "live", "paused", "completed"].includes(a.status);
  if (shown) return <Alert variant="success" className="mt-6">This auction is visible to the public at <Link href={`/auction/${a.id}`} className="underline">/auction/{a.id}</Link>.</Alert>;
  const why = !a.publicVisible ? "it is not set to public. Turn on \u201cShow this auction on the public site\u201d in Edit settings." : a.status === "cancelled" ? "it is cancelled." : "it is still a draft. It appears once you mark it scheduled or ready.";
  return <Alert variant="info" className="mt-6">Visitors cannot see this auction yet because {why}</Alert>;
}
