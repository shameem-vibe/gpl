import Link from "next/link";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { ApplicationStatusBadge, FilterBar, LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { STATUS_LABELS } from "@/domain/registration-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { getApplicationStats, listApplications } from "@/lib/repositories/registrations";
import { listSeasons } from "@/lib/repositories/seasons";
import { formatDate } from "@/lib/utils/format";
import { applicationListQuerySchema } from "@/lib/validation/registration";
import { APPLICATION_STATUSES } from "@/types/registration";

export const metadata = { title: "Registrations" };

export default async function RegistrationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, allowed } = await requirePagePermission("registrations:review");
  if (!allowed) return <AccessDenied />;
  const parsed = applicationListQuerySchema.safeParse(Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => v)));
  const f = parsed.success ? parsed.data : {};

  const data = user.preview ? null : await load(async () => {
    const [seasons, stats, page] = await Promise.all([listSeasons(), getApplicationStats(f.season), listApplications({ seasonId: f.season, status: f.status, q: f.q, from: f.from, to: f.to, sort: f.sort, after: f.after, limit: 25 })]);
    return { seasons, stats, page };
  });
  const seasonName = new Map((data?.seasons ?? []).map((s) => [s.id, s.name]));
  const keep = (extra: Record<string, string>) => new URLSearchParams({ ...(f.season ? { season: f.season } : {}), ...(f.status ? { status: f.status } : {}), ...(f.q ? { q: f.q } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}), ...(f.sort ? { sort: f.sort } : {}), ...extra });
  const cards: [string, number | undefined, string][] = data ? [
    ["Total", data.stats.total, ""], ["Submitted", data.stats.submitted, "submitted"], ["Under review", data.stats.under_review, "under_review"],
    ["Approved", data.stats.approved, "approved"], ["Rejected", data.stats.rejected, "rejected"], ["Waitlisted", data.stats.waitlisted, "waitlisted"],
    ["Info requested", data.stats.additional_info_requested, "additional_info_requested"],
  ] : [];

  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title="Registrations" description="Player applications. Approving one creates the player profile and adds them to the season's player pool." />

      {data === null ? <div className="mt-6"><LoadError preview={user.preview} /></div> : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {cards.map(([label, n, status]) => (
              <Link key={label} href={`?${new URLSearchParams({ ...(f.season ? { season: f.season } : {}), ...(status ? { status } : {}) })}`} className="rounded-lg border border-chalk/10 bg-pitch-800/60 p-3 hover:border-gold/50">
                <dt className="text-xs text-chalk-mute">{label}</dt><dd className="font-display text-3xl tabular-nums text-gold">{n}</dd>
              </Link>
            ))}
          </dl>
          <p className="mt-2 text-xs text-chalk-mute">Counts are live from the database{f.season ? ` for ${seasonName.get(f.season) ?? f.season}` : ", all seasons"}.</p>

          <FilterBar>
            <Input name="q" defaultValue={f.q ?? ""} placeholder="Name, reference or phone" aria-label="Search by name, reference or mobile number" className="w-60" />
            <Select name="season" defaultValue={f.season ?? ""} aria-label="Season" className="w-44"><option value="">All seasons</option>{data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            <Select name="status" defaultValue={f.status ?? ""} aria-label="Status" className="w-44"><option value="">All statuses</option>{APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</Select>
            <label className="text-xs text-chalk-mute">From<Input name="from" type="date" defaultValue={f.from ?? ""} className="mt-1 w-40" /></label>
            <label className="text-xs text-chalk-mute">To<Input name="to" type="date" defaultValue={f.to ?? ""} className="mt-1 w-40" /></label>
            <Select name="sort" defaultValue={f.sort ?? "newest"} aria-label="Sort" className="w-36"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A to Z</option></Select>
            <Button type="submit" variant="outline" size="icon" aria-label="Apply filters"><Search className="h-4 w-4" /></Button>
          </FilterBar>
          {data.page.mode === "name" && (f.from || f.to || f.sort === "oldest" || f.sort === "newest") ? <p className="mt-2 text-xs text-chalk-mute">While a name is typed, results are ordered by name and the date filter is not applied.</p> : null}

          <Card className="mt-4">
            {data.page.items.length === 0 ? <p className="p-8 text-center text-chalk-mute">No applications match.</p> : (
              <Table>
                <THead><tr><TH>Applicant</TH><TH className="hidden md:table-cell">Season</TH><TH className="hidden lg:table-cell">Role</TH><TH>Status</TH><TH className="hidden sm:table-cell">Submitted</TH></tr></THead>
                <TBody>
                  {data.page.items.map((a) => (
                    <TR key={a.id}>
                      <TD><Link href={`/admin/registrations/${a.id}`} className="font-medium hover:text-gold">{a.fullName}</Link><span className="block text-xs text-chalk-mute">{a.applicationReference} · {a.village}</span></TD>
                      <TD className="hidden text-chalk-mute md:table-cell">{seasonName.get(a.seasonId) ?? a.seasonId}</TD>
                      <TD className="hidden text-chalk-mute lg:table-cell">{PLAYING_ROLE_LABELS[a.playingRole]}</TD>
                      <TD><span className="flex flex-wrap gap-1.5"><ApplicationStatusBadge status={a.status} />{a.hasUnreadResponse ? <Badge variant="gold">Replied</Badge> : null}</span></TD>
                      <TD className="hidden text-chalk-mute sm:table-cell">{a.submittedAt ? formatDate(a.submittedAt) : "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
          {data.page.nextCursor ? <div className="mt-4 flex justify-end"><Button asChild variant="outline"><Link href={`?${keep({ after: data.page.nextCursor })}`}>Next page</Link></Button></div> : null}
        </>
      )}
    </div>
  );
}
