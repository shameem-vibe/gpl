import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { PlayerList } from "@/components/public/teams-players";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { listPublicPlayers } from "@/lib/repositories/public-league";
import { playerListQuerySchema } from "@/lib/validation/league";
import { PLAYING_ROLES } from "@/types/league";

export const metadata: Metadata = { title: "Players", description: "GPL player profiles and season history." };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const parsed = playerListQuerySchema.safeParse(Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => v)));
  const f = parsed.success ? parsed.data : {};
  const page = await listPublicPlayers(f.q ?? "", f.role ?? "", f.after ?? "", 24);
  const next = page.nextCursor ? `?${new URLSearchParams({ ...(f.q ? { q: f.q } : {}), ...(f.role ? { role: f.role } : {}), after: page.nextCursor })}` : null;
  return (
    <>
      <PageHeader title="Players" description="Profiles and season history of GPL players." />
      <div className="container py-12">
        <form role="search" className="mb-6 flex flex-wrap items-end gap-3">
          <Input name="q" defaultValue={f.q ?? ""} placeholder="Name starts with…" aria-label="Search players" className="w-64" />
          <Select name="role" defaultValue={f.role ?? ""} aria-label="Filter by role" className="w-48"><option value="">All roles</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{PLAYING_ROLE_LABELS[r]}</option>)}</Select>
          <Button type="submit" variant="outline"><Search className="h-4 w-4" aria-hidden />Search</Button>
        </form>
        <PlayerList players={page.players} />
        {next ? <div className="mt-6 flex justify-center"><Button asChild variant="outline"><Link href={next}>Next page</Link></Button></div> : null}
      </div>
    </>
  );
}
