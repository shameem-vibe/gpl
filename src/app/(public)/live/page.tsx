import type { Metadata } from "next";
import Link from "next/link";
import { Radio } from "lucide-react";
import { AutoRefresh } from "@/components/public/match/auto-refresh";
import { MatchCard } from "@/components/public/match/match-card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { getPublicLiveMatches } from "@/lib/repositories/public-matches";

export const revalidate = 15;
export const metadata: Metadata = { title: "Live score", description: "Every GPL match in play right now." };

export default async function LivePage() {
  const live = await getPublicLiveMatches();
  return (
    <>
      <PageHeader title="Live score" description="Every match in play right now. Open one for ball-by-ball commentary and the full scorecard." />
      <div className="container py-10">
        {live.length ? (
          <>
            <AutoRefresh seconds={20} />
            <div className="grid gap-4 md:grid-cols-2">{live.map((x) => <MatchCard key={x.match.id} item={x} />)}</div>
            <p className="mt-4 text-sm text-chalk-mute">This list refreshes every few seconds. Open a match for instant updates.</p>
          </>
        ) : <EmptyState icon={Radio} title="No match is live right now" description="When a match starts, its score and commentary appear here." action={<Button asChild variant="outline"><Link href="/matches">See upcoming matches</Link></Button>} />}
      </div>
    </>
  );
}
