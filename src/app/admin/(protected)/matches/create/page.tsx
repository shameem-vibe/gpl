import { AccessDenied } from "@/components/admin/access-denied";
import { BackLink, LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { MatchForm } from "@/components/admin/matches/match-form";
import { Card, CardContent } from "@/components/ui/card";
import { requirePagePermission } from "@/lib/auth/guard";
import { listScorerOptions } from "@/lib/repositories/match-admin";
import { listSeasons } from "@/lib/repositories/seasons";
import { listTeams } from "@/lib/repositories/teams";
import { listTournaments } from "@/lib/repositories/tournaments";

export const metadata = { title: "New match" };

export default async function CreateMatchPage() {
  const { user, allowed } = await requirePagePermission("matches:manage");
  if (!allowed) return <AccessDenied />;
  const data = user.preview ? null : await load(async () => {
    const [seasons, tournaments, teams, scorers] = await Promise.all([listSeasons(), listTournaments({}), listTeams({}), listScorerOptions()]);
    const seasonName = new Map(seasons.map((s) => [s.id, s.name]));
    return {
      tournaments: tournaments.filter((t) => t.status === "upcoming" || t.status === "ongoing").map((t) => ({
        id: t.id, name: t.name, seasonName: seasonName.get(t.seasonId) ?? t.seasonId, oversPerInnings: t.oversPerInnings, teamIds: t.participatingTeamIds, venues: t.venues.map((v) => v.name),
      })),
      teams: teams.map((t) => ({ id: t.id, name: t.name })), scorers,
    };
  });
  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href="/admin/matches">Matches</BackLink>
      <div className="mt-3"><PageTitle title="New match" description="Teams come from the tournament. Overs, points and scoring rules are copied from the tournament." /></div>
      <Card className="mt-6"><CardContent className="p-5">
        {data === null ? <LoadError preview={user.preview} /> : data.tournaments.length === 0 ? <p className="text-chalk-mute">There is no upcoming or ongoing tournament with teams yet. Create one under Tournaments first.</p> : <MatchForm tournaments={data.tournaments} teams={data.teams} scorers={data.scorers} />}
      </CardContent></Card>
    </div>
  );
}
