"use client";
import { SoldPosterButton } from "@/components/admin/auction/sold-poster-button";
import { buildSoldPoster } from "@/domain/sold-poster";
import { PLAYING_ROLE_BN } from "@/lib/constants/registration-bn";
import { Gavel, Pause, Play, RotateCcw, WifiOff } from "lucide-react";
import { RemoteImage } from "@/components/shared/remote-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge, LiveBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RunStatusBadge } from "@/components/admin/auction/auction-bits";
import { nextMinimumBid } from "@/domain/auction-rules";
import { CATEGORY_LABELS } from "@/lib/constants/auction";
import { apiRequest } from "@/lib/client/api";
import { cn } from "@/lib/utils/cn";
import { formatBdt } from "@/lib/utils/format";
import type { AdminAuctionState } from "@/lib/repositories/auction-views";
import type { AuctionPlayer } from "@/types/auction";

type Dlg = null | "start" | "pause" | "complete" | "sell" | "unsold" | "cancel" | "undo";
const newKey = () => crypto.randomUUID().replace(/-/g, "");
const POLL_MS = 2500;

export function LiveRoom({ initial, canOperate, canBid, followLines = [] }: { initial: AdminAuctionState; canOperate: boolean; canBid: boolean; followLines?: string[] }) {
  const [s, setS] = useState(initial);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [undoing, setUndoing] = useState<AuctionPlayer | null>(null);
  const [q, setQ] = useState("");
  const seq = useRef(initial.auction.eventSeq);
  const key = useRef<{ sig: string; key: string } | null>(null);
  const a = s.auction, cur = a.current, id = a.id, base = `/api/admin/auctions/${id}`;
  const live = a.status === "live", running = live || a.status === "paused";
  const teamName = useMemo(() => new Map(s.teams.map((t) => [t.teamId, t])), [s.teams]);

  const refresh = useCallback(async () => {
    try {
      const r = await apiRequest<AdminAuctionState | { unchanged: true; eventSeq: number }>("GET", `/api/admin/auctions/${id}/state?since=${seq.current}`);
      setOnline(true);
      if (!("unchanged" in r)) { seq.current = r.auction.eventSeq; setS(r); }
    } catch { setOnline(false); }
  }, [id]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  /** Runs one server action, then pulls the new state. Never overlaps with another action. */
  async function act<T>(path: string, body: unknown, done?: (r: T) => void) {
    if (busy) return;
    setBusy(true); setError(null); setNotice(null);
    try { const r = await apiRequest<T>("POST", `${base}/${path}`, body); done?.(r); setDlg(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); setDlg(null); }
    finally { setBusy(false); seq.current = -1; await refresh(); }
  }

  const minBid = cur ? nextMinimumBid(a.rules, cur) : 0;
  const amt = Number(amount.replace(/[^0-9]/g, ""));
  const team = teamId ? teamName.get(teamId) : null;
  const leader = cur?.leadingTeamId ? teamName.get(cur.leadingTeamId) : null;
  // Pre-fill the next legal amount whenever the highest bid moves.
  useEffect(() => { if (cur?.phase === "bidding") setAmount(String(nextMinimumBid(a.rules, cur))); }, [cur?.round, cur?.bid, cur?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!cur) { setTeamId(null); setAmount(""); } }, [cur]);

  const reasonWhyNot = (t: AdminAuctionState["teams"][number]): string | null => {
    if (!cur) return null;
    if (cur.leadingTeamId === t.teamId) return "Leading";
    if (t.maxBid === null) return "Cannot bid";
    if (t.maxBid < minBid) return "Cannot afford";
    return null;
  };
  const bidProblem = !team ? "Choose a team." : !amount || !Number.isInteger(amt) || amt <= 0 ? "Enter an amount." : amt < minBid ? `Minimum is ${formatBdt(minBid)}.` : team.maxBid !== null && amt > team.maxBid ? `${team.shortName} can bid at most ${formatBdt(team.maxBid)}.` : null;

  function submitBid() {
    if (!cur || !team || bidProblem || busy) return;
    const sig = `${cur.round}|${team.teamId}|${amt}`;
    if (key.current?.sig !== sig) key.current = { sig, key: newKey() }; // same attempt = same key, so a retry can never double-count
    const k = key.current.key;
    void act("live/bid", { playerId: cur.player.playerId, round: cur.round, teamId: team.teamId, amount: amt, requestKey: k }, () => { key.current = null; setNotice(`${team.name} bid ${formatBdt(amt)}`); });
  }

  const pending = s.players.filter((p) => p.status === "pending");
  const unsold = s.players.filter((p) => p.status === "unsold");
  const filtered = pending.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const suggested = s.players.find((p) => p.playerId === s.suggestedNextId) ?? null;
  const lotRef = cur ? { playerId: cur.player.playerId, round: cur.round } : null;
  const done = a.stats.sold + a.stats.unsold;
  const recentSales = s.players.filter((p) => p.status === "sold").sort((x, y) => (y.soldSeq ?? 0) - (x.soldSeq ?? 0)).slice(0, 5);

  const pickRow = (p: AuctionPlayer, label = "Bring up") => (
    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="text-xs text-chalk-mute">{CATEGORY_LABELS[p.category]}{p.priceCategoryName ? ` · Cat. ${p.priceCategoryName}` : ""} · base {formatBdt(p.basePrice)}{p.priority ? " · priority" : ""}</span></span>
      {canOperate && live && !cur ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void act("live/select", { playerId: p.playerId })}>{label}</Button> : null}
    </li>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><RunStatusBadge status={a.status} /><span className="text-chalk-dim tabular-nums">{done} of {a.stats.total - a.stats.inactive} players done</span></div>
        <div className="flex flex-wrap items-center gap-2">
          {!online ? <Badge variant="live"><WifiOff className="h-3.5 w-3.5" aria-hidden />Reconnecting…</Badge> : null}
          {canOperate && a.status === "ready" ? <Button onClick={() => setDlg("start")} disabled={busy}><Play className="h-4 w-4" aria-hidden />Start auction</Button> : null}
          {canOperate && live ? <Button variant="outline" onClick={() => setDlg("pause")} disabled={busy}><Pause className="h-4 w-4" aria-hidden />Pause</Button> : null}
          {canOperate && a.status === "paused" ? <Button onClick={() => void act("control", { action: "resume" })} disabled={busy}><Play className="h-4 w-4" aria-hidden />Resume</Button> : null}
          {canOperate && running ? <Button variant="ghost" onClick={() => setDlg("complete")} disabled={busy || Boolean(cur)} title={cur ? "Finish the active player first" : undefined}>Complete auction</Button> : null}
        </div>
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice && !error ? <Alert variant="success">{notice}</Alert> : null}
      {a.status === "paused" ? <Alert variant="info">The auction is paused. Bids are not accepted until you resume.</Alert> : null}
      {!running ? <Alert variant="info">{a.status === "ready" ? "The auction is ready. Start it when the room is set." : a.status === "completed" ? "This auction is complete. See the reports for results." : "The auction room opens when the auction is started."}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {/* ---- the block ---- */}
          <section aria-label="Player on the block" className={cn("overflow-hidden rounded-lg border bg-pitch-950", cur?.phase === "bidding" ? "border-live/50" : "border-gold/30")}>
            {cur ? (
              <div className="grid gap-6 p-5 md:grid-cols-[14rem_1fr] md:p-8">
                <div className="relative mx-auto aspect-[3/4] w-48 overflow-hidden rounded-lg bg-pitch-700 md:w-full">
                  <RemoteImage src={cur.player.imageUrl} alt={cur.player.name} width={448} height={597} className="h-full w-full object-cover" priority
                    fallback={<span aria-hidden className="flex h-full items-center justify-center font-display text-7xl text-gold">{cur.player.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">{cur.phase === "bidding" ? <LiveBadge /> : <Badge variant="gold">On the block</Badge>}<Badge>{CATEGORY_LABELS[cur.player.category]}</Badge>{cur.player.priceCategoryName ? <Badge variant="gold">Category {cur.player.priceCategoryName}</Badge> : null}</div>
                  <h2 className="mt-3 text-4xl leading-tight md:text-6xl">{cur.player.name}</h2>
                  <p className="mt-1 text-chalk-dim">{cur.player.village ? `${cur.player.village} · ` : ""}{cur.player.role.replace("_", "-")}</p>
                  <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm"><div><dt className="text-chalk-mute">Batting</dt><dd>{cur.player.battingStyle || "—"}</dd></div><div><dt className="text-chalk-mute">Bowling</dt><dd>{cur.player.bowlingStyle || "—"}</dd></div><div><dt className="text-chalk-mute">Base price</dt><dd className="tabular-nums">{formatBdt(cur.player.basePrice)}</dd></div></dl>
                  <div className="mt-5 rounded-lg border border-gold/30 bg-pitch-900 p-4" aria-live="polite">
                    <p className="text-sm text-chalk-mute">{cur.bid === null ? "No bids yet" : "Highest bid"}</p>
                    <p className="font-display text-6xl tabular-nums text-gold md:text-8xl">{formatBdt(cur.bid ?? cur.player.basePrice)}</p>
                    {leader ? <p className="mt-1 flex items-center gap-2 text-xl"><span aria-hidden className="h-4 w-2 rounded-sm" style={{ background: leader.primaryColor }} />{leader.name}<span className="text-sm text-chalk-mute">· {cur.bidCount} bid{cur.bidCount === 1 ? "" : "s"}</span></p> : <p className="mt-1 text-chalk-mute">Waiting for the opening bid at base price.</p>}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center"><Gavel className="mx-auto h-10 w-10 text-gold" aria-hidden /><h2 className="mt-3 text-3xl">{live ? "Choose the next player" : a.status === "paused" ? "Paused" : "No player on the block"}</h2>
                {live && canOperate ? (suggested ? <div className="mt-4"><p className="text-chalk-mute">Next in order</p><p className="text-2xl">{suggested.name}</p><Button className="mt-3" size="lg" disabled={busy} onClick={() => void act("live/select", { playerId: suggested.playerId })}>Bring up {suggested.name}</Button></div> : <p className="mt-2 text-chalk-mute">No pending players. Bring back unsold players, or complete the auction.</p>) : null}
              </div>
            )}
          </section>

          {/* ---- bidding controls ---- */}
          {cur && canOperate && cur.phase === "ready" && live ? (
            <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5"><p>Show the player, then open bidding.</p><div className="flex gap-2"><Button size="lg" disabled={busy} onClick={() => void act("live/open", lotRef)}>Open bidding</Button><Button variant="outline" disabled={busy} onClick={() => setDlg("unsold")}>Mark unsold</Button><Button variant="ghost" disabled={busy} onClick={() => { setReason(""); setDlg("cancel"); }}>Cancel round</Button></div></CardContent></Card>
          ) : null}

          {cur && cur.phase === "bidding" && (canBid || canOperate) ? (
            <Card>
              <CardHeader><CardTitle>Register a bid</CardTitle><span className="text-sm text-chalk-mute">Minimum {formatBdt(minBid)}</span></CardHeader>
              <CardContent className="space-y-4">
                {canBid ? (<>
                  <div role="radiogroup" aria-label="Bidding team" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {s.teams.map((t) => { const why = reasonWhyNot(t); return (
                      <button key={t.teamId} type="button" role="radio" aria-checked={teamId === t.teamId} disabled={Boolean(why) || busy} onClick={() => setTeamId(t.teamId)}
                        className={cn("rounded-lg border p-3 text-left transition-colors disabled:opacity-40", teamId === t.teamId ? "border-gold bg-gold/10" : "border-chalk/15 hover:border-gold/50")}>
                        <span className="flex items-center gap-2 font-medium"><span aria-hidden className="h-3 w-1.5 rounded-sm" style={{ background: t.primaryColor }} />{t.name}</span>
                        <span className="mt-1 block text-xs text-chalk-mute tabular-nums">{why ?? `Max ${formatBdt(t.maxBid ?? 0)}`}</span>
                      </button>); })}
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-40 flex-1"><label htmlFor="bid-amount" className="mb-1.5 block text-sm font-medium text-chalk-dim">Bid amount (৳)</label>
                      <Input id="bid-amount" inputMode="numeric" className="h-14 text-2xl tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitBid(); } }} disabled={busy} /></div>
                    <div className="flex flex-wrap gap-2">{a.rules.quickIncrements.map((inc) => <Button key={inc} type="button" variant="outline" disabled={busy} onClick={() => setAmount(String((cur.bid ?? cur.player.basePrice) + inc))}>+{formatBdt(inc)}</Button>)}<Button type="button" variant="ghost" disabled={busy} onClick={() => setAmount(String(minBid))}><RotateCcw className="h-4 w-4" aria-hidden />Minimum</Button></div>
                  </div>
                  {bidProblem && (team || amount) ? <p className="text-sm text-chalk-mute" role="status">{bidProblem}</p> : null}
                  <Button size="lg" className="w-full" onClick={submitBid} disabled={busy || Boolean(bidProblem) || !live}>{busy ? "Working…" : team && !bidProblem ? `Confirm ${formatBdt(amt)} for ${team.name}` : "Confirm bid"}</Button>
                </>) : <p className="text-chalk-mute">You can run the lot but do not have permission to register bids.</p>}
                {canOperate ? (
                  <div className="flex flex-wrap gap-2 border-t border-chalk/10 pt-4">
                    <Button variant="primary" disabled={busy || cur.bid === null || !live} onClick={() => setDlg("sell")}><Gavel className="h-4 w-4" aria-hidden />Sell to {leader?.shortName ?? "highest bidder"}</Button>
                    <Button variant="outline" disabled={busy || cur.bidCount > 0 || !live} title={cur.bidCount > 0 ? "There are bids. Sell, or cancel the round." : undefined} onClick={() => setDlg("unsold")}>Mark unsold</Button>
                    <Button variant="ghost" disabled={busy} onClick={() => { setReason(""); setDlg("cancel"); }}>Cancel round</Button>
                  </div>) : null}
              </CardContent>
            </Card>
          ) : null}

          {s.currentBids.length ? (
            <Card><CardHeader><CardTitle>Bids for this player</CardTitle></CardHeader><CardContent>
              <ol className="divide-y divide-chalk/10 text-sm">{s.currentBids.map((b) => (
                <li key={b.id} className="flex items-center justify-between py-2"><span className="flex items-center gap-2"><span className="tabular-nums text-chalk-mute">#{b.seq}</span>{teamName.get(b.teamId)?.name ?? b.teamId}</span><span className="tabular-nums">{formatBdt(b.amount)} <span className="text-xs text-chalk-mute">{b.status === "accepted" ? "leading" : b.status}</span></span></li>))}</ol>
            </CardContent></Card>) : null}
        </div>

        {/* ---- side column ---- */}
        <div className="space-y-6">
          <Card><CardHeader><CardTitle>Team budgets</CardTitle></CardHeader><CardContent>
            <ul className="space-y-2">{s.teams.map((t) => (
              <li key={t.teamId} className={cn("rounded-md border p-3", cur?.leadingTeamId === t.teamId ? "border-gold bg-gold/10" : "border-chalk/10")}>
                <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 font-medium"><span aria-hidden className="h-3 w-1.5 rounded-sm" style={{ background: t.primaryColor }} />{t.name}</span><span className="font-display text-2xl tabular-nums text-gold">{formatBdt(t.remainingPurse)}</span></div>
                <p className="mt-1 text-xs text-chalk-mute tabular-nums">Squad {t.squadCount}/{a.rules.maxSquadSize} · bought {t.playersBought} · spent {formatBdt(t.spent)}{cur?.leadingTeamId === t.teamId ? " · highest bid" : ""}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-pitch-700" aria-hidden><div className="h-full bg-gold" style={{ width: `${Math.min(100, (t.squadCount / a.rules.maxSquadSize) * 100)}%` }} /></div>
              </li>))}</ul>
          </CardContent></Card>

          {running && canOperate ? (
            <Card><CardHeader><CardTitle>Players still to come ({pending.length})</CardTitle></CardHeader><CardContent>
              <Input aria-label="Search pending players" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
              <ul className="mt-2 max-h-72 divide-y divide-chalk/10 overflow-y-auto">{filtered.length ? filtered.slice(0, 60).map((p) => pickRow(p)) : <li className="py-4 text-center text-chalk-mute">No pending players.</li>}</ul>
            </CardContent></Card>) : null}

          {running && unsold.length ? (
            <Card><CardHeader><CardTitle>Unsold ({unsold.length})</CardTitle></CardHeader><CardContent>
              <ul className="max-h-60 divide-y divide-chalk/10 overflow-y-auto">{unsold.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span className="truncate">{p.name}</span>
                  {canOperate && a.rules.allowUnsoldReentry ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void act("live/reopen", { playerId: p.playerId })}>Bring back</Button> : null}</li>))}</ul>
            </CardContent></Card>) : null}

          {running && recentSales.length ? (
            <Card><CardHeader><CardTitle>Recent sales</CardTitle></CardHeader><CardContent>
              <ul className="divide-y divide-chalk/10 text-sm">{recentSales.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="text-xs text-chalk-mute tabular-nums">{teamName.get(p.soldToTeamId ?? "")?.shortName} · {formatBdt(p.soldPrice ?? 0)}</span></span>
                  <span className="flex shrink-0 items-center gap-2">
                  {(() => { const poster = buildSoldPoster(p, s.teams, a.name, PLAYING_ROLE_BN[p.role] ?? p.role); return poster ? <SoldPosterButton data={poster} followLines={followLines} label="Poster" /> : null; })()}
                  {canOperate ? <Button size="sm" variant="ghost" disabled={busy || Boolean(cur)} title={cur ? "Finish the player on the block first" : "Reverse this sale"} onClick={() => { setReason(""); setUndoing(p); setDlg("undo"); }}>Undo</Button> : null}
                  </span>
                </li>))}</ul>
            </CardContent></Card>) : null}

          <Card><CardHeader><CardTitle>Activity</CardTitle></CardHeader><CardContent>
            <ul className="max-h-60 space-y-1.5 overflow-y-auto text-sm">{s.events.map((e) => (
              <li key={e.id} className="flex justify-between gap-3"><span className="text-chalk-dim">{e.type.replace("_", " ")}{e.teamId ? ` · ${teamName.get(e.teamId)?.shortName ?? ""}` : ""}{e.amount !== null ? ` · ${formatBdt(e.amount)}` : ""}</span><span className="tabular-nums text-chalk-mute">#{e.seq}</span></li>))}</ul>
          </CardContent></Card>
        </div>
      </div>

      <ConfirmDialog open={dlg === "start"} onOpenChange={(o) => !o && setDlg(null)} title="Start the auction?" description="Rules, teams and the pool are locked once the auction starts." confirmLabel="Start auction" pending={busy} onConfirm={() => void act("control", { action: "start" })} />
      <ConfirmDialog open={dlg === "pause"} onOpenChange={(o) => !o && setDlg(null)} title="Pause the auction?" description="Bids are rejected until you resume. The player on the block stays on the block." confirmLabel="Pause" pending={busy} onConfirm={() => void act("control", { action: "pause" })} />
      <ConfirmDialog open={dlg === "complete"} onOpenChange={(o) => !o && setDlg(null)} title="Complete the auction?" description={`${pending.length} player${pending.length === 1 ? "" : "s"} have not been auctioned. Once completed the auction cannot be restarted.`} confirmLabel="Complete auction" danger pending={busy} onConfirm={() => void act("control", { action: "complete" })} />
      <ConfirmDialog open={dlg === "sell"} onOpenChange={(o) => !o && setDlg(null)} title="Sell this player?" description={cur && leader ? `${cur.player.name} goes to ${leader.name} for ${formatBdt(cur.bid ?? 0)}. The team's purse and squad are updated immediately.` : ""} confirmLabel="Sold" pending={busy}
        onConfirm={() => cur && leader && cur.bid !== null && void act("live/sell", { ...lotRef, expectedBidCount: cur.bidCount, teamId: leader.teamId, amount: cur.bid })} />
      <ConfirmDialog open={dlg === "unsold"} onOpenChange={(o) => !o && setDlg(null)} title="Mark unsold?" description={cur ? `${cur.player.name} receives no bid and leaves the block.` : ""} confirmLabel="Mark unsold" pending={busy} onConfirm={() => void act("live/unsold", lotRef)} />
      <Dialog open={dlg === "undo"} onOpenChange={(o) => !busy && !o && setDlg(null)}>
        <DialogContent title="Undo this sale?" description={undoing ? `${undoing.name} leaves ${teamName.get(undoing.soldToTeamId ?? "")?.name ?? "the team"}'s squad, the team gets ${formatBdt(undoing.soldPrice ?? 0)} back, and the player returns to the pool.` : ""}>
          <div className="space-y-4"><Input aria-label="Reason" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDlg(null)} disabled={busy}>Keep the sale</Button><Button variant="danger" disabled={busy || reason.trim().length < 5 || !undoing} onClick={() => undoing && void act("live/undo-sale", { playerId: undoing.playerId, round: undoing.round, reason: reason.trim() })}>Undo sale</Button></div></div>
        </DialogContent>
      </Dialog>
      <Dialog open={dlg === "cancel"} onOpenChange={(o) => !busy && !o && setDlg(null)}>
        <DialogContent title="Cancel this round?" description="All bids for this player are voided and nothing is charged. The player returns to the pool.">
          <div className="space-y-4"><Input aria-label="Reason" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDlg(null)} disabled={busy}>Keep going</Button><Button variant="danger" disabled={busy || reason.trim().length < 3} onClick={() => void act("live/cancel", { ...lotRef, reason: reason.trim() })}>Cancel round</Button></div></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
