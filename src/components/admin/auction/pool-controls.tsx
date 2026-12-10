"use client";
import type { PlayerCategory } from "@/types/player-category";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { CATEGORY_LABELS } from "@/lib/constants/auction";
import { apiRequest } from "@/lib/client/api";
import { updatePoolPlayerSchema } from "@/lib/validation/auction";
import { AUCTION_CATEGORIES, type AuctionCategory, type LotStatus } from "@/types/auction";

export interface CandidateRow { playerId: string; name: string; role: string; village: string; blockedReason: string | null; needsEnrolment: boolean }

/** Pick from ALL active players (nobody registers for a particular auction). The list is fetched when the dialog opens. */
export function AddPlayersButton({ auctionId, categories, priceCategories = [] }: { auctionId: string; categories: AuctionCategory[]; priceCategories?: PlayerCategory[] }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<CandidateRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [showBlocked, setShowBlocked] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState("");
  const [priceCategory, setPriceCategory] = useState("");
  const [price, setPrice] = useState("");
  const [skipped, setSkipped] = useState<{ playerId: string; reason: string }[]>([]);
  const { pending, error, setError, run } = useMutation();

  async function fetchRows() {
    setRows(null); setLoadError(null);
    try { setRows((await apiRequest<{ candidates: CandidateRow[] }>("GET", `/api/admin/auctions/${auctionId}/candidates`)).candidates); }
    catch (e) { setLoadError(e instanceof Error ? e.message : "The player list could not be loaded."); }
  }
  const available = useMemo(() => (rows ?? []).filter((c) => !c.blockedReason), [rows]);
  const shown = useMemo(() => (rows ?? []).filter((c) => (showBlocked || !c.blockedReason) && `${c.name} ${c.village}`.toLowerCase().includes(q.trim().toLowerCase())), [rows, q, showBlocked]);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function submit() {
    setSkipped([]);
    const ids = [...picked].slice(0, 50);
    if (!ids.length) return setError("Choose at least one player.");
    const body: Record<string, unknown> = { playerIds: ids };
    if (category) body.category = category;
    if (priceCategory) body.priceCategoryId = priceCategory;
    if (price.trim()) body.basePrice = Number(price);
    await run(() => apiRequest<{ added: string[]; skipped: { playerId: string; reason: string }[] }>("POST", `/api/admin/auctions/${auctionId}/players`, body), (r) => {
      const res = r as { added: string[]; skipped: { playerId: string; reason: string }[] };
      setPicked(new Set()); setSkipped(res.skipped);
      if (!res.skipped.length) setOpen(false); else void fetchRows();
    });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setError(null); setSkipped([]); setPicked(new Set()); void fetchRows(); } }}>
      <DialogTrigger asChild><Button><Plus className="h-4 w-4" aria-hidden />Add players</Button></DialogTrigger>
      <DialogContent title="Add players to the pool" description="Choose from all active players. Players who are not yet enrolled in this season are enrolled automatically. Up to 50 at a time." className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <div className="space-y-4">
          <Input aria-label="Search players" placeholder="Search by name or village" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-chalk-mute">
            <span>{rows ? `${available.length} available · ` : ""}{picked.size} selected{picked.size > 50 ? " (only the first 50 are added)" : ""}</span>
            <span className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-gold" checked={showBlocked} onChange={(e) => setShowBlocked(e.target.checked)} />Show unavailable</label>
              <button type="button" className="text-gold hover:underline" onClick={() => setPicked(new Set(shown.filter((c) => !c.blockedReason).slice(0, 50).map((c) => c.playerId)))}>Select shown</button>
              <button type="button" className="hover:underline" onClick={() => setPicked(new Set())}>Clear</button>
            </span>
          </div>
          {loadError ? <Alert variant="error">{loadError} <button type="button" className="underline" onClick={() => void fetchRows()}>Try again</button></Alert> : null}
          <ul className="max-h-72 divide-y divide-chalk/10 overflow-y-auto rounded-md border border-chalk/10" aria-busy={rows === null && !loadError}>
            {rows === null && !loadError ? <li className="p-4 text-center text-chalk-mute">Loading players…</li> : shown.length === 0 ? <li className="p-4 text-center text-chalk-mute">{rows && rows.length === 0 ? "There are no active players yet. Add players under Players first." : "No players match."}</li> : shown.map((c) => (
              <li key={c.playerId}><label className={`flex items-center gap-3 px-3 py-2 ${c.blockedReason ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-pitch-800/60"}`}>
                <input type="checkbox" className="h-4 w-4 accent-gold" disabled={Boolean(c.blockedReason)} checked={picked.has(c.playerId)} onChange={() => toggle(c.playerId)} />
                <span className="min-w-0 flex-1"><span className="block truncate">{c.name}<span className="ml-2 text-xs text-chalk-mute">{c.village}</span></span>
                  {c.blockedReason ? <span className="block text-xs text-live">{c.blockedReason}</span> : c.needsEnrolment ? <span className="block text-xs text-chalk-mute">Will be enrolled in this season</span> : null}</span>
                <span className="text-xs text-chalk-dim">{c.role.replace("_", "-")}</span>
              </label></li>
            ))}
          </ul>
          <div className="grid gap-3 sm:grid-cols-2">
            {priceCategories.length ? <Field id="ap-pcat" label="Price category" hint="Tags every chosen player with this category and uses its base price. Default: each player's own category, if they have one."><Select id="ap-pcat" value={priceCategory} onChange={(e) => setPriceCategory(e.target.value)}><option value="">Each player&apos;s own category</option>{priceCategories.filter((c) => c.status === "active").map((c) => <option key={c.id} value={c.id}>{c.name} · ৳{c.basePrice.toLocaleString("en-IN")}</option>)}</Select></Field> : null}
            <Field id="ap-cat" label="Role group" hint="Default: the player's own role. Used for the auction's role limits."><Select id="ap-cat" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Player&apos;s role</option>{categories.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select></Field>
            <Field id="ap-price" label="Base price (৳)" hint="Default: the price category, else the role price. Leave empty to use it."><Input id="ap-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          </div>
          {skipped.length ? <Alert variant="info"><p className="font-medium">Some players were not added:</p><ul className="mt-1 list-disc pl-5">{skipped.map((s) => <li key={s.playerId}>{rows?.find((c) => c.playerId === s.playerId)?.name ?? s.playerId}: {s.reason}</li>)}</ul></Alert> : null}
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Close</Button><Button onClick={submit} disabled={pending || picked.size === 0}>{pending ? "Adding…" : `Add ${Math.min(picked.size, 50)} player${picked.size === 1 ? "" : "s"}`}</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PoolRowActions({ auctionId, p, setupOpen, running, priceCategories = [] }: {
  auctionId: string; running: boolean; setupOpen: boolean; priceCategories?: PlayerCategory[];
  p: { playerId: string; name: string; category: AuctionCategory; priceCategoryId?: string | null; basePrice: number; order: number; priority: boolean; status: LotStatus; notes: string };
}) {
  const [dlg, setDlg] = useState<"edit" | "remove" | null>(null);
  const [v, setV] = useState({ category: p.category, priceCategoryId: p.priceCategoryId ?? "", basePrice: String(p.basePrice), order: String(p.order), priority: p.priority, notes: p.notes });
  const { pending, error, setError, run } = useMutation();
  const url = `/api/admin/auctions/${auctionId}/players/${p.playerId}`;
  const editable = setupOpen || running;
  const changeStatus = (status: "pending" | "withdrawn" | "unavailable") => run(() => apiRequest("PATCH", url, { status }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { order: Number(v.order), priority: v.priority, notes: v.notes };
    if (setupOpen) {
      body.category = v.category;
      const catChanged = v.priceCategoryId !== (p.priceCategoryId ?? "");
      if (catChanged) body.priceCategoryId = v.priceCategoryId || null;
      // Picking a price category sets its base price on the server, unless a different price was typed here as well.
      if (!catChanged || Number(v.basePrice) !== p.basePrice) body.basePrice = Number(v.basePrice);
    }
    const parsed = updatePoolPlayerSchema.safeParse(body);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", url, parsed.data), () => setDlg(null));
  }
  const avail = ["pending", "withdrawn", "unavailable"].includes(p.status) && running;
  return (
    <div className="flex justify-end gap-1.5">
      {avail && p.status === "pending" ? <><Button size="sm" variant="outline" disabled={pending} onClick={() => changeStatus("withdrawn")}>Withdraw</Button><Button size="sm" variant="outline" disabled={pending} onClick={() => changeStatus("unavailable")}>Unavailable</Button></> : null}
      {avail && p.status !== "pending" ? <Button size="sm" variant="outline" disabled={pending} onClick={() => changeStatus("pending")}>Restore</Button> : null}
      {editable ? <Button size="sm" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => { setError(null); setV({ category: p.category, priceCategoryId: p.priceCategoryId ?? "", basePrice: String(p.basePrice), order: String(p.order), priority: p.priority, notes: p.notes }); setDlg("edit"); }}><Pencil className="h-4 w-4" aria-hidden /></Button> : null}
      {setupOpen ? <Button size="sm" variant="ghost" aria-label={`Remove ${p.name}`} onClick={() => { setError(null); setDlg("remove"); }}><Trash2 className="h-4 w-4" aria-hidden /></Button> : null}
      <Dialog open={dlg === "edit"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent title={p.name} description={setupOpen ? "Pool settings for this auction." : "Category and base price are locked while the auction is running."}>
          <form onSubmit={save} className="space-y-4" noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              {priceCategories.length || p.priceCategoryId ? <Field id="e-pcat" label="Price category" hint="Choosing one sets the base price to the category's price." className="sm:col-span-2"><Select id="e-pcat" value={v.priceCategoryId} onChange={(e) => { const c = priceCategories.find((k) => k.id === e.target.value); setV((x) => ({ ...x, priceCategoryId: e.target.value, ...(c ? { basePrice: String(c.basePrice) } : {}) })); }} disabled={!setupOpen || pending}><option value="">No price category</option>{priceCategories.filter((c) => c.status === "active" || c.id === p.priceCategoryId).map((c) => <option key={c.id} value={c.id}>{c.name} · ৳{c.basePrice.toLocaleString("en-IN")}</option>)}</Select></Field> : null}
              <Field id="e-cat" label="Role group"><Select id="e-cat" value={v.category} onChange={(e) => setV((x) => ({ ...x, category: e.target.value as AuctionCategory }))} disabled={!setupOpen || pending}>{AUCTION_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select></Field>
              <Field id="e-base" label="Base price (৳)"><Input id="e-base" inputMode="numeric" value={v.basePrice} onChange={(e) => setV((x) => ({ ...x, basePrice: e.target.value }))} disabled={!setupOpen || pending} /></Field>
              <Field id="e-order" label="Order" hint="Lower numbers come up first."><Input id="e-order" inputMode="numeric" value={v.order} onChange={(e) => setV((x) => ({ ...x, order: e.target.value }))} disabled={pending} /></Field>
              <label className="flex items-center gap-2 pt-7 text-sm"><input type="checkbox" className="h-4 w-4 accent-gold" checked={v.priority} onChange={(e) => setV((x) => ({ ...x, priority: e.target.checked }))} />Priority player</label>
            </div>
            <Field id="e-notes" label="Internal notes" hint="Staff only. Never shown to the public."><Input id="e-notes" value={v.notes} onChange={(e) => setV((x) => ({ ...x, notes: e.target.value }))} disabled={pending} /></Field>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDlg(null)} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending}>Save</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={dlg === "remove"} onOpenChange={(o) => !o && setDlg(null)} title={`Remove ${p.name}?`} description="The player leaves the pool and can be added again later." confirmLabel="Remove" danger pending={pending} onConfirm={() => run(() => apiRequest("DELETE", url, {}), () => setDlg(null))} />
      {error && dlg === "remove" ? <Alert variant="error">{error}</Alert> : null}
    </div>
  );
}
