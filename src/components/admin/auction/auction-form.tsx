"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { CATEGORY_LABELS } from "@/lib/constants/auction";
import { apiRequest } from "@/lib/client/api";
import { toDhakaInput } from "@/lib/utils/format";
import { createAuctionSchema, updateAuctionSchema } from "@/lib/validation/auction";
import { AUCTION_CATEGORIES, DEFAULT_AUCTION_RULES, type Auction, type AuctionCategory } from "@/types/auction";

export interface SeasonOption { id: string; name: string }
export interface TournamentOption { id: string; name: string; seasonId: string }

const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
const mapOf = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, Number(v)]));
const strMap = (m: Partial<Record<AuctionCategory, number>>) => Object.fromEntries(AUCTION_CATEGORIES.map((c) => [c, m[c] !== undefined ? String(m[c]) : ""]));

/** One form for creating an auction and for editing its settings. Rules lock once the auction starts (the server enforces it too). */
export function AuctionForm({ seasons, tournaments, auction }: { seasons: SeasonOption[]; tournaments: TournamentOption[]; auction?: Auction }) {
  const router = useRouter();
  const editing = Boolean(auction);
  const rulesLocked = auction ? !["draft", "scheduled", "ready"].includes(auction.status) : false;
  const { pending, error, setError, run } = useMutation();
  const r = auction?.rules ?? DEFAULT_AUCTION_RULES;
  const when = auction?.scheduledAt ? toDhakaInput(auction.scheduledAt) : "";
  const [v, setV] = useState({
    name: auction?.name ?? "", seasonId: auction?.seasonId ?? seasons[0]?.id ?? "", tournamentId: auction?.tournamentId ?? "", venue: auction?.venue ?? "",
    date: when.slice(0, 10), time: when.slice(11, 16) || "10:00", description: auction?.description ?? "", rulesText: auction?.rulesText ?? "", eligibilityNote: auction?.eligibilityNote ?? "",
    publicVisible: auction?.publicVisible ?? false, showPublicPurses: auction?.showPublicPurses ?? false,
    initialPurse: String(r.initialPurse), minBidIncrement: String(r.minBidIncrement), quick: r.quickIncrements.join(", "), minSquadSize: String(r.minSquadSize),
    maxSquadSize: String(r.maxSquadSize), minBasePrice: String(r.minBasePrice), allowUnsoldReentry: r.allowUnsoldReentry,
    allowed: [...r.allowedCategories] as AuctionCategory[], basePrices: strMap(r.categoryBasePrices), limits: strMap(r.categoryLimits),
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const check = (k: "publicVisible" | "showPublicPurses" | "allowUnsoldReentry") => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.checked }));
  const seasonTournaments = tournaments.filter((t) => t.seasonId === v.seasonId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const rules = {
      initialPurse: num(v.initialPurse), minBidIncrement: num(v.minBidIncrement), quickIncrements: v.quick.split(",").map((s) => s.trim()).filter(Boolean).map(Number),
      minSquadSize: num(v.minSquadSize), maxSquadSize: num(v.maxSquadSize), minBasePrice: num(v.minBasePrice), categoryBasePrices: mapOf(v.basePrices), categoryLimits: mapOf(v.limits),
      allowedCategories: v.allowed, allowUnsoldReentry: v.allowUnsoldReentry,
    };
    const common = {
      name: v.name, venue: v.venue, description: v.description, rulesText: v.rulesText, eligibilityNote: v.eligibilityNote, publicVisible: v.publicVisible, showPublicPurses: v.showPublicPurses,
      scheduledAt: v.date ? `${v.date}T${v.time || "10:00"}` : null, tournamentId: v.tournamentId || null,
    };
    if (!editing) {
      const parsed = createAuctionSchema.safeParse({ ...common, seasonId: v.seasonId, rules });
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest<{ id: string }>("POST", "/api/admin/auctions", parsed.data), (res) => router.push(`/admin/auctions/${(res as { id: string }).id}`));
      return;
    }
    const { tournamentId, ...withoutTournament } = common;
    const body = rulesLocked ? withoutTournament : { ...common, rules };
    void tournamentId;
    const parsed = updateAuctionSchema.safeParse(body);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/auctions/${auction!.id}`, parsed.data), () => router.push(`/admin/auctions/${auction!.id}`));
  }

  const money = (id: string, label: string, k: "initialPurse" | "minBidIncrement" | "minBasePrice" | "minSquadSize" | "maxSquadSize", hint?: string) => (
    <Field id={id} label={label} hint={hint}><Input id={id} inputMode="numeric" value={v[k]} onChange={set(k)} disabled={pending || rulesLocked} required /></Field>
  );

  return (
    <form onSubmit={submit} className="mt-8 space-y-10" noValidate aria-busy={pending}>
      <fieldset className="space-y-4" disabled={pending}>
        <legend className="text-2xl">Auction details</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="a-name" label="Auction name"><Input id="a-name" value={v.name} onChange={set("name")} required /></Field>
          <Field id="a-venue" label="Venue"><Input id="a-venue" value={v.venue} onChange={set("venue")} /></Field>
          <Field id="a-season" label="Season" hint={editing ? "The season cannot be changed." : undefined}>
            <Select id="a-season" value={v.seasonId} onChange={(e) => setV((x) => ({ ...x, seasonId: e.target.value, tournamentId: "" }))} disabled={editing || pending}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
          <Field id="a-tour" label="Tournament (optional)">
            <Select id="a-tour" value={v.tournamentId} onChange={set("tournamentId")} disabled={rulesLocked || pending}><option value="">None</option>{seasonTournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </Field>
          <Field id="a-date" label="Date (Bangladesh time)"><Input id="a-date" type="date" value={v.date} onChange={set("date")} /></Field>
          <Field id="a-time" label="Start time"><Input id="a-time" type="time" value={v.time} onChange={set("time")} /></Field>
        </div>
        <Field id="a-desc" label="Description"><Textarea id="a-desc" value={v.description} onChange={set("description")} /></Field>
        <Field id="a-rules" label="Auction rules (shown to the public)"><Textarea id="a-rules" value={v.rulesText} onChange={set("rulesText")} /></Field>
        <Field id="a-elig" label="Player eligibility note"><Textarea id="a-elig" value={v.eligibilityNote} onChange={set("eligibilityNote")} /></Field>
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={v.publicVisible} onChange={check("publicVisible")} className="h-4 w-4 accent-gold" />Show this auction on the public site once it is scheduled</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={v.showPublicPurses} onChange={check("showPublicPurses")} className="h-4 w-4 accent-gold" />Show each team&apos;s remaining purse to the public</label>
        </div>
      </fieldset>

      <fieldset className="space-y-4" disabled={pending || rulesLocked}>
        <legend className="text-2xl">Bidding and squad rules</legend>
        {rulesLocked ? <Alert variant="info">The rules are locked because the auction has started. Descriptive details above can still be changed.</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-3">
          {money("a-purse", "Purse per team (৳)", "initialPurse", "Teams can be given a different purse later.")}
          {money("a-inc", "Minimum bid increment (৳)", "minBidIncrement")}
          {money("a-base", "Minimum base price (৳)", "minBasePrice", "Also reserved for each missing squad slot.")}
          {money("a-min", "Minimum squad size", "minSquadSize")}
          {money("a-max", "Maximum squad size", "maxSquadSize")}
          <Field id="a-quick" label="Quick raise buttons (৳)" hint="Comma separated, e.g. 1000, 2000, 5000."><Input id="a-quick" value={v.quick} onChange={set("quick")} /></Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-chalk-dim">Categories</p>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-chalk-mute"><tr><th className="py-1 pr-3 font-medium">Category</th><th className="px-3 font-medium">Allowed</th><th className="px-3 font-medium">Default base price</th><th className="px-3 font-medium">Max per team</th></tr></thead>
            <tbody>{AUCTION_CATEGORIES.map((c) => (
              <tr key={c}><td className="py-1 pr-3">{CATEGORY_LABELS[c]}</td>
                <td className="px-3"><input type="checkbox" aria-label={`Allow ${CATEGORY_LABELS[c]}`} className="h-4 w-4 accent-gold" checked={v.allowed.includes(c)} onChange={(e) => setV((x) => ({ ...x, allowed: e.target.checked ? [...x.allowed, c] : x.allowed.filter((a) => a !== c) }))} /></td>
                <td className="px-3"><Input aria-label={`${CATEGORY_LABELS[c]} base price`} className="h-9 w-32" inputMode="numeric" value={v.basePrices[c] ?? ""} onChange={(e) => setV((x) => ({ ...x, basePrices: { ...x.basePrices, [c]: e.target.value } }))} placeholder="minimum" /></td>
                <td className="px-3"><Input aria-label={`${CATEGORY_LABELS[c]} limit`} className="h-9 w-24" inputMode="numeric" value={v.limits[c] ?? ""} onChange={(e) => setV((x) => ({ ...x, limits: { ...x.limits, [c]: e.target.value } }))} placeholder="no limit" /></td></tr>
            ))}</tbody></table></div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.allowUnsoldReentry} onChange={check("allowUnsoldReentry")} className="h-4 w-4 accent-gold" />Unsold players may be brought back into the auction</label>
      </fieldset>

      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create auction"}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => router.back()}>Cancel</Button>
      </div>
    </form>
  );
}
