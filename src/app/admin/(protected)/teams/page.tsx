import Link from "next/link";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { FilterBar, LoadError, load, PageTitle, TeamStatusBadge } from "@/components/admin/league/page-kit";
import { TeamFormDialog } from "@/components/admin/league/team-controls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { TEAM_STATUS_LABELS } from "@/lib/constants/league";
import { listTeams } from "@/lib/repositories/teams";
import { TEAM_STATUSES, type TeamStatus } from "@/types/league";

export const metadata = { title: "Teams" };

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const status = TEAM_STATUSES.find((s) => s === sp.status) as TeamStatus | undefined;
  const teams = user.preview ? null : await load(() => listTeams({ q, status }));
  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title="Teams" description="Permanent team identities. A team joins each season separately, with its own owner, captain and squad."
        actions={can(user.role, "teams:manage") && !user.preview ? <TeamFormDialog /> : null} />
      <FilterBar>
        <Input name="q" defaultValue={q} placeholder="Search by name" aria-label="Search teams" className="w-56" />
        <Select name="status" defaultValue={status ?? ""} aria-label="Filter by status" className="w-44"><option value="">All statuses</option>{TEAM_STATUSES.map((s) => <option key={s} value={s}>{TEAM_STATUS_LABELS[s]}</option>)}</Select>
        <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search className="h-4 w-4" /></Button>
      </FilterBar>
      <Card className="mt-6">
        {teams === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : teams.length === 0 ? <p className="p-8 text-center text-chalk-mute">{q || status ? "No teams match your filters." : "No teams yet. Create the first one."}</p> : (
          <Table>
            <THead><tr><TH>Team</TH><TH className="hidden sm:table-cell">Owner</TH><TH>Status</TH></tr></THead>
            <TBody>
              {teams.map((t) => (
                <TR key={t.id}>
                  <TD><Link href={`/admin/teams/${t.id}`} className="flex items-center gap-3 font-medium hover:text-gold"><span aria-hidden className="h-6 w-2 rounded-sm" style={{ background: t.primaryColor }} />{t.name}<span className="text-xs text-chalk-mute">{t.shortName}</span></Link></TD>
                  <TD className="hidden text-chalk-mute sm:table-cell">{t.ownerName || "—"}</TD>
                  <TD><TeamStatusBadge status={t.status} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
