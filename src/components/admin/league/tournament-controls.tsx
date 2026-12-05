"use client";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, firstIssue, numOrNull, useMutation } from "@/components/admin/league/form-kit";
import { ImageUrlInput } from "@/components/shared/image-url-field";
import { apiRequest } from "@/lib/client/api";
import { TOURNAMENT_FORMAT_LABELS, TOURNAMENT_STATUS_LABELS } from "@/lib/constants/league";
import { TOURNAMENT_TRANSITIONS } from "@/domain/tournament-rules";
import { createTournamentSchema, updateTournamentSchema } from "@/lib/validation/league";
import { TOURNAMENT_FORMATS, type Tournament, type TournamentFormat, type TournamentStatus } from "@/types/league";

const venuesToText = (t?: Tournament) => (t?.venues ?? []).map((v) => (v.address ? `${v.name} | ${v.address}` : v.name)).join("\n");
const textToVenues = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [name = "", ...rest] = l.split("|"); return { name: name.trim(), address: rest.join("|").trim() }; });

export function TournamentFormDialog({ tournament, seasons }: { tournament?: Tournament; seasons: { id: string; name: string }[] }) {
  const editing = Boolean(tournament);
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run, router } = useMutation();
  const fc = tournament?.formatConfig;
  const initial = {
    seasonId: tournament?.seasonId ?? seasons[0]?.id ?? "", name: tournament?.name ?? "", description: tournament?.description ?? "", logoUrl: tournament?.logoUrl ?? "",
    format: (tournament?.format ?? "round_robin") as TournamentFormat,
    groups: fc?.groups ? String(fc.groups) : "", advancePerGroup: fc?.advancePerGroup ? String(fc.advancePerGroup) : "",
    thirdPlacePlayoff: fc?.thirdPlacePlayoff ? "yes" : "no", legs: String(fc?.legs ?? 1), customNotes: fc?.customNotes ?? "",
    numberOfTeams: String(tournament?.numberOfTeams ?? 4), oversPerInnings: String(tournament?.oversPerInnings ?? 20), playersPerSide: String(tournament?.playersPerSide ?? 11),
    maxOversPerBowler: tournament?.maxOversPerBowler ? String(tournament.maxOversPerBowler) : "",
    pointsForWin: String(tournament?.pointsForWin ?? 2), pointsForTie: String(tournament?.pointsForTie ?? 1),
    pointsForNoResult: String(tournament?.pointsForNoResult ?? 1), pointsForLoss: String(tournament?.pointsForLoss ?? 0),
    wideRuns: String(tournament?.scoringRules.wideRuns ?? 1), noBallRuns: String(tournament?.scoringRules.noBallRuns ?? 1),
    freeHit: tournament?.scoringRules.freeHitOnNoBall === false ? "no" : "yes", superOver: tournament?.scoringRules.superOver ? "yes" : "no",
    minOvers: tournament?.scoringRules.minOversForResult ? String(tournament.scoringRules.minOversForResult) : "",
    rules: tournament?.rules ?? "", venues: venuesToText(tournament),
  };
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const build = (x: typeof initial) => ({
    seasonId: x.seasonId, name: x.name, description: x.description, logoUrl: x.logoUrl, format: x.format,
    formatConfig: { groups: numOrNull(x.groups), advancePerGroup: numOrNull(x.advancePerGroup), thirdPlacePlayoff: x.thirdPlacePlayoff === "yes", legs: x.legs === "2" ? 2 : 1, customNotes: x.customNotes },
    numberOfTeams: Number(x.numberOfTeams), oversPerInnings: Number(x.oversPerInnings), playersPerSide: Number(x.playersPerSide), maxOversPerBowler: numOrNull(x.maxOversPerBowler),
    pointsForWin: Number(x.pointsForWin), pointsForTie: Number(x.pointsForTie), pointsForNoResult: Number(x.pointsForNoResult), pointsForLoss: Number(x.pointsForLoss),
    scoringRules: { wideRuns: Number(x.wideRuns), noBallRuns: Number(x.noBallRuns), freeHitOnNoBall: x.freeHit === "yes", superOver: x.superOver === "yes", minOversForResult: numOrNull(x.minOvers) },
    rules: x.rules, venues: textToVenues(x.venues),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = build(v);
    if (!editing) {
      const parsed = createTournamentSchema.safeParse(body);
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest<{ id: string }>("POST", "/api/admin/tournaments", parsed.data), (r) => { setOpen(false); router.push(`/admin/tournaments/${r.id}`); });
      return;
    }
    const before = build(initial) as Record<string, unknown>;
    const changed = Object.fromEntries(Object.entries(body).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(before[k])));
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    // format and its settings are validated together, so send both whenever either changed
    if ("format" in changed || "formatConfig" in changed) Object.assign(changed, { format: body.format, formatConfig: body.formatConfig });
    const parsed = updateTournamentSchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/tournaments/${tournament!.id}`, parsed.data), () => setOpen(false));
  }

  const seasonLocked = editing && tournament!.status !== "draft";
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(initial); setError(null); } }}>
      <DialogTrigger asChild>
        {editing ? <Button variant="outline"><Pencil className="h-4 w-4" aria-hidden />Edit tournament</Button> : <Button disabled={!seasons.length}><Plus className="h-4 w-4" aria-hidden />New tournament</Button>}
      </DialogTrigger>
      <DialogContent title={editing ? "Edit tournament" : "New tournament"} description="Sets the format, scoring rules and points. Matches copy these rules when they are created." className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="tn-season" label="Season" hint={seasonLocked ? "Can only change while the tournament is a draft." : undefined}>
              <Select id="tn-season" value={v.seasonId} onChange={set("seasonId")} disabled={pending || seasonLocked}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            </Field>
            <Field id="tn-name" label="Tournament name"><Input id="tn-name" value={v.name} onChange={set("name")} disabled={pending} required /></Field>
          </div>
          <Field id="tn-logo" label="Logo link (optional)" hint="A direct https link to a picture hosted elsewhere."><ImageUrlInput id="tn-logo" label="tournament logo" value={v.logoUrl} onChange={(x) => setV((y) => ({ ...y, logoUrl: x }))} disabled={pending} /></Field>
          <Field id="tn-desc" label="Description"><Textarea id="tn-desc" value={v.description} onChange={set("description")} disabled={pending} /></Field>

          <fieldset className="space-y-4 rounded-md border border-chalk/10 p-4">
            <legend className="px-1 text-sm font-medium text-chalk-dim">Format</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="tn-format" label="Format"><Select id="tn-format" value={v.format} onChange={set("format")} disabled={pending}>{TOURNAMENT_FORMATS.map((f) => <option key={f} value={f}>{TOURNAMENT_FORMAT_LABELS[f]}</option>)}</Select></Field>
              <Field id="tn-teams" label="Number of teams"><Input id="tn-teams" type="number" min={2} max={32} value={v.numberOfTeams} onChange={set("numberOfTeams")} disabled={pending} /></Field>
              {v.format === "round_robin" ? <Field id="tn-legs" label="Legs"><Select id="tn-legs" value={v.legs} onChange={set("legs")} disabled={pending}><option value="1">Single round robin</option><option value="2">Home and away</option></Select></Field> : null}
              {v.format === "group_knockout" ? (<>
                <Field id="tn-groups" label="Groups"><Input id="tn-groups" type="number" min={2} value={v.groups} onChange={set("groups")} disabled={pending} /></Field>
                <Field id="tn-adv" label="Teams advancing per group"><Input id="tn-adv" type="number" min={1} value={v.advancePerGroup} onChange={set("advancePerGroup")} disabled={pending} /></Field>
              </>) : null}
              {v.format === "knockout" || v.format === "group_knockout" ? <Field id="tn-third" label="Third-place playoff"><Select id="tn-third" value={v.thirdPlacePlayoff} onChange={set("thirdPlacePlayoff")} disabled={pending}><option value="no">No</option><option value="yes">Yes</option></Select></Field> : null}
            </div>
            {v.format === "custom" ? <Field id="tn-custom" label="Describe the custom format"><Textarea id="tn-custom" value={v.customNotes} onChange={set("customNotes")} disabled={pending} /></Field> : null}
          </fieldset>

          <fieldset className="space-y-4 rounded-md border border-chalk/10 p-4">
            <legend className="px-1 text-sm font-medium text-chalk-dim">Match rules and points</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="tn-overs" label="Overs per innings"><Input id="tn-overs" type="number" min={1} max={50} value={v.oversPerInnings} onChange={set("oversPerInnings")} disabled={pending} /></Field>
              <Field id="tn-pps" label="Players per side"><Input id="tn-pps" type="number" min={5} max={15} value={v.playersPerSide} onChange={set("playersPerSide")} disabled={pending} /></Field>
              <Field id="tn-mob" label="Max overs per bowler" hint="Optional"><Input id="tn-mob" type="number" min={1} max={50} value={v.maxOversPerBowler} onChange={set("maxOversPerBowler")} disabled={pending} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field id="tn-pw" label="Win"><Input id="tn-pw" type="number" min={0} max={10} value={v.pointsForWin} onChange={set("pointsForWin")} disabled={pending} /></Field>
              <Field id="tn-pt" label="Tie"><Input id="tn-pt" type="number" min={0} max={10} value={v.pointsForTie} onChange={set("pointsForTie")} disabled={pending} /></Field>
              <Field id="tn-pn" label="No result"><Input id="tn-pn" type="number" min={0} max={10} value={v.pointsForNoResult} onChange={set("pointsForNoResult")} disabled={pending} /></Field>
              <Field id="tn-pl" label="Loss"><Input id="tn-pl" type="number" min={0} max={10} value={v.pointsForLoss} onChange={set("pointsForLoss")} disabled={pending} /></Field>
            </div>
          </fieldset>

          <fieldset className="space-y-4 rounded-md border border-chalk/10 p-4">
            <legend className="px-1 text-sm font-medium text-chalk-dim">Scoring rules</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="tn-wide" label="Wide penalty (runs)"><Input id="tn-wide" type="number" min={0} max={5} value={v.wideRuns} onChange={set("wideRuns")} disabled={pending} /></Field>
              <Field id="tn-nb" label="No-ball penalty (runs)"><Input id="tn-nb" type="number" min={0} max={5} value={v.noBallRuns} onChange={set("noBallRuns")} disabled={pending} /></Field>
              <Field id="tn-fh" label="Free hit after a no-ball"><Select id="tn-fh" value={v.freeHit} onChange={set("freeHit")} disabled={pending}><option value="yes">Yes</option><option value="no">No</option></Select></Field>
              <Field id="tn-so" label="Super over if tied"><Select id="tn-so" value={v.superOver} onChange={set("superOver")} disabled={pending}><option value="no">No (tie stands)</option><option value="yes">Yes</option></Select></Field>
              <Field id="tn-min" label="Minimum overs for a result" hint="Optional. Fewer overs = no result."><Input id="tn-min" type="number" min={1} max={50} value={v.minOvers} onChange={set("minOvers")} disabled={pending} /></Field>
            </div>
          </fieldset>
          <Field id="tn-venues" label="Venues" hint="One per line. Optional address after a | sign, e.g. Central Ground | Gobindapur."><Textarea id="tn-venues" value={v.venues} onChange={set("venues")} disabled={pending} /></Field>
          <Field id="tn-rules" label="Rules (shown publicly)"><Textarea id="tn-rules" value={v.rules} onChange={set("rules")} disabled={pending} className="min-h-32" /></Field>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create tournament"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TournamentTeamsForm({ tournamentId, options, selected, max, editable }: {
  tournamentId: string; options: { id: string; name: string }[]; selected: string[]; max: number; editable: boolean;
}) {
  const [ids, setIds] = useState<string[]>(selected);
  const { pending, error, run } = useMutation();
  if (!options.length) return <p className="text-sm text-chalk-mute">No teams are registered in this season yet. Register teams from the season page first.</p>;
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const dirty = ids.length !== selected.length || ids.some((i) => !selected.includes(i));
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(() => apiRequest("PUT", `/api/admin/tournaments/${tournamentId}/teams`, { teamIds: ids })); }} className="space-y-3">
      <ul className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <li key={o.id}>
            <label className="flex items-center gap-3 rounded-md border border-chalk/10 p-3 has-[:checked]:border-gold/60">
              <input type="checkbox" className="h-4 w-4 accent-[#D4A93C]" checked={ids.includes(o.id)} onChange={() => toggle(o.id)} disabled={!editable || pending} />
              {o.name}
            </label>
          </li>
        ))}
      </ul>
      <p className="text-sm text-chalk-mute" aria-live="polite">{ids.length} of {max} teams selected</p>
      {ids.length > max ? <Alert variant="error">This tournament allows {max} teams.</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
      {editable ? <Button type="submit" disabled={pending || !dirty || ids.length > max}>{pending ? "Saving…" : "Save participating teams"}</Button> : <p className="text-sm text-chalk-mute">Teams can only be changed while the tournament is a draft or upcoming.</p>}
    </form>
  );
}

export function TournamentStatusActions({ id, status }: { id: string; status: TournamentStatus }) {
  const [next, setNext] = useState<TournamentStatus | null>(null);
  const { pending, error, setError, run } = useMutation();
  const options = TOURNAMENT_TRANSITIONS[status];
  if (!options.length) return null;
  const danger = (s: TournamentStatus) => s === "cancelled" || s === "completed";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {options.map((s) => <Button key={s} variant={danger(s) ? "outline" : "primary"} onClick={() => { setError(null); setNext(s); }}>Mark as {TOURNAMENT_STATUS_LABELS[s].toLowerCase()}</Button>)}
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {next ? (
        <ConfirmDialog open onOpenChange={(o) => !o && setNext(null)} title={`Mark as ${TOURNAMENT_STATUS_LABELS[next].toLowerCase()}?`}
          description={danger(next) ? "This cannot be undone." : "You can still edit settings while the tournament is a draft or upcoming."} confirmLabel="Confirm" danger={danger(next)} pending={pending}
          onConfirm={async () => { await run(() => apiRequest("PATCH", `/api/admin/tournaments/${id}`, { status: next })); setNext(null); }} />
      ) : null}
    </div>
  );
}
