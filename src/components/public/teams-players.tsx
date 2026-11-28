import Link from "next/link";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { StorageImage } from "@/components/shared/storage-image";
import { PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import type { PlayerPublicProfile, PublicTeam } from "@/types/league";

export function TeamLogo({ team, size = 56 }: { team: Pick<PublicTeam, "name" | "shortName" | "logoUrl" | "primaryColor">; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-pitch-950 font-display text-chalk-dim" style={{ width: size, height: size, boxShadow: `inset 0 0 0 2px ${team.primaryColor}` }}>
      {team.logoUrl ? <StorageImage src={team.logoUrl} alt={`${team.name} logo`} width={size} height={size} className="h-full w-full object-cover" /> : <span aria-hidden>{team.shortName}</span>}
    </span>
  );
}

export function TeamGrid({ teams }: { teams: PublicTeam[] }) {
  if (!teams.length) return <EmptyState icon={Users} title="Teams are not announced yet" description="Squads will be listed after the player auction." />;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {teams.map((t) => (
        <li key={t.id}>
          <Link href={`/teams/${t.id}`} className="flex h-full flex-col overflow-hidden rounded-lg border border-chalk/10 bg-pitch-800/50 hover:border-gold/50">
            <div className="h-2" style={{ background: t.primaryColor }} aria-hidden />
            <div className="flex items-center gap-4 p-5">
              <TeamLogo team={t} />
              <div className="min-w-0"><h3 className="truncate text-2xl">{t.name}</h3><p className="text-sm text-chalk-mute">{t.shortName}</p></div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PlayerAvatar({ player, size = 48 }: { player: Pick<PlayerPublicProfile, "fullName" | "profileImageUrl">; size?: number }) {
  const initials = player.fullName.split(" ").map((w) => w[0]).slice(0, 2).join("");
  return (
    <span aria-hidden={!player.profileImageUrl} className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-pitch-700 font-display text-gold" style={{ width: size, height: size, fontSize: size / 2.4 }}>
      {player.profileImageUrl ? <StorageImage src={player.profileImageUrl} alt={player.fullName} width={size} height={size} className="h-full w-full object-cover" /> : initials}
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
