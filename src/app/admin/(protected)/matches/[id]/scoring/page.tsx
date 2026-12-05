import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { BackLink, LoadError, load } from "@/components/admin/league/page-kit";
import { ScoringConsole } from "@/components/admin/scoring/scoring-console";
import { Alert } from "@/components/ui/alert";
import { isInPlay } from "@/domain/match-rules";
import { can } from "@/domain/permissions";
import { versusLabel } from "@/domain/scoring/labels";
import { requirePagePermission } from "@/lib/auth/guard";
import { getMatch, getMatchPrivate, getScorecard } from "@/lib/repositories/matches";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Scoring console" };
export const dynamic = "force-dynamic";

/**
 * The console is only for the match's assigned scorer (or a Super Admin). The same rule is enforced by the API on every ball;
 * this page check just keeps everyone else out of the screen.
 */
export default async function ScoringPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("scoring:write");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-3xl"><LoadError preview /></div>;
  const data = await load(async () => {
    const match = await getMatch(id.data!);
    if (!match) return "missing" as const;
    const [priv, state] = await Promise.all([getMatchPrivate(match.id), getScorecard(match.id)]);
    return { match, priv, state };
  });
  if (data === null) return <div className="mx-auto max-w-3xl"><LoadError /></div>;
  if (data === "missing") notFound();
  const { match, priv, state } = data;
  if (!can(user.role, "scoring:write") || (user.role !== "superAdmin" && priv.scorerUid !== user.uid)) return <AccessDenied />;
  if (match.finalized || !isInPlay(match.status) || !state) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <BackLink href={`/admin/matches/${match.id}`}>Match</BackLink>
        <Alert variant="info">{match.finalized ? "This match is finalized. An administrator must reopen it before scores can change." : "This match is not in play. Start it from the match page when the playing XI and toss are set."}</Alert>
      </div>
    );
  }
  if (!match.battingFirstTeamId) redirect(`/admin/matches/${match.id}`);
  return (
    <div>
      <BackLink href={`/admin/matches/${match.id}`}>{versusLabel(match)}</BackLink>
      <div className="mt-4"><ScoringConsole match={match} initial={state} /></div>
    </div>
  );
}
