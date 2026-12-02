import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { RemoteImage } from "@/components/shared/remote-image";
import { BackLink, DefList, LoadError, load, PageTitle, SeasonStatusBadge, TeamStatusBadge } from "@/components/admin/league/page-kit";
import { RegisterTeamForm, TeamFormDialog } from "@/components/admin/league/team-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { getPlayersByIds } from "@/lib/repositories/players";
import { listSeasons } from "@/lib/repositories/seasons";
import { getTeam, listTeamSeasons } from "@/lib/repositories/teams";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Team" };

export default async function TeamDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;

  const data = await load(async () => {
    const team = await getTeam(id.data);
    if (!team) return { found: false as const };
    const [participation, seasons] = await Promise.all([listTeamSeasons(team.id), listSeasons()]);
    const leaders = new Map((await getPlayersByIds(participation.flatMap((p) => [p.captainPlayerId]).filter((x): x is string => Boolean(x)))).map((p) => [p.id, p.fullName]));
    return { found: true as const, team, participation, seasons, leaders };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href="/admin/teams">All teams</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();
  const { team, participation, seasons, leaders } = data;

  const canManage = can(user.role, "teams:manage");
  const seasonById = new Map(seasons.map((s) => [s.id, s]));
  const joined = new Set(participation.filter((p) => p.status === "registered").map((p) => p.seasonId));
  const joinable = seasons.filter((s) => !isSeasonStructureLocked(s.status) && !joined.has(s.id));
  const history = [...participation].sort((a, b) => (seasonById.get(b.seasonId)?.startDate ?? "").localeCompare(seasonById.get(a.seasonId)?.startDate ?? ""));

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href="/admin/teams">All teams</BackLink>
      <div className="mt-3"><PageTitle title={team.name} description={team.description || undefined} badges={<TeamStatusBadge status={team.status} />} actions={canManage ? <TeamFormDialog team={team} /> : null} /></div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Identity</CardTitle></CardHeader>
          <CardContent>
            <DefList items={[
              ["Short name", team.shortName], ["Default owner", team.ownerName],
              ["Colours", <span key="c" className="flex items-center gap-2"><span aria-hidden className="h-5 w-5 rounded border border-chalk/20" style={{ background: team.primaryColor }} />{team.primaryColor}<span aria-hidden className="h-5 w-5 rounded border border-chalk/20" style={{ background: team.secondaryColor }} />{team.secondaryColor}</span>],
            ]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Logo</CardTitle></CardHeader>
          <CardContent><div><div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border border-chalk/15 bg-pitch-950"><RemoteImage src={team.logoUrl} alt="Team logo" width={96} height={96} className="h-full w-full object-cover" fallback={<span className="px-1 text-center text-xs text-chalk-mute">{team.logoUrl ? "Link not loading" : "None"}</span>} /></div><p className="mt-2 text-xs text-chalk-mute">A link to a picture hosted elsewhere. Change it with Edit team.</p></div></CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Season participation</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {history.length === 0 ? <p className="text-chalk-mute">This team has not been registered in any season yet.</p> : (
            <Table>
              <THead><tr><TH>Season</TH><TH>Owner</TH><TH>Captain</TH><TH>Squad</TH><TH>Status</TH></tr></THead>
              <TBody>
                {history.map((p) => {
                  const s = seasonById.get(p.seasonId);
                  return (
                    <TR key={p.id}>
                      <TD><Link href={`/admin/seasons/${p.seasonId}/teams/${team.id}`} className="font-medium hover:text-gold">{s?.name ?? p.seasonId}</Link>{s ? <span className="ml-2"><SeasonStatusBadge status={s.status} /></span> : null}</TD>
                      <TD className="text-chalk-mute">{p.ownerName || "—"}</TD>
                      <TD className="text-chalk-mute">{p.captainPlayerId ? leaders.get(p.captainPlayerId) ?? "—" : "—"}</TD>
                      <TD className="tabular-nums">{p.squadSize}</TD>
                      <TD><TeamStatusBadge status={p.status} /></TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
          {canManage && team.status === "active" ? <RegisterTeamForm fixed={{ teamId: team.id }} label="Register in a season" options={joinable.map((s) => ({ id: s.id, name: s.name }))} /> : null}
        </CardContent>
      </Card>
    </div>
  );
}
