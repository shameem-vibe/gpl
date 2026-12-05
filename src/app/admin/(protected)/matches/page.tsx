import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { FilterBar, LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { MatchStatusBadge, versus } from "@/components/admin/matches/match-bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { MATCH_STATUS_LABELS } from "@/domain/match-rules";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { getPrivateConfigs, listMatches } from "@/lib/repositories/matches";
import { listSeasons } from "@/lib/repositories/seasons";
import { listTeams } from "@/lib/repositories/teams";
import { listTournaments } from "@/lib/repositories/tournaments";
import { formatDate, formatTime } from "@/lib/utils/format";
import { matchListQuerySchema } from "@/lib/validation/match";
import { MATCH_STATUSES } from "@/types/match";

export const metadata = { title: "Matches" };

export default async function MatchesAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const parsed = matchListQuerySchema.safeParse(Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, v || undefined])));
  const f = parsed.success ? parsed.data : {};
  const isScorerOnly = user.role === "scorer";
  const data = user.preview ? null : await load(async () => {
    const [seasons, tournaments, teams, matches] = await Promise.all([
      listSeasons(), listTournaments({}), listTeams({}),
      listMatches({ seasonId: f.season, tournamentId: f.tournament, teamId: f.team, status: f.status, from: f.from, to: f.to }),
    ]);
    const privates = await getPrivateConfigs(matches.map((m) => m.id));
    // Scorers only ever see the matches assigned to them; everyone else with league:read sees all.
    const visible = isScorerOnly ? matches.filter((m) => privates.get(m.id)?.scorerUid === user.uid) : matches;
    return { seasons, tournaments, teams, matches: visible, privates };
  });
  const canCreate = can(user.role, "matches:manage");
  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title={isScorerOnly ? "My matches" : "Matches"} description={isScorerOnly ? "Matches assigned to you for scoring." : "Fixtures, results and live matches."}
        actions={canCreate && data ? <Button asChild><Link href="/admin/matches/create"><Plus className="h-4 w-4" aria-hidden />New match</Link></Button> : null} />
      <FilterBar>
        <Select name="season" defaultValue={f.season ?? ""} aria-label="Season" className="w-44"><option value="">All seasons</option>{(data?.seasons ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select name="tournament" defaultValue={f.tournament ?? ""} aria-label="Tournament" className="w-44"><option value="">All tournaments</option>{(data?.tournaments ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        <Select name="team" defaultValue={f.team ?? ""} aria-label="Team" className="w-40"><option value="">All teams</option>{(data?.teams ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        <Select name="status" defaultValue={f.status ?? ""} aria-label="Status" className="w-40"><option value="">All statuses</option><option value="upcoming">Upcoming</option>{MATCH_STATUSES.map((s) => <option key={s} value={s}>{MATCH_STATUS_LABELS[s]}</option>)}</Select>
        <Input type="date" name="from" defaultValue={f.from ?? ""} aria-label="From date" className="w-40" />
        <Input type="date" name="to" defaultValue={f.to ?? ""} aria-label="To date" className="w-40" />
        <Button type="submit" variant="outline" size="icon" aria-label="Apply filters"><Search className="h-4 w-4" /></Button>
      </FilterBar>
      <Card className="mt-6">
        {data === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : data.matches.length === 0 ? <p className="p-8 text-center text-chalk-mute">{Object.keys(f).length ? "No matches match your filters." : "No matches yet."}</p> : (
          <Table>
            <THead><tr><TH>Match</TH><TH>When</TH><TH className="hidden md:table-cell">Scorer</TH><TH>Status</TH></tr></THead>
            <TBody>
              {data.matches.map((m) => (
                <TR key={m.id}>
                  <TD><Link href={`/admin/matches/${m.id}`} className="font-medium hover:text-gold">#{m.matchNumber} {versus(m)}</Link><span className="block text-xs text-chalk-mute">{m.venue} · {m.formatLabel}{m.published ? "" : " · draft"}</span></TD>
                  <TD className="whitespace-nowrap text-chalk-mute">{formatDate(m.startsAt)}<span className="block text-xs">{formatTime(m.startsAt)}</span></TD>
                  <TD className="hidden text-chalk-mute md:table-cell">{data.privates.get(m.id)?.scorerName || "—"}</TD>
                  <TD><MatchStatusBadge status={m.status} />{m.live && m.status !== "scheduled" ? <span className="mt-1 block text-xs tabular-nums text-chalk-dim">{m.live.runs}/{m.live.wickets}</span> : null}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
