import Link from "next/link";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { SeasonFormDialog } from "@/components/admin/league/season-controls";
import { LoadError, load, PageTitle, FilterBar, SeasonStatusBadge } from "@/components/admin/league/page-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { registrationState, todayInDhaka } from "@/domain/season-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { SEASON_STATUS_LABELS } from "@/lib/constants/league";
import { listSeasons } from "@/lib/repositories/seasons";
import { seasonStatusFilterSchema } from "@/lib/validation/league";
import { formatDate } from "@/lib/utils/format";
import { SEASON_STATUSES } from "@/types/league";

export const metadata = { title: "Seasons" };
const REG_LABEL = { not_started: "Opens soon", open: "Open", closed: "Closed" } as const;

export default async function SeasonsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const status = seasonStatusFilterSchema.safeParse(sp.status);
  const seasons = user.preview ? null : await load(() => listSeasons({ q, status: status.success ? status.data : undefined }));
  const today = todayInDhaka();

  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title="Seasons" description="Each season has its own teams, squads, players and tournaments. Past seasons stay as read-only history."
        actions={can(user.role, "seasons:manage") && !user.preview ? <SeasonFormDialog /> : null} />
      <FilterBar>
        <Input name="q" defaultValue={q} placeholder="Search by name or year" aria-label="Search seasons" className="w-64" />
        <Select name="status" defaultValue={status.success ? status.data : ""} aria-label="Filter by status" className="w-44">
          <option value="">All statuses</option>
          {SEASON_STATUSES.map((s) => <option key={s} value={s}>{SEASON_STATUS_LABELS[s]}</option>)}
        </Select>
        <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search className="h-4 w-4" /></Button>
      </FilterBar>
      <Card className="mt-6">
        {seasons === null ? <div className="p-5"><LoadError preview={user.preview} /></div>
          : seasons.length === 0 ? <p className="p-8 text-center text-chalk-mute">{q || status.success ? "No seasons match your filters." : "No seasons yet. Create the first one."}</p>
          : (
            <Table>
              <THead><tr><TH>Season</TH><TH>Status</TH><TH className="hidden md:table-cell">Dates</TH><TH className="hidden md:table-cell">Registration</TH></tr></THead>
              <TBody>
                {seasons.map((s) => (
                  <TR key={s.id}>
                    <TD><Link href={`/admin/seasons/${s.id}`} className="font-medium hover:text-gold">{s.name}</Link><span className="block text-xs text-chalk-mute">{s.year}</span></TD>
                    <TD><span className="flex flex-wrap gap-1.5"><SeasonStatusBadge status={s.status} />{s.isCurrent ? <Badge variant="gold">Current</Badge> : null}</span></TD>
                    <TD className="hidden text-chalk-mute md:table-cell">{formatDate(`${s.startDate}T00:00:00+06:00`)} to {formatDate(`${s.endDate}T00:00:00+06:00`)}</TD>
                    <TD className="hidden text-chalk-mute md:table-cell">{REG_LABEL[registrationState(s, today)]}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </Card>
    </div>
  );
}
