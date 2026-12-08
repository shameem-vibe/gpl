import Link from "next/link";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { FilterBar, LoadError, load, PageTitle, PlayerStatusBadge } from "@/components/admin/league/page-kit";
import { PlayerFormDialog } from "@/components/admin/league/player-controls";
import { PlayerImportDialog } from "@/components/admin/league/player-import";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { PLAYER_STATUS_LABELS, PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { listPlayers } from "@/lib/repositories/players";
import { playerListQuerySchema } from "@/lib/validation/league";
import { PLAYER_STATUSES, PLAYING_ROLES } from "@/types/league";

export const metadata = { title: "Players" };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const parsed = playerListQuerySchema.safeParse(Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => v)));
  const f = parsed.success ? parsed.data : {};
  const page = user.preview ? null : await load(() => listPlayers({ ...f, limit: 25 }));
  const next = page?.nextCursor ? `?${new URLSearchParams({ ...(f.q ? { q: f.q } : {}), ...(f.role ? { role: f.role } : {}), ...(f.status ? { status: f.status } : {}), after: page.nextCursor })}` : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title="Players" description="Permanent player profiles. Teams and jersey numbers are recorded per season, so editing a profile never rewrites history."
        actions={can(user.role, "players:manage") && !user.preview ? <><PlayerImportDialog /><PlayerFormDialog /></> : null} />
      <FilterBar>
        <Input name="q" defaultValue={f.q ?? ""} placeholder="Name starts with…" aria-label="Search players by name" className="w-56" />
        <Select name="role" defaultValue={f.role ?? ""} aria-label="Filter by role" className="w-44"><option value="">All roles</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{PLAYING_ROLE_LABELS[r]}</option>)}</Select>
        <Select name="status" defaultValue={f.status ?? ""} aria-label="Filter by status" className="w-40"><option value="">All statuses</option>{PLAYER_STATUSES.map((s) => <option key={s} value={s}>{PLAYER_STATUS_LABELS[s]}</option>)}</Select>
        <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search className="h-4 w-4" /></Button>
      </FilterBar>
      <Card className="mt-6">
        {page === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : page.players.length === 0 ? <p className="p-8 text-center text-chalk-mute">{f.q || f.role || f.status ? "No players match your filters." : "No players yet."}</p> : (
          <Table>
            <THead><tr><TH>Player</TH><TH>Role</TH><TH className="hidden sm:table-cell">Village</TH><TH>Status</TH></tr></THead>
            <TBody>
              {page.players.map((p) => (
                <TR key={p.id}>
                  <TD><Link href={`/admin/players/${p.id}`} className="font-medium hover:text-gold">{p.fullName}</Link></TD>
                  <TD className="text-chalk-mute">{PLAYING_ROLE_LABELS[p.playingRole]}</TD>
                  <TD className="hidden text-chalk-mute sm:table-cell">{p.village}</TD>
                  <TD><PlayerStatusBadge status={p.status} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      {next ? <div className="mt-4 flex justify-end"><Button asChild variant="outline"><Link href={next}>Next page</Link></Button></div> : null}
      <p className="mt-3 text-xs text-chalk-mute">Search matches the start of a name (Firestore has no substring search).</p>
    </div>
  );
}
