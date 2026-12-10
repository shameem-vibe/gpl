import Link from "next/link";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { RemoteImage } from "@/components/shared/remote-image";
import { PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { teamTheme } from "@/lib/utils/team-theme";
import type { PlayerPublicProfile, PublicTeam } from "@/types/league";

/** `ring` overrides the outline colour, used when the logo sits on a block already filled with the team colour. */
export function TeamLogo({ team, size = 56, ring }: { team: Pick<PublicTeam, "name" | "shortName" | "logoUrl" | "primaryColor">; size?: number; ring?: string }) {
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-pitch-950 font-display text-chalk-dim" style={{ width: size, height: size, boxShadow: `inset 0 0 0 2px ${ring ?? teamTheme(team.primaryColor).bg}` }}>
      <RemoteImage src={team.logoUrl} alt={`${team.name} logo`} width={size} height={size} className="h-full w-full object-cover" fallback={<span aria-hidden>{team.shortName}</span>} />
    </span>
  );
}

export function TeamGrid({ teams }: { teams: PublicTeam[] }) {
  if (!teams.length) return <EmptyState icon={Users} title="Teams are not announced yet" description="Squads will be listed after the player auction." />;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {teams.map((t) => {
        const th = teamTheme(t.primaryColor);
        return (
          <li key={t.id}>
            <Link href={`/teams/${t.id}`} style={th.surface} className="flex h-full flex-col overflow-hidden rounded-lg border-2 transition hover:brightness-110 focus-visible:outline-offset-4">
              <div className="flex items-center gap-4 p-5">
                <TeamLogo team={t} ring={th.fg} />
                <div className="min-w-0"><h3 className="truncate text-2xl">{t.name}</h3><p className="text-sm opacity-80">{t.shortName}</p></div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function PlayerAvatar({ player, size = 48 }: { player: Pick<PlayerPublicProfile, "fullName" | "profileImageUrl">; size?: number }) {
  const initials = player.fullName.split(" ").map((w) => w[0]).slice(0, 2).join("");
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-pitch-700 font-display text-gold" style={{ width: size, height: size, fontSize: size / 2.4 }}>
      <RemoteImage src={player.profileImageUrl} alt={player.fullName} width={size} height={size} className="h-full w-full object-cover" fallback={<>{initials}</>} />
    </span>
  );
}

export function PlayerList({ players }: { players: PlayerPublicProfile[] }) {
  if (!players.length) return <EmptyState icon={Users} title="No players yet" description="Registered players will appear here once approved." />;
  return (
    <ul className="divide-y divide-chalk/10 rounded-lg border border-chalk/10">
      {players.map((p) => (
        <li key={p.id}>
          <Link href={`/players/${p.id}`} className="flex items-center gap-4 p-4 hover:bg-pitch-800/60">
            <PlayerAvatar player={p} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-lg font-medium">{p.fullName}</span>
              <span className="block text-sm text-chalk-mute">{p.village}</span>
            </span>
            <span className="text-sm text-chalk-dim">{PLAYING_ROLE_LABELS[p.playingRole]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
