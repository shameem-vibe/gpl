import Link from "next/link";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { FilterBar, LoadError, load, PageTitle, TournamentStatusBadge } from "@/components/admin/league/page-kit";
import { TournamentFormDialog } from "@/components/admin/league/tournament-controls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { TOURNAMENT_FORMAT_LABELS, TOURNAMENT_STATUS_LABELS } from "@/lib/constants/league";
import { listSeasons } from "@/lib/repositories/seasons";
import { listTournaments } from "@/lib/repositories/tournaments";
import { idSchema } from "@/lib/validation/league";
import { TOURNAMENT_STATUSES, type TournamentStatus } from "@/types/league";

export const metadata = { title: "Tournaments" };

export default async function TournamentsPage({ searchParams }: { searchParams: Promise<{ q?: string; season?: string; status?: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const seasonId = idSchema.safeParse(sp.season).success ? sp.season : undefined;
  const status = TOURNAMENT_STATUSES.find((s) => s === sp.status) as TournamentStatus | undefined;
  const data = user.preview ? null : await load(async () => {
    const [seasons, tournaments] = await Promise.all([listSeasons(), listTournaments({ seasonId, status, q })]);
    return { seasons, tournaments };
  });
  const seasonName = new Map((data?.seasons ?? []).map((s) => [s.id, s.name]));

  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title="Tournaments" description="Formats, rules and points for each season. Fixtures and scoring arrive in a later phase."
        actions={can(user.role, "tournaments:manage") && data ? <TournamentFormDialog seasons={data.seasons.filter((s) => !isSeasonStructureLocked(s.status)).map((s) => ({ id: s.id, name: s.name }))} /> : null} />
      <FilterBar>
        <Input name="q" defaultValue={q} placeholder="Search by name" aria-label="Search tournaments" className="w-56" />
        <Select name="season" defaultValue={seasonId ?? ""} aria-label="Filter by season" className="w-48"><option value="">All seasons</option>{(data?.seasons ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select name="status" defaultValue={status ?? ""} aria-label="Filter by status" className="w-44"><option value="">All statuses</option>{TOURNAMENT_STATUSES.map((s) => <option key={s} value={s}>{TOURNAMENT_STATUS_LABELS[s]}</option>)}</Select>
        <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search className="h-4 w-4" /></Button>
      </FilterBar>
      <Card className="mt-6">
        {data === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : data.tournaments.length === 0 ? <p className="p-8 text-center text-chalk-mute">{q || seasonId || status ? "No tournaments match your filters." : "No tournaments yet."}</p> : (
          <Table>
            <THead><tr><TH>Tournament</TH><TH>Season</TH><TH className="hidden md:table-cell">Format</TH><TH>Status</TH></tr></THead>
            <TBody>
              {data.tournaments.map((t) => (
                <TR key={t.id}>
                  <TD><Link href={`/admin/tournaments/${t.id}`} className="font-medium hover:text-gold">{t.name}</Link><span className="block text-xs text-chalk-mute">{t.oversPerInnings} overs · {t.participatingTeamIds.length}/{t.numberOfTeams} teams</span></TD>
                  <TD className="text-chalk-mute">{seasonName.get(t.seasonId) ?? t.seasonId}</TD>
                  <TD className="hidden text-chalk-mute md:table-cell">{TOURNAMENT_FORMAT_LABELS[t.format]}</TD>
                  <TD><TournamentStatusBadge status={t.status} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
