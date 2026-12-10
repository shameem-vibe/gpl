"use client";
import { RemoteImage } from "@/components/shared/remote-image";
import { Gavel, Wifi, WifiOff } from "lucide-react";
import { useMemo } from "react";
import { Badge, LiveBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { AUCTION_RUN_LABELS, CATEGORY_LABELS } from "@/lib/constants/auction";
import { teamTheme } from "@/lib/utils/team-theme";
import { cn } from "@/lib/utils/cn";
import { formatBdt, formatDate, formatTime } from "@/lib/utils/format";
import type { PublicAuction, PublicAuctionPlayer } from "@/types/auction";
import { useLiveAuction } from "@/components/public/auction/use-live-auction";

const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("");

export function AuctionView({ initial }: { initial: PublicAuction }) {
  const { data: a, mode } = useLiveAuction(initial);
  const teams = useMemo(() => new Map(a.teams.map((t) => [t.teamId, t])), [a.teams]);
  const cur = a.current;
  const leader = cur?.leadingTeamId ? teams.get(cur.leadingTeamId) : null;
  const total = a.stats.total - a.stats.inactive;
  const done = a.stats.sold + a.stats.unsold;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const boughtBy = (teamId: string) => a.sold.filter((p) => p.soldToTeamId === teamId).sort((x, y) => (x.soldSeq ?? 0) - (y.soldSeq ?? 0));

  return (
    <div className="container py-10 md:py-14">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-chalk-dim">{a.seasonName}{a.venue ? ` · ${a.venue}` : ""}{a.scheduledAt ? ` · ${formatDate(a.scheduledAt)}, ${formatTime(a.scheduledAt)}` : ""}</p>
          <h1 className="mt-1 text-5xl md:text-7xl">{a.name}</h1>
        </div>
        <div className="flex items-center gap-3">
          {a.status === "live" ? <LiveBadge /> : <Badge variant={a.status === "completed" ? "win" : "gold"}>{AUCTION_RUN_LABELS[a.status]}</Badge>}
          {a.status !== "completed" ? <span className="flex items-center gap-1.5 text-xs text-chalk-mute" role="status">{mode === "live" ? <Wifi className="h-3.5 w-3.5 text-win" aria-hidden /> : <WifiOff className="h-3.5 w-3.5" aria-hidden />}{mode === "live" ? "Live updates" : "Updating every few seconds"}</span> : null}
        </div>
      </div>
      {a.description ? <p className="mt-3 max-w-3xl text-chalk-dim">{a.description}</p> : null}

      <div className="mt-6" role="progressbar" aria-label="Auction progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="flex justify-between text-sm text-chalk-mute"><span>{done} of {total} players auctioned</span><span className="tabular-nums">{a.stats.sold} sold · {a.stats.unsold} unsold</span></div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-pitch-700"><div className="h-full bg-gold transition-all duration-500" style={{ width: `${pct}%` }} /></div>
      </div>

      <section aria-label="Player on the block" aria-live="polite" className={cn("mt-8 overflow-hidden rounded-lg border bg-pitch-950", cur?.phase === "bidding" ? "border-live/50" : "border-gold/30")}>
        {cur ? (
          <div className="grid gap-6 p-6 md:grid-cols-[15rem_1fr] md:p-10">
            <div className="relative mx-auto aspect-[3/4] w-52 overflow-hidden rounded-lg bg-pitch-700 md:w-full">
              <RemoteImage src={cur.player.imageUrl} alt={cur.player.name} width={480} height={640} className="h-full w-full object-cover" priority
                fallback={<span aria-hidden className="flex h-full items-center justify-center font-display text-8xl text-gold">{initials(cur.player.name)}</span>} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">{cur.phase === "bidding" ? <LiveBadge /> : <Badge variant="gold">Up next</Badge>}<Badge>{CATEGORY_LABELS[cur.player.category]}</Badge>{cur.player.priceCategoryName ? <Badge variant="gold">Category {cur.player.priceCategoryName}</Badge> : null}</div>
              <h2 className="mt-3 text-5xl leading-none md:text-7xl">{cur.player.name}</h2>
              <p className="mt-2 text-lg text-chalk-dim">{cur.player.village ? `${cur.player.village} · ` : ""}{cur.player.role.replace("_", "-")}{cur.player.battingStyle ? ` · ${cur.player.battingStyle}` : ""}{cur.player.bowlingStyle ? ` · ${cur.player.bowlingStyle}` : ""}</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-[1.4fr_1fr]">
                <div className="rounded-lg border border-gold/30 bg-pitch-900 p-5"><p className="text-sm text-chalk-mute">{cur.bid === null ? "Base price" : "Current bid"}</p><p className="font-display text-7xl tabular-nums text-gold md:text-8xl">{formatBdt(cur.bid ?? cur.player.basePrice)}</p></div>
                <div className="rounded-lg border border-chalk/10 p-5"><p className="text-sm text-chalk-mute">{leader ? "Highest bidder" : "No bids yet"}</p>
                  {leader ? <p className="mt-1 flex items-center gap-2 text-3xl"><span className="rounded px-3 py-0.5" style={teamTheme(leader.primaryColor).surface}>{leader.name}</span></p> : <p className="mt-1 text-xl text-chalk-dim">Base {formatBdt(cur.player.basePrice)}</p>}
                  <p className="mt-2 text-sm text-chalk-mute">{cur.bidCount} bid{cur.bidCount === 1 ? "" : "s"}</p></div>
              </div>
              {cur.recent.length ? <ol className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Recent bids">{cur.recent.map((b, i) => <li key={i} className="rounded border border-chalk/10 px-2.5 py-1 tabular-nums text-chalk-dim">{teams.get(b.teamId)?.shortName ?? "?"} {formatBdt(b.amount)}</li>)}</ol> : null}
            </div>
          </div>
        ) : (
          <div className="p-10 text-center"><Gavel className="mx-auto h-10 w-10 text-gold" aria-hidden />
            <h2 className="mt-3 text-4xl">{a.status === "live" ? "Waiting for the next player" : a.status === "paused" ? "The auction is paused" : a.status === "completed" ? "The auction is complete" : "The auction has not started"}</h2>
            <p className="mt-2 text-chalk-mute">{a.status === "scheduled" || a.status === "ready" ? "This page updates by itself when bidding begins." : a.status === "live" ? "Stay on this page. The next player will appear here." : ""}</p></div>
        )}
      </section>

      <section className="mt-12" aria-labelledby="teams-h">
        <h2 id="teams-h" className="text-4xl">Teams</h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {a.teams.map((t) => { const got = boughtBy(t.teamId); return (
            <li key={t.teamId} style={teamTheme(t.primaryColor).surface} className={cn("overflow-hidden rounded-lg border-2", cur?.leadingTeamId === t.teamId ? "ring-4 ring-gold ring-offset-2 ring-offset-pitch-900" : "")}>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3"><h3 className="text-2xl">{t.name}</h3>{t.remainingPurse !== null ? <div className="text-right"><p className="text-xs opacity-80">Purse left</p><p className="font-display text-2xl tabular-nums">{formatBdt(t.remainingPurse)}</p></div> : null}</div>
                <p className="mt-1 text-sm tabular-nums opacity-80">{got.length} player{got.length === 1 ? "" : "s"} bought{t.spent !== null ? ` · ${formatBdt(t.spent)} spent` : ""}</p>
                {got.length ? <ul className="mt-3 divide-y divide-[rgb(128_128_128/0.35)] text-sm">{got.map((p) => <li key={p.id} className="flex justify-between gap-3 py-1.5"><span className="truncate">{p.name}</span><span className="tabular-nums opacity-90">{formatBdt(p.soldPrice ?? 0)}</span></li>)}</ul> : null}
              </div>
            </li>); })}
        </ul>
      </section>

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <PlayerResults id="sold-h" title="Sold" empty="No players have been sold yet." players={a.sold} teams={teams} sold />
        <PlayerResults id="unsold-h" title="Unsold" empty="No unsold players." players={a.unsold} teams={teams} />
      </div>

      {a.rulesText ? <section className="mt-12" aria-labelledby="rules-h"><h2 id="rules-h" className="text-4xl">Auction rules</h2><p className="mt-3 max-w-3xl whitespace-pre-line text-chalk-dim">{a.rulesText}</p>
        <p className="mt-3 text-sm text-chalk-mute">Minimum raise {formatBdt(a.minBidIncrement)} · squads of {a.minSquadSize} to {a.maxSquadSize} players.</p></section> : null}
    </div>
  );
}

function PlayerResults({ id, title, empty, players, teams, sold }: { id: string; title: string; empty: string; players: PublicAuctionPlayer[]; teams: Map<string, { name: string }>; sold?: boolean }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-4xl">{title} <span className="text-chalk-mute">({players.length})</span></h2>
      {players.length === 0 ? <div className="mt-5"><EmptyState icon={Gavel} title={empty} description="This list updates as the auction goes on." /></div> : (
        <ul className="mt-5 divide-y divide-chalk/10 rounded-lg border border-chalk/10">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3">
              <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pitch-700 font-display text-lg text-gold">{initials(p.name)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block text-sm text-chalk-mute">{CATEGORY_LABELS[p.category]}{p.priceCategoryName ? ` · Cat. ${p.priceCategoryName}` : ""}{sold ? ` · ${teams.get(p.soldToTeamId ?? "")?.name ?? ""}` : ` · base ${formatBdt(p.basePrice)}`}</span></span>
              {sold ? <span className="text-right"><span className="block font-display text-2xl tabular-nums text-gold">{formatBdt(p.soldPrice ?? 0)}</span><span className="block text-xs text-chalk-mute">#{p.soldSeq} · {p.bidCount} bids</span></span> : null}
            </li>))}
        </ul>)}
    </section>
  );
}
