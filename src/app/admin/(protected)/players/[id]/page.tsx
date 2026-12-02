import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { RemoteImage } from "@/components/shared/remote-image";
import { BackLink, DefList, LoadError, load, PageTitle, ParticipationBadge, PlayerStatusBadge, RegistrationBadge, SeasonStatusBadge } from "@/components/admin/league/page-kit";
import { PlayerFormDialog } from "@/components/admin/league/player-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { BATTING_STYLE_LABELS, BOWLING_STYLE_LABELS, PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { getPlayer, getPlayerPrivate, listPlayerSeasons, listSquadHistory } from "@/lib/repositories/players";
import { listSeasons } from "@/lib/repositories/seasons";
import { getTeamsByIds } from "@/lib/repositories/teams";
import { formatDate } from "@/lib/utils/format";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Player" };

export default async function PlayerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("league:read");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;
  // Private contact details are only loaded for roles that may manage players (server-side, not just hidden in the UI).
  const canManage = can(user.role, "players:manage");

  const data = await load(async () => {
    const player = await getPlayer(id.data);
    if (!player) return { found: false as const };
    const [priv, seasonPlayers, seasons] = await Promise.all([canManage ? getPlayerPrivate(player.id) : Promise.resolve(null), listPlayerSeasons(player.id), listSeasons()]);
    const teams = new Map((await getTeamsByIds(seasonPlayers.flatMap((s) => [s.teamId]).filter((x): x is string => Boolean(x)))).map((t) => [t.id, t.name]));
    const histories = new Map(await Promise.all(seasonPlayers.map(async (s) => [s.id, await listSquadHistory(s.id)] as const)));
    return { found: true as const, player, priv, seasonPlayers, seasons, teams, histories };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href="/admin/players">All players</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();
  const { player, priv, seasonPlayers, seasons, teams, histories } = data;
  const seasonById = new Map(seasons.map((s) => [s.id, s]));
  const rows = [...seasonPlayers].sort((a, b) => (seasonById.get(b.seasonId)?.startDate ?? "").localeCompare(seasonById.get(a.seasonId)?.startDate ?? ""));
  const teamLabel = (t: string | null) => (t ? teams.get(t) ?? t : "player pool");

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href="/admin/players">All players</BackLink>
      <div className="mt-3"><PageTitle title={player.fullName} badges={<PlayerStatusBadge status={player.status} />} actions={canManage ? <PlayerFormDialog player={player} privateProfile={priv} /> : null} /></div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Public profile</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div><div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-md border border-chalk/15 bg-pitch-950"><RemoteImage src={player.profileImageUrl} alt={`Photograph of ${player.fullName}`} width={112} height={112} className="h-full w-full object-cover" fallback={<span className="px-1 text-center text-xs text-chalk-mute">{player.profileImageUrl ? "Link not loading" : "No photo"}</span>} /></div><p className="mt-2 text-xs text-chalk-mute">A link to a picture hosted elsewhere. Change it with Edit player.</p></div>
            <DefList items={[
              ["Role", PLAYING_ROLE_LABELS[player.playingRole]], ["Village", player.village], ["Batting", BATTING_STYLE_LABELS[player.battingStyle]], ["Bowling", BOWLING_STYLE_LABELS[player.bowlingStyle]],
              ["Preferred jersey", player.jerseyNumber === null ? "" : `#${player.jerseyNumber}`],
            ]} />
            {player.biography ? <p className="whitespace-pre-line text-chalk-dim">{player.biography}</p> : null}
            {player.previousExperience ? <div><p className="text-sm text-chalk-mute">Previous experience</p><p className="whitespace-pre-line text-chalk-dim">{player.previousExperience}</p></div> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Private details</CardTitle></CardHeader>
          <CardContent>
            {priv ? <DefList items={[["Mobile", priv.phoneNumber], ["Email", priv.email ?? ""], ["Date of birth", priv.dateOfBirth ? formatDate(`${priv.dateOfBirth}T00:00:00+06:00`) : ""], ["Address", priv.address]]} />
              : <p className="text-chalk-mute">{canManage ? "No private details are on file." : "Your role cannot view contact details."}</p>}
            <p className="mt-4 text-xs text-chalk-mute">These are never shown on the public site and cannot be read from the browser.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Season history</CardTitle></CardHeader>
        <CardContent>
          {rows.length === 0 ? <p className="text-chalk-mute">Not enrolled in any season yet.</p> : (
            <ul className="space-y-5">
              {rows.map((s) => {
                const season = seasonById.get(s.seasonId);
                const events = histories.get(s.id) ?? [];
                return (
                  <li key={s.id} className="rounded-md border border-chalk/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/admin/seasons/${s.seasonId}/players`} className="font-medium hover:text-gold">{season?.name ?? s.seasonId}</Link>
                      <span className="flex flex-wrap gap-1.5">{season ? <SeasonStatusBadge status={season.status} /> : null}<RegistrationBadge status={s.registrationStatus} /><ParticipationBadge status={s.participationStatus} /></span>
                    </div>
                    <p className="mt-2 text-sm text-chalk-dim">Team: {s.teamId ? <Link className="text-gold hover:underline" href={`/admin/teams/${s.teamId}`}>{teamLabel(s.teamId)}</Link> : "none"} · Jersey: {s.jerseyNumber ?? "—"}</p>
                    {events.length ? (
                      <ul className="mt-3 space-y-1 border-l border-chalk/15 pl-4 text-sm text-chalk-mute">
                        {events.map((e) => <li key={e.id}>{e.at ? formatDate(e.at) : ""}: {e.type === "add" ? `joined ${teamLabel(e.toTeamId)}` : e.type === "remove" ? `left ${teamLabel(e.fromTeamId)}` : `moved from ${teamLabel(e.fromTeamId)} to ${teamLabel(e.toTeamId)}`}</li>)}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-5 text-sm text-chalk-mute">Season-wise batting and bowling statistics will appear here once matches are scored (Phase 5) and stats are built (Phase 7).</p>
        </CardContent>
      </Card>
    </div>
  );
}
