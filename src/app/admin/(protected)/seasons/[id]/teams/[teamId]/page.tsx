import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { BackLink, DefList, LoadError, load, PageTitle, SeasonStatusBadge, TeamStatusBadge } from "@/components/admin/league/page-kit";
import { AddToSquadForm, CaptainForm, SquadMemberActions } from "@/components/admin/league/squad-controls";
import { SeasonTeamActions } from "@/components/admin/league/team-controls";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import { seasonTeamId } from "@/domain/ids";
import { MAX_SQUAD_SIZE } from "@/domain/squad-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { getPlayersByIds, listSeasonPlayers } from "@/lib/repositories/players";
import { getSeason } from "@/lib/repositories/seasons";
import { getSeasonTeam, getTeam, getTeamsByIds, listSeasonTeams } from "@/lib/repositories/teams";
import { idSchema } from "@/lib/validation/league";
import { PLAYING_ROLES, type PlayingRole } from "@/types/league";

export const metadata = { title: "Squad" };

export default async function SquadPage({ params, searchParams }: { params: Promise<{ id: string; teamId: string }>; searchParams: Promise<{ role?: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const p = await params;
  const sid = idSchema.safeParse(p.id);
  const tid = idSchema.safeParse(p.teamId);
  if (!sid.success || !tid.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;
  const roleParam = (await searchParams).role;
  const roleFilter = PLAYING_ROLES.find((r) => r === roleParam) as PlayingRole | undefined;

  const data = await load(async () => {
    const [season, team, st] = await Promise.all([getSeason(sid.data), getTeam(tid.data), getSeasonTeam(seasonTeamId(sid.data, tid.data))]);
    if (!season || !team || !st) return { found: false as const };
    const [squad, pool, seasonTeams] = await Promise.all([
      listSeasonPlayers({ seasonId: season.id, teamId: team.id, limit: MAX_SQUAD_SIZE + 5 }),
      listSeasonPlayers({ seasonId: season.id, teamId: null, registrationStatus: "approved", participationStatus: "active", limit: 100 }),
      listSeasonTeams(season.id),
    ]);
    const players = new Map((await getPlayersByIds([...squad.items, ...pool.items].map((x) => x.playerId))).map((x) => [x.id, x]));
    const others = await getTeamsByIds(seasonTeams.filter((t) => t.teamId !== team.id).map((t) => t.teamId));
    return { found: true as const, season, team, st, squad: squad.items, pool, players, others };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href={`/admin/seasons/${sid.data}`}>Season</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();

  const { season, team, st, squad, pool, players, others } = data;
  const canEdit = can(user.role, "teams:manage") && !isSeasonStructureLocked(season.status) && st.status === "registered";
  const name = (pid: string) => players.get(pid)?.fullName ?? pid;
  const rows = squad.filter((s) => !roleFilter || players.get(s.playerId)?.playingRole === roleFilter);
  const members = squad.map((s) => ({ id: s.playerId, name: name(s.playerId) }));

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <div className="mt-3">
        <PageTitle title={team.name} description={`Squad for ${season.name}`} badges={<><SeasonStatusBadge status={season.status} /><TeamStatusBadge status={st.status} /></>} />
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Season details</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          <DefList items={[["Owner this season", st.ownerName], ["Squad size", `${st.squadSize} of ${MAX_SQUAD_SIZE}`], ["Captain", st.captainPlayerId ? name(st.captainPlayerId) : "Not set"], ["Vice-captain", st.viceCaptainPlayerId ? name(st.viceCaptainPlayerId) : "Not set"]]} />
          {canEdit ? <SeasonTeamActions seasonId={season.id} teamId={team.id} ownerName={st.ownerName} canWithdraw /> : null}
          <p className="text-sm text-chalk-mute">The team&apos;s permanent profile is on its <Link className="text-gold hover:underline" href={`/admin/teams/${team.id}`}>team page</Link>.</p>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader><CardTitle>Squad</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          <form className="flex items-end gap-2" role="search">
            <Select name="role" defaultValue={roleFilter ?? ""} aria-label="Filter by playing role" className="w-48"><option value="">All roles</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{PLAYING_ROLE_LABELS[r]}</option>)}</Select>
            <Button type="submit" variant="outline">Filter</Button>
          </form>
          {rows.length === 0 ? <p className="text-chalk-mute">{squad.length ? "No players match this role." : "No players in this squad yet."}</p> : (
            <Table>
              <THead><tr><TH>Player</TH><TH>Role</TH><TH>Jersey</TH>{canEdit ? <TH><span className="sr-only">Actions</span></TH> : null}</tr></THead>
              <TBody>
                {rows.map((s) => {
                  const pl = players.get(s.playerId);
                  const leader = st.captainPlayerId === s.playerId ? "Captain" : st.viceCaptainPlayerId === s.playerId ? "Vice-captain" : null;
                  return (
                    <TR key={s.id}>
                      <TD><Link href={`/admin/players/${s.playerId}`} className="font-medium hover:text-gold">{pl?.fullName ?? s.playerId}</Link>{leader ? <Badge variant="gold" className="ml-2">{leader}</Badge> : null}</TD>
                      <TD className="text-chalk-mute">{pl ? PLAYING_ROLE_LABELS[pl.playingRole] : "—"}</TD>
                      <TD className="tabular-nums">{s.jerseyNumber ?? "—"}</TD>
                      {canEdit ? <TD><SquadMemberActions seasonId={season.id} playerId={s.playerId} playerName={pl?.fullName ?? s.playerId} otherTeams={others.map((o) => ({ id: o.id, name: o.name }))} isLeader={Boolean(leader)} /></TD> : null}
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
          {canEdit ? (
            <>
              <CaptainForm seasonId={season.id} teamId={team.id} members={members} captainId={st.captainPlayerId} viceId={st.viceCaptainPlayerId} />
              <AddToSquadForm seasonId={season.id} teamId={team.id} full={st.squadSize >= MAX_SQUAD_SIZE} candidates={pool.items.map((x) => ({ id: x.playerId, name: `${name(x.playerId)}${x.jerseyNumber !== null ? ` (#${x.jerseyNumber})` : ""}` }))} />
              {pool.nextCursor ? <p className="text-xs text-chalk-mute">Showing the first 100 eligible players. Use the season&apos;s player pool for the rest.</p> : null}
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
