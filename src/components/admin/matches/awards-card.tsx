"use client";
import { Award, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, useMutation } from "@/components/admin/league/form-kit";
import { apiRequest } from "@/lib/client/api";

export interface AwardPlayerOption { id: string; name: string }
export interface AwardTeamGroup { teamId: string; teamName: string; players: AwardPlayerOption[] }
export interface Performer { playerId: string; name: string; teamName: string; points: number; summary: string }
interface Pick { playerId: string; name: string; points: number }

/** Choose Man of the Match and MVP. Suggestions come from the scorecard (published formula) but the administrator decides. */
export function AwardsCard({ matchId, groups, current, suggestion, performers, canEdit }: {
  matchId: string; groups: AwardTeamGroup[]; canEdit: boolean;
  current: { manOfTheMatchId: string | null; mvpId: string | null; note: string };
  suggestion: { manOfTheMatch: Pick | null; mvp: Pick | null };
  performers: Performer[];
}) {
  const router = useRouter();
  const [mom, setMom] = useState(current.manOfTheMatchId ?? "");
  const [mvp, setMvp] = useState(current.mvpId ?? "");
  const [note, setNote] = useState(current.note);
  const [saved, setSaved] = useState(false);
  const { pending, error, setError, run } = useMutation();
  const dirty = mom !== (current.manOfTheMatchId ?? "") || mvp !== (current.mvpId ?? "") || note !== current.note;
  const nameOf = (id: string) => groups.flatMap((g) => g.players).find((p) => p.id === id)?.name ?? "";

  const options = (
    <>
      <option value="">Not chosen</option>
      {groups.map((g) => <optgroup key={g.teamId} label={g.teamName}>{g.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
    </>
  );
  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null); setSaved(false);
    await run(() => apiRequest("POST", `/api/admin/matches/${matchId}/awards`, { manOfTheMatchId: mom || null, mvpId: mvp || null, note: note.trim() }), () => { setSaved(true); router.refresh(); });
  }
  return (
    <Card className="mt-6">
      <CardHeader><CardTitle className="flex items-center gap-2"><Award className="h-5 w-5 text-gold" aria-hidden />Man of the Match and MVP</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        {canEdit ? (
          <form onSubmit={save} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="aw-mom" label="Man of the Match" hint="The match's outstanding player.">
                <Select id="aw-mom" value={mom} onChange={(e) => { setMom(e.target.value); setSaved(false); }} disabled={pending}>{options}</Select>
                {suggestion.manOfTheMatch && mom !== suggestion.manOfTheMatch.playerId ? <button type="button" className="mt-1.5 flex items-center gap-1 text-sm text-gold hover:underline" onClick={() => { setMom(suggestion.manOfTheMatch!.playerId); setSaved(false); }}><Sparkles className="h-3.5 w-3.5" aria-hidden />Suggested: {suggestion.manOfTheMatch.name} ({suggestion.manOfTheMatch.points} pts)</button> : null}
              </Field>
              <Field id="aw-mvp" label="Most Valuable Player" hint="Highest overall impact, from either side.">
                <Select id="aw-mvp" value={mvp} onChange={(e) => { setMvp(e.target.value); setSaved(false); }} disabled={pending}>{options}</Select>
                {suggestion.mvp && mvp !== suggestion.mvp.playerId ? <button type="button" className="mt-1.5 flex items-center gap-1 text-sm text-gold hover:underline" onClick={() => { setMvp(suggestion.mvp!.playerId); setSaved(false); }}><Sparkles className="h-3.5 w-3.5" aria-hidden />Suggested: {suggestion.mvp.name} ({suggestion.mvp.points} pts)</button> : null}
              </Field>
            </div>
            <Field id="aw-note" label="Citation (optional)"><Input id="aw-note" value={note} maxLength={300} placeholder="e.g. 64 off 40 balls and a catch" onChange={(e) => { setNote(e.target.value); setSaved(false); }} disabled={pending} /></Field>
            {error ? <Alert variant="error">{error}</Alert> : null}
            {saved && !dirty ? <Alert variant="success">Awards saved{mom ? `: ${nameOf(mom)} is Man of the Match` : ""}{mvp ? `, ${nameOf(mvp)} is MVP` : ""}.</Alert> : null}
            <Button type="submit" disabled={pending || !dirty}>{pending ? "Saving…" : "Save awards"}</Button>
          </form>
        ) : <p className="text-chalk-dim">Man of the Match: <strong>{nameOf(mom) || "not chosen"}</strong> · MVP: <strong>{nameOf(mvp) || "not chosen"}</strong></p>}
        {performers.length ? (
          <div>
            <p className="text-sm font-medium text-chalk-dim">Top performers (performance points)</p>
            <ol className="mt-2 divide-y divide-chalk/10 text-sm">
              {performers.map((p) => <li key={p.playerId} className="flex items-baseline justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{p.name} <span className="text-chalk-mute">· {p.teamName} · {p.summary}</span></span><span className="font-semibold tabular-nums text-gold">{p.points}</span></li>)}
            </ol>
            <p className="mt-2 text-xs text-chalk-mute">Points: 1 per run (+1 per four, +2 per six, +10 for 50, +25 for 100, −5 for a duck); 25 per wicket (+8 per maiden, +10 for 3 wickets, +20 for 5); 10 per catch, stumping or run-out.</p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
