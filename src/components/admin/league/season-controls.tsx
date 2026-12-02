"use client";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { ImageUrlInput } from "@/components/shared/image-url-field";
import { apiRequest } from "@/lib/client/api";
import { canTransition, type SeasonAction } from "@/domain/season-rules";
import { createSeasonSchema, updateSeasonSchema } from "@/lib/validation/league";
import type { Season } from "@/types/league";

export function SeasonFormDialog({ season }: { season?: Season }) {
  const editing = Boolean(season);
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run, router } = useMutation();
  const initial = {
    name: season?.name ?? "", year: String(season?.year ?? new Date().getFullYear()), description: season?.description ?? "",
    startDate: season?.startDate ?? "", endDate: season?.endDate ?? "",
    registrationStartDate: season?.registrationStartDate ?? "", registrationEndDate: season?.registrationEndDate ?? "",
    logoUrl: season?.logoUrl ?? "", bannerUrl: season?.bannerUrl ?? "",
  };
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = { ...v, year: Number(v.year) };
    if (!editing) {
      const parsed = createSeasonSchema.safeParse(body);
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest<{ id: string }>("POST", "/api/admin/seasons", parsed.data), (r) => { setOpen(false); router.push(`/admin/seasons/${r.id}`); });
      return;
    }
    const changed = Object.fromEntries(Object.entries(body).filter(([k, x]) => x !== (initial as Record<string, unknown>)[k] && !(k === "year" && x === Number(initial.year))));
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    const parsed = updateSeasonSchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/seasons/${season!.id}`, parsed.data), () => setOpen(false));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(initial); setError(null); } }}>
      <DialogTrigger asChild>
        {editing ? <Button variant="outline"><Pencil className="h-4 w-4" aria-hidden />Edit details</Button> : <Button><Plus className="h-4 w-4" aria-hidden />New season</Button>}
      </DialogTrigger>
      <DialogContent title={editing ? "Edit season" : "New season"} description="Dates are calendar dates in Bangladesh time." className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
          <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
            <Field id="s-name" label="Season name"><Input id="s-name" value={v.name} onChange={set("name")} disabled={pending} required /></Field>
            <Field id="s-year" label="Year"><Input id="s-year" type="number" value={v.year} onChange={set("year")} disabled={pending} required /></Field>
          </div>
          <Field id="s-desc" label="Description"><Textarea id="s-desc" value={v.description} onChange={set("description")} disabled={pending} /></Field>
          <Field id="s-logo" label="Logo link (optional)" hint="A direct https link to a picture hosted elsewhere."><ImageUrlInput id="s-logo" label="season logo" value={v.logoUrl} onChange={(x) => setV((y) => ({ ...y, logoUrl: x }))} disabled={pending} /></Field>
          <Field id="s-banner" label="Banner link (optional)"><ImageUrlInput id="s-banner" label="season banner" wide value={v.bannerUrl} onChange={(x) => setV((y) => ({ ...y, bannerUrl: x }))} disabled={pending} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="s-start" label="Season starts"><Input id="s-start" type="date" value={v.startDate} onChange={set("startDate")} disabled={pending} required /></Field>
            <Field id="s-end" label="Season ends"><Input id="s-end" type="date" value={v.endDate} onChange={set("endDate")} disabled={pending} required /></Field>
            <Field id="s-rs" label="Registration opens"><Input id="s-rs" type="date" value={v.registrationStartDate} onChange={set("registrationStartDate")} disabled={pending} required /></Field>
            <Field id="s-re" label="Registration closes"><Input id="s-re" type="date" value={v.registrationEndDate} onChange={set("registrationEndDate")} disabled={pending} required /></Field>
          </div>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create season"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const CONFIRM: Record<SeasonAction, { label: string; title: string; text: string; danger?: boolean }> = {
  activate: { label: "Activate season", title: "Activate this season?", text: "The season goes live. Other seasons and their records are not changed." },
  complete: { label: "Complete season", title: "Complete this season?", text: "Teams, squads, players and tournaments become read-only. This cannot be undone.", danger: true },
  archive: { label: "Archive season", title: "Archive this season?", text: "The season becomes fully read-only and stops being the current season. It stays visible in the public archive. This cannot be undone.", danger: true },
};
const TARGET = { activate: "active", complete: "completed", archive: "archived" } as const;

export function SeasonActions({ season }: { season: Season }) {
  const [action, setAction] = useState<SeasonAction | null>(null);
  const [current, setCurrent] = useState(false);
  const { pending, error, setError, run } = useMutation();
  const available = (Object.keys(CONFIRM) as SeasonAction[]).filter((a) => canTransition(season.status, TARGET[a]));
  const canBeCurrent = season.status !== "archived" && !season.isCurrent;
  if (!available.length && !canBeCurrent) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {available.map((a) => <Button key={a} variant={CONFIRM[a].danger ? "outline" : "primary"} onClick={() => { setError(null); setAction(a); }}>{CONFIRM[a].label}</Button>)}
        {canBeCurrent ? <Button variant="secondary" onClick={() => { setError(null); setCurrent(true); }}>Set as current season</Button> : null}
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {action ? (
        <ConfirmDialog open onOpenChange={(o) => !o && setAction(null)} title={CONFIRM[action].title} description={CONFIRM[action].text} confirmLabel={CONFIRM[action].label} danger={CONFIRM[action].danger} pending={pending}
          onConfirm={async () => { await run(() => apiRequest("POST", `/api/admin/seasons/${season.id}/status`, { action })); setAction(null); }} />
      ) : null}
      <ConfirmDialog open={current} onOpenChange={setCurrent} title="Make this the current season?" description="The public site features the current season. Only one season can be current, so the previous one is cleared. Its data is not changed." confirmLabel="Set as current" pending={pending}
        onConfirm={async () => { await run(() => apiRequest("POST", `/api/admin/seasons/${season.id}/current`, {})); setCurrent(false); }} />
    </div>
  );
}
