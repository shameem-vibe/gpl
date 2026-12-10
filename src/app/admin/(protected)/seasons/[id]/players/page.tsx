import Link from "next/link";
import { notFound } from "next/navigation";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { EnrollButton, SeasonPlayerEditor } from "@/components/admin/league/player-controls";
import { BackLink, FilterBar, LoadError, load, PageTitle, ParticipationBadge, PlayerStatusBadge, RegistrationBadge } from "@/components/admin/league/page-kit";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import { seasonPlayerId } from "@/domain/ids";
import { requirePagePermission } from "@/lib/auth/guard";
import { PLAYING_ROLE_LABELS, REGISTRATION_STATUS_LABELS } from "@/lib/constants/league";
import { getAllChunked } from "@/lib/repositories/shared";
import { getPlayersByIds, listPlayers, listSeasonPlayers, seasonPlayerRef } from "@/lib/repositories/players";
import { listPlayerCategories } from "@/lib/repositories/player-categories";
import { getSeason } from "@/lib/repositories/seasons";
import { CategoryBadge } from "@/components/shared/category-badge";
import { getTeamsByIds, listSeasonTeams } from "@/lib/repositories/teams";
import { idSchema } from "@/lib/validation/league";
import { REGISTRATION_STATUSES, type RegistrationStatus } from "@/types/league";

export const metadata = { title: "Season players" };

export default async function SeasonPlayersPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ team?: string; reg?: string; after?: string; q?: string }>;
}) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const sid = idSchema.safeParse((await params).id);
  if (!sid.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;
  const sp = await searchParams;
  const team = sp.team === "none" ? null : idSchema.safeParse(sp.team).success ? sp.team : undefined;
  const reg = REGISTRATION_STATUSES.find((r) => r === sp.reg) as RegistrationStatus | undefined;
  const after = idSchema.safeParse(sp.after).success ? sp.after : undefined;
  const q = (sp.q ?? "").slice(0, 60);
  const canManage = can(user.role, "players:manage");

  const data = await load(async () => {
    const season = await getSeason(sid.data);
    if (!season) return { found: false as const };
    const unlocked = !isSeasonStructureLocked(season.status);
    const [page, seasonTeams, categories] = await Promise.all([
      listSeasonPlayers({ seasonId: season.id, teamId: team, registrationStatus: reg, after, limit: 25 }),
      listSeasonTeams(season.id),
      listPlayerCategories(),
    ]);
    const players = new Map((await getPlayersByIds(page.items.map((i) => i.playerId))).map((x) => [x.id, x]));
    const teams = new Map((await getTeamsByIds(seasonTeams.map((t) => t.teamId))).map((t) => [t.id, t.name]));
    let candidates: { id: string; name: string; role: string; enrolled: boolean }[] = [];
    if (q && canManage && unlocked) {
      const found = (await listPlayers({ q, status: "active", limit: 10 })).players;
      const snaps = await getAllChunked(found.map((f) => seasonPlayerRef(seasonPlayerId(season.id, f.id))));
      candidates = found.map((f, i) => ({ id: f.id, name: f.fullName, role: PLAYING_ROLE_LABELS[f.playingRole], enrolled: snaps[i]?.exists === true }));
    }
    return { found: true as const, season, unlocked, page, seasonTeams, players, teams, candidates, categories };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href={`/admin/seasons/${sid.data}`}>Season</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();
  const { season, unlocked, page, seasonTeams, players, teams, candidates, categories } = data;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const next = page.nextCursor ? `?${new URLSearchParams({ ...(sp.team ? { team: sp.team } : {}), ...(reg ? { reg } : {}), after: page.nextCursor })}` : null;

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <div className="mt-3"><PageTitle title="Player pool" description={`Players enrolled in ${season.name}. Add them to a team from the team's squad page.`} /></div>

      {canManage && unlocked ? (
        <Card className="mt-6">
          <CardHeader><CardTitle>Add players to this season</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form role="search" className="flex max-w-lg gap-2"><Input name="q" defaultValue={q} placeholder="Search players by name (starts with…)" aria-label="Search players to add" /><Button type="submit" variant="outline" size="icon" aria-label="Search"><Search className="h-4 w-4" /></Button></form>
            {q && candidates.length === 0 ? <p className="text-sm text-chalk-mute">No active players start with “{q}”. <Link className="text-gold hover:underline" href="/admin/players">Create the player first.</Link></p> : null}
            {candidates.length ? (
              <ul className="divide-y divide-chalk/10">
                {candidates.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 py-2.5"><span>{c.name} <span className="text-sm text-chalk-mute">· {c.role}</span></span>{c.enrolled ? <span className="text-sm text-chalk-mute">Already enrolled</span> : <EnrollButton seasonId={season.id} playerId={c.id} />}</li>)}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <FilterBar>
        <Select name="team" defaultValue={sp.team ?? ""} aria-label="Filter by team" className="w-48"><option value="">All players</option><option value="none">Not in a team</option>{seasonTeams.map((t) => <option key={t.teamId} value={t.teamId}>{teams.get(t.teamId) ?? t.teamId}</option>)}</Select>
        <Select name="reg" defaultValue={reg ?? ""} aria-label="Filter by registration" className="w-44"><option value="">Any registration</option>{REGISTRATION_STATUSES.map((r) => <option key={r} value={r}>{REGISTRATION_STATUS_LABELS[r]}</option>)}</Select>
        <Button type="submit" variant="outline">Filter</Button>
      </FilterBar>

      <Card className="mt-6">
        {page.items.length === 0 ? <p className="p-8 text-center text-chalk-mute">No players match.</p> : (
          <Table>
            <THead><tr><TH>Player</TH><TH>Team</TH><TH>Jersey</TH><TH className="hidden sm:table-cell">Category</TH><TH>Registration</TH><TH className="hidden md:table-cell">Participation</TH>{canManage && unlocked ? <TH><span className="sr-only">Actions</span></TH> : null}</tr></THead>
            <TBody>
              {page.items.map((s) => {
                const pl = players.get(s.playerId);
                return (
                  <TR key={s.id}>
                    <TD><Link href={`/admin/players/${s.playerId}`} className="font-medium hover:text-gold">{pl?.fullName ?? s.playerId}</Link>{pl && pl.status !== "active" ? <span className="ml-2"><PlayerStatusBadge status={pl.status} /></span> : null}</TD>
                    <TD className="text-chalk-mute">{s.teamId ? teams.get(s.teamId) ?? s.teamId : "—"}</TD>
                    <TD className="tabular-nums">{s.jerseyNumber ?? "—"}</TD>
                    <TD className="hidden sm:table-cell">{s.categoryId && catById.get(s.categoryId) ? <CategoryBadge name={catById.get(s.categoryId)!.name} color={catById.get(s.categoryId)!.color} /> : <span className="text-chalk-mute">—</span>}</TD>
                    <TD><RegistrationBadge status={s.registrationStatus} /></TD>
                    <TD className="hidden md:table-cell"><ParticipationBadge status={s.participationStatus} /></TD>
                    {canManage && unlocked ? <TD className="text-right"><SeasonPlayerEditor seasonId={season.id} sp={s} categories={categories ?? []} /></TD> : null}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
      {next ? <div className="mt-4 flex justify-end"><Button asChild variant="outline"><Link href={next}>Next page</Link></Button></div> : null}
    </div>
  );
}
