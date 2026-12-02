import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { RemoteImage } from "@/components/shared/remote-image";
import { BackLink, DefList, LoadError, load, PageTitle, SeasonStatusBadge, TournamentStatusBadge } from "@/components/admin/league/page-kit";
import { SeasonActions, SeasonFormDialog } from "@/components/admin/league/season-controls";
import { RegisterTeamForm } from "@/components/admin/league/team-controls";
import { RegistrationToggle } from "@/components/admin/league/registration-controls";
import { AVAILABILITY_MESSAGES, registrationAvailability } from "@/domain/registration-rules";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { isSeasonDetailsLocked, isSeasonStructureLocked, registrationState, todayInDhaka } from "@/domain/season-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { getPlayersByIds } from "@/lib/repositories/players";
import { getSeason, getSeasonOverview } from "@/lib/repositories/seasons";
import { getTeamsByIds, listSeasonTeams, listTeams } from "@/lib/repositories/teams";
import { listTournaments } from "@/lib/repositories/tournaments";
import { formatDate } from "@/lib/utils/format";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Season" };
const REG_LABEL = { not_started: "Not open yet", open: "Open", closed: "Closed" } as const;
const day = (d: string) => (d ? formatDate(`${d}T00:00:00+06:00`) : "—");

export default async function SeasonDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;

  const data = await load(async () => {
    const season = await getSeason(id.data);
    if (!season) return { found: false as const };
    const [overview, tournaments, seasonTeams, allTeams] = await Promise.all([
      getSeasonOverview(season.id), listTournaments({ seasonId: season.id }), listSeasonTeams(season.id), listTeams({ status: "active" }),
    ]);
    const teams = new Map((await getTeamsByIds(seasonTeams.map((t) => t.teamId))).map((t) => [t.id, t]));
    const leaders = new Map((await getPlayersByIds(seasonTeams.flatMap((t) => [t.captainPlayerId, t.viceCaptainPlayerId]).filter((x): x is string => Boolean(x)))).map((p) => [p.id, p.fullName]));
    return { found: true as const, season, overview, tournaments, seasonTeams, teams, leaders, allTeams };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href="/admin/seasons">All seasons</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();

  const { season, overview, tournaments, seasonTeams, teams, leaders, allTeams } = data;
  const canSeasons = can(user.role, "seasons:manage");
  const canTeams = can(user.role, "teams:manage");
  const structureLocked = isSeasonStructureLocked(season.status);
  const detailsLocked = isSeasonDetailsLocked(season.status);
  const registered = new Set(seasonTeams.map((t) => t.teamId));

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href="/admin/seasons">All seasons</BackLink>
      <div className="mt-3">
        <PageTitle title={season.name} description={season.description || undefined}
          badges={<><SeasonStatusBadge status={season.status} />{season.isCurrent ? <Badge variant="gold">Current</Badge> : null}</>}
          actions={canSeasons && !detailsLocked ? <SeasonFormDialog season={season} /> : null} />
      </div>
      {structureLocked ? <p className="mt-4 rounded-md bg-pitch-800 p-3 text-sm text-chalk-dim">This season is {season.status}. Teams, squads, players and tournaments are read-only so the historical record cannot change.</p> : null}

      <dl className="mt-6 grid grid-cols-3 gap-4 sm:max-w-lg">
        {([["Teams", overview.teams], ["Players", overview.players], ["Tournaments", overview.tournaments]] as const).map(([k, n]) => (
          <Card key={k} className="p-4"><dt className="text-sm text-chalk-mute">{k}</dt><dd className="font-display text-4xl tabular-nums text-gold">{n}</dd></Card>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <DefList items={[
              ["Year", String(season.year)], ["Registration", REG_LABEL[registrationState(season, todayInDhaka())]],
              ["Season starts", day(season.startDate)], ["Season ends", day(season.endDate)],
              ["Registration opens", day(season.registrationStartDate)], ["Registration closes", day(season.registrationEndDate)],
            ]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Branding</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div><p className="mb-1 text-sm text-chalk-mute">Logo</p><div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border border-chalk/15 bg-pitch-950"><RemoteImage src={season.logoUrl} alt="Season logo" width={96} height={96} className="h-full w-full object-cover" fallback={<span className="px-1 text-center text-xs text-chalk-mute">{season.logoUrl ? "Link not loading" : "None"}</span>} /></div></div>
            <div><p className="mb-1 text-sm text-chalk-mute">Banner</p><div className="flex h-24 w-48 items-center justify-center overflow-hidden rounded-md border border-chalk/15 bg-pitch-950"><RemoteImage src={season.bannerUrl} alt="Season banner" width={192} height={96} className="h-full w-full object-cover" fallback={<span className="px-1 text-center text-xs text-chalk-mute">{season.bannerUrl ? "Link not loading" : "None"}</span>} /></div></div>
            <p className="text-xs text-chalk-mute">Images are links to pictures hosted elsewhere. Change them with Edit details.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Player registration</CardTitle><Link href={`/admin/registrations?season=${season.id}`} className="text-sm font-medium text-gold hover:underline">View applications</Link></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-chalk-dim">
            {AVAILABILITY_MESSAGES[registrationAvailability(season, todayInDhaka())]}{" "}
            {season.registrationEnabled ? `The public form accepts applications from ${day(season.registrationStartDate)} to ${day(season.registrationEndDate)}.` : "Switch it on to let players apply, within the registration dates above."}
          </p>
          {canSeasons && !structureLocked ? <RegistrationToggle seasonId={season.id} enabled={season.registrationEnabled} /> : null}
        </CardContent>
      </Card>

      {canSeasons && season.status !== "archived" ? (
        <Card className="mt-6"><CardHeader><CardTitle>Lifecycle</CardTitle></CardHeader><CardContent><SeasonActions season={season} /></CardContent></Card>
      ) : null}

      <Card className="mt-6">
        <CardHeader><CardTitle>Teams in this season</CardTitle><Link href={`/admin/seasons/${season.id}/players`} className="text-sm font-medium text-gold hover:underline">Player pool</Link></CardHeader>
        <CardContent className="space-y-5">
          {seasonTeams.length === 0 ? <p className="text-chalk-mute">No teams registered yet.</p> : (
            <Table>
              <THead><tr><TH>Team</TH><TH>Owner</TH><TH>Captain</TH><TH>Squad</TH></tr></THead>
              <TBody>
                {seasonTeams.map((st) => (
                  <TR key={st.id}>
                    <TD><Link href={`/admin/seasons/${season.id}/teams/${st.teamId}`} className="font-medium hover:text-gold">{teams.get(st.teamId)?.name ?? st.teamId}</Link></TD>
                    <TD className="text-chalk-mute">{st.ownerName || "—"}</TD>
                    <TD className="text-chalk-mute">{st.captainPlayerId ? leaders.get(st.captainPlayerId) ?? "—" : "—"}</TD>
                    <TD className="tabular-nums">{st.squadSize}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          {canTeams && !structureLocked ? <RegisterTeamForm fixed={{ seasonId: season.id }} label="Register a team" options={allTeams.filter((t) => !registered.has(t.id)).map((t) => ({ id: t.id, name: t.name }))} /> : null}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader><CardTitle>Tournaments</CardTitle><Link href="/admin/tournaments" className="text-sm font-medium text-gold hover:underline">Manage tournaments</Link></CardHeader>
        <CardContent>
          {tournaments.length === 0 ? <p className="text-chalk-mute">No tournaments in this season yet.</p> : (
            <ul className="divide-y divide-chalk/10">
              {tournaments.map((t) => <li key={t.id} className="flex items-center justify-between gap-3 py-3"><Link href={`/admin/tournaments/${t.id}`} className="font-medium hover:text-gold">{t.name}</Link><TournamentStatusBadge status={t.status} /></li>)}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
