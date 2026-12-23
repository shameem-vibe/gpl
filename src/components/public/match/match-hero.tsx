import { TeamBadge } from "@/components/public/match/team-badge";
import type { PublicTeam } from "@/types/league";
import { teamTheme } from "@/lib/utils/team-theme";

type Side = { id: string; name: string; team: PublicTeam | null | undefined };

/** The big "A v B" heading of the match page: both teams in their own colours with their logos. It is the page's h1. */
export function MatchHero({ a, b }: { a: Side; b: Side }) {
  const side = (s: Side) => {
    const th = teamTheme(s.team?.primaryColor);
    return (
      <span className="flex min-w-0 items-center gap-4 rounded-2xl border-2 px-4 py-4 shadow-xl shadow-black/30 md:justify-center md:gap-5 md:px-6 md:py-6" style={{ background: th.gradient, color: th.fg, borderColor: th.bg }}>
        <TeamBadge name={s.name} shortName={s.team?.shortName} logoUrl={s.team?.logoUrl} color={s.team?.primaryColor} size={72} className="md:!h-24 md:!w-24" />
        <span className="min-w-0 break-words text-2xl font-semibold leading-tight md:text-3xl lg:text-5xl">{s.name}</span>
      </span>
    );
  };
  return (
    <h1 className="mt-4 grid grid-cols-1 items-center gap-2 md:grid-cols-[1fr_auto_1fr] md:gap-5">
      {side(a)}
      <span aria-label="versus" className="flex h-11 w-11 items-center justify-self-center justify-center rounded-full border-2 border-gold bg-pitch-950 font-display text-base text-gold shadow-lg md:h-14 md:w-14 md:text-xl">VS</span>
      {side(b)}
    </h1>
  );
}
