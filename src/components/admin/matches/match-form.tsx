"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { FORMAT_PRESETS, formatLabelFor, isBeforeStart } from "@/domain/match-rules";
import { apiRequest } from "@/lib/client/api";
import { toDhakaInput } from "@/lib/utils/format";
import { createMatchSchema, updateMatchSchema } from "@/lib/validation/match";
import type { Match } from "@/types/match";

export interface TournamentOption { id: string; name: string; seasonName: string; oversPerInnings: number; teamIds: string[]; venues: string[] }
export interface NamedOption { id: string; name: string }
export interface ScorerOption { uid: string; label: string }
export interface EditableMatch extends Match { scorerUid: string | null; notes: string }

/** Create (a page) and edit (a dialog) share this form. After the first ball, fields that define the match are locked. */
export function MatchForm({
  tournaments, teams, scorers, match, onDone,
}: { tournaments: TournamentOption[]; teams: NamedOption[]; scorers: ScorerOption[]; match?: EditableMatch; onDone?: () => void }) {
  const router = useRouter();
  const editing = Boolean(match);
  const locked = match ? !isBeforeStart(match.status) : false;
  const { pending, error, setError, run } = useMutation();
  const [tournamentId, setTournamentId] = useState(match?.tournamentId ?? tournaments[0]?.id ?? "");
  const local = match ? toDhakaInput(match.startsAt) : "";
  const initial = {
    teamAId: match?.teamAId ?? "", teamBId: match?.teamBId ?? "", date: local.slice(0, 10), time: local.slice(11, 16) || "09:00",
    venue: match?.venue ?? "", ground: match?.ground ?? "", overs: match ? String(match.rules.oversPerInnings) : "", matchNumber: match ? String(match.matchNumber) : "",
    title: match?.title ?? "", stageType: match?.stageType ?? "league", stage: match?.stage ?? "", scorerUid: match?.scorerUid ?? "", notes: match?.notes ?? "",
    published: match?.published ?? false, umpire1: match?.officials.umpire1 ?? "", umpire2: match?.officials.umpire2 ?? "",
    thirdUmpire: match?.officials.thirdUmpire ?? "", referee: match?.officials.referee ?? "",
  };
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const tournament = tournaments.find((t) => t.id === tournamentId);
  const teamChoices = teams.filter((t) => !tournament || tournament.teamIds.includes(t.id));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const full = {
      teamAId: v.teamAId, teamBId: v.teamBId, startsAt: `${v.date}T${v.time}`, venue: v.venue, ground: v.ground, stageType: v.stageType, stage: v.stage,
      officials: { umpire1: v.umpire1, umpire2: v.umpire2, thirdUmpire: v.thirdUmpire, referee: v.referee }, scorerUid: v.scorerUid || null, notes: v.notes, published: v.published,
      ...(v.overs ? { oversPerInnings: Number(v.overs) } : {}), ...(v.matchNumber ? { matchNumber: Number(v.matchNumber) } : {}), ...(v.title ? { title: v.title } : {}),
    };
    if (!editing) {
      const parsed = createMatchSchema.safeParse({ tournamentId, ...full });
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest<{ id: string }>("POST", "/api/admin/matches", parsed.data), (r) => router.push(`/admin/matches/${(r as { id: string }).id}`));
      return;
    }
    const was = { ...initial };
    const changed: Record<string, unknown> = {};
    const flat = { ...v, startsAt: `${v.date}T${v.time}` };
    const wasFlat = { ...was, startsAt: `${was.date}T${was.time}` };
    for (const k of ["teamAId", "teamBId", "venue", "ground", "stageType", "stage", "notes", "published", "startsAt"] as const) if (flat[k] !== wasFlat[k]) changed[k] = k === "startsAt" ? full.startsAt : full[k as keyof typeof full] ?? flat[k];
    if (v.overs !== was.overs && v.overs) changed.oversPerInnings = Number(v.overs);
    if (v.matchNumber !== was.matchNumber && v.matchNumber) changed.matchNumber = Number(v.matchNumber);
    if (v.title !== was.title && v.title) changed.title = v.title;
    if (v.scorerUid !== was.scorerUid) changed.scorerUid = v.scorerUid || null;
    if (["umpire1", "umpire2", "thirdUmpire", "referee"].some((k) => v[k as "umpire1"] !== was[k as "umpire1"])) changed.officials = full.officials;
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    const parsed = updateMatchSchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/matches/${match!.id}`, parsed.data), () => onDone?.());
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate aria-busy={pending}>
      {locked ? <Alert variant="info">This match has started. Teams, date, overs and match number are locked.</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {!editing ? (
          <Field id="m-t" label="Tournament" className="sm:col-span-2">
            <Select id="m-t" value={tournamentId} onChange={(e) => { setTournamentId(e.target.value); setV((x) => ({ ...x, teamAId: "", teamBId: "", overs: "" })); }} disabled={pending}>
              {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.seasonName})</option>)}
            </Select>
          </Field>
        ) : null}
        <Field id="m-a" label="Team A"><Select id="m-a" value={v.teamAId} onChange={set("teamAId")} disabled={pending || locked}><option value="">Choose a team</option>{teamChoices.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field id="m-b" label="Team B"><Select id="m-b" value={v.teamBId} onChange={set("teamBId")} disabled={pending || locked}><option value="">Choose a team</option>{teamChoices.filter((t) => t.id !== v.teamAId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field id="m-d" label="Date"><Input id="m-d" type="date" value={v.date} onChange={set("date")} disabled={pending || locked} /></Field>
        <Field id="m-time" label="Start time" hint="Bangladesh time"><Input id="m-time" type="time" value={v.time} onChange={set("time")} disabled={pending || locked} /></Field>
        <Field id="m-v" label="Venue">
          <Input id="m-v" list="m-venues" value={v.venue} onChange={set("venue")} disabled={pending} />
          <datalist id="m-venues">{(tournament?.venues ?? []).map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field id="m-g" label="Ground details (optional)"><Input id="m-g" value={v.ground} onChange={set("ground")} disabled={pending} /></Field>
        <Field id="m-o" label="Overs per innings" hint={`Blank = tournament default${tournament ? ` (${tournament.oversPerInnings}, ${formatLabelFor(tournament.oversPerInnings)})` : ""}. Common: ${FORMAT_PRESETS.join(", ")}. Any number 1-50 works.`}>
          <Input id="m-o" type="number" min={1} max={50} value={v.overs} onChange={set("overs")} disabled={pending || locked} />
        </Field>
        <Field id="m-n" label="Match number" hint="Blank = next number"><Input id="m-n" type="number" min={1} value={v.matchNumber} onChange={set("matchNumber")} disabled={pending || locked} /></Field>
        <Field id="m-title" label="Title (optional)"><Input id="m-title" value={v.title} onChange={set("title")} disabled={pending} placeholder="Match 3" /></Field>
        <Field id="m-st" label="Stage type"><Select id="m-st" value={v.stageType} onChange={set("stageType")} disabled={pending || locked}><option value="league">League (counts for the points table)</option><option value="playoff">Playoff / final</option></Select></Field>
        <Field id="m-stage" label="Stage name (optional)"><Input id="m-stage" value={v.stage} onChange={set("stage")} disabled={pending} placeholder="Group A, Semi-final, Final" /></Field>
        <Field id="m-sc" label="Assigned scorer"><Select id="m-sc" value={v.scorerUid} onChange={set("scorerUid")} disabled={pending}><option value="">Not assigned</option>{scorers.map((s) => <option key={s.uid} value={s.uid}>{s.label}</option>)}</Select></Field>
      </div>
      <fieldset className="grid gap-4 rounded-md border border-chalk/10 p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium text-chalk-dim">Match officials (optional)</legend>
        <Field id="m-u1" label="Umpire 1"><Input id="m-u1" value={v.umpire1} onChange={set("umpire1")} disabled={pending} /></Field>
        <Field id="m-u2" label="Umpire 2"><Input id="m-u2" value={v.umpire2} onChange={set("umpire2")} disabled={pending} /></Field>
        <Field id="m-u3" label="Third umpire"><Input id="m-u3" value={v.thirdUmpire} onChange={set("thirdUmpire")} disabled={pending} /></Field>
        <Field id="m-ref" label="Match referee"><Input id="m-ref" value={v.referee} onChange={set("referee")} disabled={pending} /></Field>
      </fieldset>
      <Field id="m-notes" label="Internal notes (staff only)"><Textarea id="m-notes" value={v.notes} onChange={set("notes")} disabled={pending} className="min-h-20" /></Field>
      <Field id="m-pub" label="Visibility">
        <Select id="m-pub" value={v.published ? "yes" : "no"} onChange={(e) => setV((x) => ({ ...x, published: e.target.value === "yes" }))} disabled={pending}>
          <option value="no">Draft (staff only)</option><option value="yes">Published (visible to the public)</option>
        </Select>
      </Field>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="flex justify-end gap-2">
        {onDone ? <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>Cancel</Button> : null}
        <Button type="submit" disabled={pending || (!editing && tournaments.length === 0)}>{pending ? "Saving…" : editing ? "Save changes" : "Create match"}</Button>
      </div>
    </form>
  );
}
