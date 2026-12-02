import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { RemoteImage } from "@/components/shared/remote-image";
import { BackLink, DefList, LoadError, load, PageTitle, TournamentStatusBadge } from "@/components/admin/league/page-kit";
import { TournamentFormDialog, TournamentStatusActions, TournamentTeamsForm } from "@/components/admin/league/tournament-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { can } from "@/domain/permissions";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { TOURNAMENT_FORMAT_LABELS } from "@/lib/constants/league";
import { getSeason, listSeasons } from "@/lib/repositories/seasons";
import { getTeamsByIds, listSeasonTeams } from "@/lib/repositories/teams";
import { getTournament } from "@/lib/repositories/tournaments";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Tournament" };

export default async function TournamentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;

  const data = await load(async () => {
    const t = await getTournament(id.data);
    if (!t) return { found: false as const };
    const [season, seasonTeams, seasons] = await Promise.all([getSeason(t.seasonId), listSeasonTeams(t.seasonId), listSeasons()]);
    const teams = await getTeamsByIds(seasonTeams.map((s) => s.teamId));
    return { found: true as const, t, season, teams, seasons };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href="/admin/tournaments">All tournaments</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();
  const { t, season, teams, seasons } = data;

  const locked = season ? isSeasonStructureLocked(season.status) : true;
  const canManage = can(user.role, "tournaments:manage") && !locked && t.status !== "completed" && t.status !== "cancelled";
  const teamName = new Map(teams.map((x) => [x.id, x.name]));
  const fc = t.formatConfig;
  const formatLine = [
    TOURNAMENT_FORMAT_LABELS[t.format],
    t.format === "round_robin" ? (fc.legs === 2 ? "home and away" : "single round") : "",
    t.format === "group_knockout" ? `${fc.groups} groups, top ${fc.advancePerGroup} advance` : "",
    fc.thirdPlacePlayoff ? "third-place playoff" : "",
  ].filter(Boolean).join(", ");

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href="/admin/tournaments">All tournaments</BackLink>
      <div className="mt-3">
        <PageTitle title={t.name} description={t.description || undefined} badges={<TournamentStatusBadge status={t.status} />}
          actions={canManage ? <TournamentFormDialog tournament={t} seasons={seasons.filter((s) => !isSeasonStructureLocked(s.status) || s.id === t.seasonId).map((s) => ({ id: s.id, name: s.name }))} /> : null} />
      </div>
      {locked ? <p className="mt-4 rounded-md bg-pitch-800 p-3 text-sm text-chalk-dim">This tournament belongs to a completed or archived season and is read-only.</p> : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Format and rules</CardTitle></CardHeader>
          <CardContent>
            <DefList items={[
              ["Season", season ? <Link key="s" className="text-gold hover:underline" href={`/admin/seasons/${season.id}`}>{season.name}</Link> : t.seasonId],
              ["Format", formatLine], ["Teams", `${t.numberOfTeams} (${t.participatingTeamIds.length} selected)`],
              ["Overs per innings", String(t.oversPerInnings)], ["Players per side", String(t.playersPerSide)],
              ["Max overs per bowler", t.maxOversPerBowler ? String(t.maxOversPerBowler) : "No limit"],
              ["Points", `Win ${t.pointsForWin} · Tie ${t.pointsForTie} · No result ${t.pointsForNoResult} · Loss ${t.pointsForLoss}`],
              ["Venues", t.venues.length ? t.venues.map((v) => (v.address ? `${v.name} (${v.address})` : v.name)).join("; ") : ""],
            ]} />
            {fc.customNotes ? <p className="mt-4 whitespace-pre-line text-sm text-chalk-dim">{fc.customNotes}</p> : null}
            {t.rules ? <div className="mt-4"><p className="text-sm text-chalk-mute">Rules</p><p className="whitespace-pre-line text-chalk-dim">{t.rules}</p></div> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Logo and status</CardTitle></CardHeader>
          <CardContent className="space-y-6">
            <div><p className="mb-1 text-sm text-chalk-mute">Logo (a link, change it with Edit tournament)</p><div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border border-chalk/15 bg-pitch-950"><RemoteImage src={t.logoUrl} alt="Tournament logo" width={96} height={96} className="h-full w-full object-cover" fallback={<span className="px-1 text-center text-xs text-chalk-mute">{t.logoUrl ? "Link not loading" : "None"}</span>} /></div></div>
            {canManage ? <TournamentStatusActions id={t.id} status={t.status} /> : null}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Participating teams</CardTitle></CardHeader>
        <CardContent>
          <TournamentTeamsForm tournamentId={t.id} max={t.numberOfTeams} selected={t.participatingTeamIds} editable={canManage && (t.status === "draft" || t.status === "upcoming")}
            options={teams.map((x) => ({ id: x.id, name: teamName.get(x.id) ?? x.id }))} />
        </CardContent>
      </Card>
    </div>
  );
}
