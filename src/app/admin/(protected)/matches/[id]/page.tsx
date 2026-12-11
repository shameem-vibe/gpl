import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, CircleDashed, ExternalLink, Radio } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { BackLink, DefList, LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { FinalizeButtons, LineupEditor, MatchEditDialog, ReasonButton, StartMatchButton, TossForm } from "@/components/admin/matches/match-controls";
import { AwardsCard } from "@/components/admin/matches/awards-card";
import { MatchReportCard } from "@/components/admin/matches/match-report-card";
import { MatchStatusBadge, teamName, versus } from "@/components/admin/matches/match-bits";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildMatchSummary } from "@/domain/match-report";
import { checkReadiness, isBeforeStart, isInPlay } from "@/domain/match-rules";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { getTeamSquadOptions, listScorerOptions } from "@/lib/repositories/match-admin";
import { suggestAwards } from "@/domain/scoring/performance";
import { contentRef, toNews } from "@/lib/repositories/content";
import { getSiteSettings } from "@/lib/repositories/settings";
import { matchNewsId } from "@/lib/services/match-news";
import { followLinesOf } from "@/lib/utils/follow-lines";
import { getMatch, getMatchPrivate, getPlayerStatsForMatch } from "@/lib/repositories/matches";
import { getTeamsByIds } from "@/lib/repositories/teams";
import { getTournament } from "@/lib/repositories/tournaments";
import { formatDate, formatTime } from "@/lib/utils/format";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Match" };
export const dynamic = "force-dynamic";

export default async function MatchAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-6xl"><LoadError preview /></div>;
  const data = await load(async () => {
    const match = await getMatch(id.data!);
    if (!match) return "missing" as const;
    const [priv, tournament, scorers] = await Promise.all([getMatchPrivate(match.id), getTournament(match.tournamentId), can(user.role, "matches:manage") ? listScorerOptions() : Promise.resolve([])]);
    const teams = tournament ? await getTeamsByIds(tournament.participatingTeamIds) : [];
    const squads = isBeforeStart(match.status) && can(user.role, "matches:manage")
      ? await Promise.all([match.teamAId, match.teamBId].map((t) => getTeamSquadOptions(match.seasonId, t))) : [[], []];
    const playerStats = match.finalized && match.result && match.result.type !== "no_result" && match.result.type !== "abandoned" ? await getPlayerStatsForMatch(match) : [];
    const reportable = match.finalized && Boolean(match.result);
    const [settings, news] = reportable ? await Promise.all([getSiteSettings(), contentRef("news", matchNewsId(match.id)).get()]) : [null, null];
    const summary = reportable ? buildMatchSummary(match, tournament?.name ?? "", playerStats, Object.fromEntries(teams.map((t) => [t.id, t.primaryColor]))) : null;
    const report = summary && settings ? { summary, followLines: followLinesOf(settings), existing: (news ? toNews(news)?.status ?? null : null) } : null;
    return { match, priv, tournament, teams, scorers, squads, playerStats, report };
  });
  if (data === null) return <div className="mx-auto max-w-6xl"><LoadError /></div>;
  if (data === "missing") notFound();
  const { match: m, priv, tournament, teams, scorers, squads, playerStats, report } = data;
  const canManage = can(user.role, "matches:manage");
  const assigned = priv.scorerUid === user.uid || user.role === "superAdmin";
  // A scorer who is not assigned to this match has no business here beyond reading what the public sees.
  if (user.role === "scorer" && !assigned) return <AccessDenied />;
  const canScore = can(user.role, "scoring:write") && assigned && isInPlay(m.status) && !m.finalized;
  const readiness = checkReadiness(m);
  const before = isBeforeStart(m.status);
  const teamOptions = teams.map((t) => ({ id: t.id, name: t.name }));
  const matchTeams = [m.teamAId, m.teamBId].map((t) => ({ id: t, name: teamName(m, t) }));
  const phaseDone = m.live?.phase === "ended" || m.live?.phase === "awaiting_super_over";

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/admin/matches">Matches</BackLink>
      <div className="mt-3">
        <PageTitle title={versus(m)} description={`Match ${m.matchNumber}${m.stage ? ` · ${m.stage}` : ""} · ${tournament?.name ?? m.tournamentId} · ${formatDate(m.startsAt)}, ${formatTime(m.startsAt)} · ${m.venue}`}
          badges={<><MatchStatusBadge status={m.status} />{m.published ? <Badge variant="neutral">Published</Badge> : <Badge variant="sample">Draft</Badge>}{m.finalized ? <Badge variant="win">Finalized</Badge> : null}</>}
          actions={<>
            {canScore ? <Button asChild><Link href={`/admin/matches/${m.id}/scoring`}><Radio className="h-4 w-4" aria-hidden />Open scoring console</Link></Button> : null}
            {m.published ? <Button asChild variant="outline"><Link href={`/matches/${m.id}`}><ExternalLink className="h-4 w-4" aria-hidden />Public page</Link></Button> : null}
            {canManage && !m.finalized && m.status !== "cancelled" ? <MatchEditDialog match={{ ...m, scorerUid: priv.scorerUid, notes: priv.notes }} tournaments={tournament ? [{ id: tournament.id, name: tournament.name, seasonName: "", oversPerInnings: tournament.oversPerInnings, teamIds: tournament.participatingTeamIds, venues: tournament.venues.map((v) => v.name) }] : []} teams={teamOptions} scorers={scorers} /> : null}
          </>} />
      </div>

      {m.live && m.status !== "scheduled" ? (
        <Card className="mt-6"><CardContent className="grid gap-3 p-5 sm:grid-cols-2">
          {m.live.innings.length === 0 ? <p className="text-chalk-mute sm:col-span-2">Play has not started. The scorer opens the scoring console to begin the first innings.</p> : m.live.innings.map((i, k) => (
            <p key={k} className="flex items-baseline justify-between gap-3"><span>{teamName(m, i.teamId)}{i.isSuperOver ? " (super over)" : ""}</span><span className="font-display text-3xl tabular-nums text-gold">{i.runs}/{i.wickets}<span className="ml-2 text-base text-chalk-dim">({Math.floor(i.legalBalls / 6)}.{i.legalBalls % 6})</span></span></p>
          ))}
          {m.live.provisionalResult ? <p className="sm:col-span-2 text-chalk-dim">{m.finalized ? "Result" : "Provisional result"}: <strong className="text-chalk">{m.live.provisionalResult}</strong></p> : null}
        </CardContent></Card>
      ) : null}

      {before && canManage ? (
        <Card className="mt-6">
          <CardHeader><CardTitle>Ready to start?</CardTitle></CardHeader>
          <CardContent>
            {readiness.ready ? <p className="flex items-center gap-2 text-win"><CheckCircle2 className="h-5 w-5" aria-hidden />Everything is in place.</p> : (
              <ul className="space-y-2">{readiness.missing.map((x) => <li key={x} className="flex items-start gap-2 text-chalk-dim"><CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-chalk-mute" aria-hidden />{x.replace(m.teamAId, teamName(m, m.teamAId)).replace(m.teamBId, teamName(m, m.teamBId))}</li>)}</ul>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <StartMatchButton matchId={m.id} ready={readiness.ready} />
              {m.status === "scheduled" ? <ReasonButton label="Postpone" title="Postpone this match" description="Postponed matches can be rescheduled later by editing the date." url={`/api/admin/matches/${m.id}/status`} body={{ action: "postpone" }} confirm="Postpone" /> : null}
              <ReasonButton label="Cancel match" title="Cancel this match" description="A cancelled match is closed and gives no points." url={`/api/admin/matches/${m.id}/status`} body={{ action: "cancel" }} confirm="Cancel match" danger />
              {m.status === "scheduled" ? <ReasonButton label="Abandon" title="Abandon this match" description="Both teams receive the no-result points. This cannot be undone." url={`/api/admin/matches/${m.id}/status`} body={{ action: "abandon" }} confirm="Abandon match" danger /> : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {isInPlay(m.status) && canManage ? (
        <Card className="mt-6">
          <CardHeader><CardTitle>Finish the match</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {phaseDone ? <p className="text-chalk-dim">Both innings are complete. {m.live?.provisionalResult ? <>The scorecard says: <strong className="text-chalk">{m.live.provisionalResult}</strong>.</> : null}</p> : <p className="text-chalk-mute">Finalizing becomes available when both innings are complete. If play cannot continue, declare no result or abandon the match.</p>}
            <FinalizeButtons matchId={m.id} canFinish={Boolean(m.live?.provisionalResult) && !(m.live?.phase === "awaiting_super_over")} provisional={m.live?.provisionalResult ?? null} />
            <ReasonButton label="Abandon match" title="Abandon this match" description="Both teams receive the no-result points and the match is closed." url={`/api/admin/matches/${m.id}/status`} body={{ action: "abandon" }} confirm="Abandon match" danger />
          </CardContent>
        </Card>
      ) : null}

      {m.finalized && m.status === "completed" ? (
        <Card className="mt-6">
          <CardHeader><CardTitle>Result</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-2xl">{m.result?.text}</p>
            {m.result ? <p className="text-sm text-chalk-mute">Points: {Object.entries(m.result.points).map(([t, p]) => `${teamName(m, t)} ${p}`).join(", ")}</p> : null}
            <p className="text-sm text-chalk-mute">The scorecard is protected. To correct it, an Admin or Super Admin must reopen the match; the change is recorded in the audit log.</p>
            {can(user.role, "scoring:correct") ? <ReasonButton label="Reopen for correction" title="Reopen this match" description="The result is removed and the match returns to scoring. Points and the table update when it is finalized again." url={`/api/admin/matches/${m.id}/reopen`} confirm="Reopen" minLength={5} danger /> : null}
          </CardContent>
        </Card>
      ) : null}
      {m.finalized && m.status === "completed" && m.result && m.result.type !== "no_result" && m.result.type !== "abandoned" ? (
        <AwardsCard matchId={m.id} canEdit={canManage}
          groups={[m.teamAId, m.teamBId].map((t) => ({ teamId: t, teamName: teamName(m, t), players: [...(m.lineups[t]?.xi ?? []), ...(m.lineups[t]?.reserves ?? [])].map((p) => ({ id: p.id, name: p.name })) }))}
          current={{ manOfTheMatchId: m.awards?.manOfTheMatch?.playerId ?? null, mvpId: m.awards?.mvp?.playerId ?? null, note: m.awards?.note ?? "" }}
          suggestion={suggestAwards(playerStats, m.result.winnerTeamId)}
          performers={playerStats.filter((p) => p.points !== 0).slice(0, 5).map((p) => ({
            playerId: p.playerId, name: p.name, teamName: teamName(m, p.teamId), points: p.points,
            summary: [p.bat ? `${p.bat.runs}${p.bat.out ? "" : "*"} (${p.bat.balls})` : "", p.bowl && p.bowl.legalBalls ? `${p.bowl.wickets}/${p.bowl.runs}` : "", p.catches ? `${p.catches} ct` : "", p.stumpings ? `${p.stumpings} st` : "", p.runOuts ? `${p.runOuts} ro` : ""].filter(Boolean).join(", "),
          }))} />
      ) : null}
      {report ? <MatchReportCard matchId={m.id} summary={report.summary} followLines={report.followLines} existing={report.existing} canPost={can(user.role, "content:manage")} /> : null}
      {m.status === "abandoned" || m.status === "cancelled" || m.status === "postponed" ? <Alert className="mt-6" variant="info">This match is {m.status}{m.statusReason ? `: ${m.statusReason}` : ""}.</Alert> : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Toss</CardTitle></CardHeader>
          <CardContent>
            {before && canManage ? <TossForm matchId={m.id} teams={matchTeams} current={m.toss} /> : m.toss ? (
              <p>{teamName(m, m.toss.winnerTeamId)} won the toss and chose to {m.toss.decision === "bat" ? "bat" : "bowl"} first.{m.toss.note ? ` ${m.toss.note}` : ""}</p>
            ) : <p className="text-chalk-mute">The toss has not been recorded.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Match details</CardTitle></CardHeader>
          <CardContent>
            <DefList items={[
              ["Format", `${m.formatLabel} · ${m.rules.playersPerSide} a side`], ["Ground", m.ground], ["Stage", m.stageType === "playoff" ? `Playoff${m.stage ? `: ${m.stage}` : ""}` : `League${m.stage ? `: ${m.stage}` : ""}`],
              ["Scorer", priv.scorerName], ["Umpires", [m.officials.umpire1, m.officials.umpire2].filter(Boolean).join(", ")], ["Third umpire", m.officials.thirdUmpire], ["Referee", m.officials.referee],
              ["Bowler limit", m.rules.maxOversPerBowler ? `${m.rules.maxOversPerBowler} overs` : "None"], ["Notes (staff only)", priv.notes],
            ]} />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Playing XI</CardTitle></CardHeader>
        <CardContent className="grid gap-8 lg:grid-cols-2">
          {[m.teamAId, m.teamBId].map((t, k) => before && canManage ? (
            <LineupEditor key={t} matchId={m.id} teamId={t} teamName={teamName(m, t)} squad={squads[k] ?? []} playersPerSide={m.rules.playersPerSide} current={m.lineups[t]} locked={false} />
          ) : (
            <div key={t}>
              <h3 className="text-xl">{teamName(m, t)}</h3>
              {m.lineups[t] ? (
                <ol className="mt-3 list-decimal space-y-1 pl-5">{m.lineups[t]!.xi.map((p) => <li key={p.id}>{p.name}{p.id === m.lineups[t]!.captainId ? " (c)" : ""}{p.id === m.lineups[t]!.wicketkeeperId ? " (wk)" : ""}</li>)}</ol>
              ) : <p className="mt-3 text-chalk-mute">Not selected.</p>}
              {m.lineups[t]?.reserves.length ? <p className="mt-3 text-sm text-chalk-mute">Reserves: {m.lineups[t]!.reserves.map((p) => p.name).join(", ")}</p> : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
