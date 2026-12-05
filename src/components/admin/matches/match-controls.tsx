"use client";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, useMutation } from "@/components/admin/league/form-kit";
import { MatchForm, type EditableMatch, type NamedOption, type ScorerOption, type TournamentOption } from "@/components/admin/matches/match-form";
import { MAX_RESERVES } from "@/domain/match-rules";
import { apiRequest } from "@/lib/client/api";
import type { Lineup, LineupPlayer } from "@/types/match";

export function MatchEditDialog(props: { match: EditableMatch; tournaments: TournamentOption[]; teams: NamedOption[]; scorers: ScorerOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline"><Pencil className="h-4 w-4" aria-hidden />Edit / reschedule</Button></DialogTrigger>
      <DialogContent title="Edit match" className="max-h-[90vh] max-w-3xl overflow-y-auto"><MatchForm {...props} onDone={() => setOpen(false)} /></DialogContent>
    </Dialog>
  );
}

/** A button that asks for a written reason before a sensitive action. The reason is stored in the audit log. */
export function ReasonButton({
  label, title, description, url, body, confirm, danger, variant = "outline", minLength = 3,
}: { label: string; title: string; description: string; url: string; body?: Record<string, unknown>; confirm: string; danger?: boolean; variant?: "outline" | "ghost" | "danger"; minLength?: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, setError, run } = useMutation();
  return (
    <>
      <Button variant={variant} onClick={() => { setOpen(true); setReason(""); setError(null); }}>{label}</Button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) setOpen(o); }}>
        <DialogContent title={title} description={description}>
          <Field id={`reason-${label}`} label="Reason"><Input id={`reason-${label}`} value={reason} onChange={(e) => setReason(e.target.value)} disabled={pending} maxLength={300} /></Field>
          {error ? <Alert variant="error" className="mt-3">{error}</Alert> : null}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button variant={danger ? "danger" : "primary"} disabled={pending || reason.trim().length < minLength}
              onClick={() => void run(() => apiRequest("POST", url, { ...body, reason: reason.trim() }), () => setOpen(false))}>{pending ? "Working…" : confirm}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StartMatchButton({ matchId, ready }: { matchId: string; ready: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useMutation();
  return (
    <>
      <Button disabled={!ready} onClick={() => setOpen(true)}>Start match</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Start this match?" pending={pending}
        description="The playing XI, teams, date and overs are locked once the match starts. The assigned scorer can then begin scoring." confirmLabel="Start match"
        onConfirm={() => void run(() => apiRequest("POST", `/api/admin/matches/${matchId}/start`, {}), () => setOpen(false))} />
      {error && open === false ? <p role="alert" className="text-sm text-live">{error}</p> : null}
    </>
  );
}

export function FinalizeButtons({ matchId, canFinish, provisional }: { matchId: string; canFinish: boolean; provisional: string | null }) {
  const [mode, setMode] = useState<null | "computed" | "no_result">(null);
  const { pending, error, run } = useMutation();
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!canFinish} onClick={() => setMode("computed")}>Finalize result</Button>
        <Button variant="outline" onClick={() => setMode("no_result")}>Declare no result</Button>
      </div>
      {error && mode === null ? <p role="alert" className="mt-2 text-sm text-live">{error}</p> : null}
      <ConfirmDialog open={mode !== null} onOpenChange={(o) => !o && setMode(null)} pending={pending} danger={mode === "no_result"}
        title={mode === "no_result" ? "Declare no result?" : "Finalize this result?"}
        description={mode === "no_result" ? "Both teams receive the no-result points and the match adds nothing to net run rate." : `${provisional ?? "The scorecard decides the result."} Points and the table update immediately. Correcting it afterwards needs a Super Admin or Admin to reopen the match.`}
        confirmLabel={mode === "no_result" ? "Declare no result" : "Finalize"}
        onConfirm={() => void run(() => apiRequest("POST", `/api/admin/matches/${matchId}/finalize`, { outcome: mode }), () => setMode(null))} />
    </>
  );
}

export function TossForm({ matchId, teams, current }: { matchId: string; teams: NamedOption[]; current: { winnerTeamId: string; decision: string; note: string } | null }) {
  const [winner, setWinner] = useState(current?.winnerTeamId ?? teams[0]?.id ?? "");
  const [decision, setDecision] = useState(current?.decision ?? "bat");
  const [note, setNote] = useState(current?.note ?? "");
  const { pending, error, run } = useMutation();
  const [saved, setSaved] = useState(false);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSaved(false); void run(() => apiRequest("PUT", `/api/admin/matches/${matchId}/toss`, { winnerTeamId: winner, decision, note }), () => setSaved(true)); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="toss-w" label="Toss won by"><Select id="toss-w" value={winner} onChange={(e) => setWinner(e.target.value)} disabled={pending}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field id="toss-d" label="Chose to"><Select id="toss-d" value={decision} onChange={(e) => setDecision(e.target.value)} disabled={pending}><option value="bat">Bat first</option><option value="bowl">Bowl first</option></Select></Field>
      </div>
      <Field id="toss-n" label="Toss details (optional)"><Input id="toss-n" value={note} onChange={(e) => setNote(e.target.value)} disabled={pending} maxLength={200} /></Field>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {saved ? <Alert variant="success">Toss saved.</Alert> : null}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : current ? "Update toss" : "Save toss"}</Button>
    </form>
  );
}

type Role = "xi" | "reserve" | "none";
/** Playing XI picker for one team. Hard rules are enforced on the server too; this just makes mistakes hard to make. */
export function LineupEditor({ matchId, teamId, teamName, squad, playersPerSide, current, locked }: {
  matchId: string; teamId: string; teamName: string; squad: LineupPlayer[]; playersPerSide: number; current: Lineup | undefined; locked: boolean;
}) {
  const initialRole = (id: string): Role => (current?.xi.some((p) => p.id === id) ? "xi" : current?.reserves.some((p) => p.id === id) ? "reserve" : "none");
  const [roles, setRoles] = useState<Record<string, Role>>(Object.fromEntries(squad.map((p) => [p.id, initialRole(p.id)])));
  const [captain, setCaptain] = useState(current?.captainId ?? "");
  const [keeper, setKeeper] = useState(current?.wicketkeeperId ?? "");
  const { pending, error, setError, run } = useMutation();
  const [saved, setSaved] = useState(false);
  const xi = squad.filter((p) => roles[p.id] === "xi");
  const reserves = squad.filter((p) => roles[p.id] === "reserve");
  const problem = xi.length !== playersPerSide ? `Select exactly ${playersPerSide} players (${xi.length} selected).` : reserves.length > MAX_RESERVES ? `At most ${MAX_RESERVES} reserves.` : !xi.some((p) => p.id === captain) ? "Choose a captain from the XI." : !xi.some((p) => p.id === keeper) ? "Choose a wicketkeeper from the XI." : null;
  const setRole = (id: string, r: Role) => { setSaved(false); setRoles((x) => ({ ...x, [id]: r })); if (r !== "xi") { if (captain === id) setCaptain(""); if (keeper === id) setKeeper(""); } };

  return (
    <div>
      <div className="flex items-baseline justify-between"><h3 className="text-xl">{teamName}</h3><span className="text-sm text-chalk-mute">{xi.length}/{playersPerSide} selected</span></div>
      {squad.length === 0 ? <Alert variant="info" className="mt-3">This team has no approved, active players in its season squad yet.</Alert> : (
        <ul className="mt-3 divide-y divide-chalk/10 rounded-md border border-chalk/10">
          {squad.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 p-2.5">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <Select aria-label={`${p.name}: selection`} value={roles[p.id] ?? "none"} onChange={(e) => setRole(p.id, e.target.value as Role)} disabled={locked || pending} className="h-9 w-32">
                <option value="none">Not playing</option><option value="xi">Playing XI</option><option value="reserve">Reserve</option>
              </Select>
              <label className="flex items-center gap-1.5 text-sm"><input type="radio" name={`cap-${teamId}`} checked={captain === p.id} disabled={locked || pending || roles[p.id] !== "xi"} onChange={() => { setCaptain(p.id); setSaved(false); }} />Captain</label>
              <label className="flex items-center gap-1.5 text-sm"><input type="radio" name={`wk-${teamId}`} checked={keeper === p.id} disabled={locked || pending || roles[p.id] !== "xi"} onChange={() => { setKeeper(p.id); setSaved(false); }} />Keeper</label>
            </li>
          ))}
        </ul>
      )}
      {problem && !locked ? <p className="mt-3 text-sm text-chalk-mute">{problem}</p> : null}
      {error ? <Alert variant="error" className="mt-3">{error}</Alert> : null}
      {saved ? <Alert variant="success" className="mt-3">Playing XI saved.</Alert> : null}
      {!locked ? (
        <Button className="mt-3" disabled={pending || Boolean(problem)} onClick={() => { setError(null); setSaved(false); void run(() => apiRequest("PUT", `/api/admin/matches/${matchId}/lineup`, { teamId, xi: xi.map((p) => p.id), reserves: reserves.map((p) => p.id), captainId: captain, wicketkeeperId: keeper }), () => setSaved(true)); }}>
          {pending ? "Saving…" : current ? "Update playing XI" : "Save playing XI"}
        </Button>
      ) : <p className="mt-3 text-sm text-chalk-mute">The playing XI is locked because the match has started.</p>}
    </div>
  );
}
