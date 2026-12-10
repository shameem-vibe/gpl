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
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { ImageUrlInput } from "@/components/shared/image-url-field";
import { apiRequest } from "@/lib/client/api";
import { TEAM_STATUS_LABELS } from "@/lib/constants/league";
import { teamTheme } from "@/lib/utils/team-theme";
import { createTeamSchema, updateTeamSchema } from "@/lib/validation/league";
import { TEAM_STATUSES, type Team, type TeamStatus } from "@/types/league";

export function TeamFormDialog({ team }: { team?: Team }) {
  const editing = Boolean(team);
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run, router } = useMutation();
  const initial = {
    name: team?.name ?? "", shortName: team?.shortName ?? "", primaryColor: team?.primaryColor ?? "#D4A93C", secondaryColor: team?.secondaryColor ?? "#FFFFFF",
    ownerName: team?.ownerName ?? "", description: team?.description ?? "", logoUrl: team?.logoUrl ?? "", status: (team?.status ?? "active") as TeamStatus,
  };
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { status, ...rest } = v;
    if (!editing) {
      const parsed = createTeamSchema.safeParse(rest);
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest<{ id: string }>("POST", "/api/admin/teams", parsed.data), (r) => { setOpen(false); router.push(`/admin/teams/${r.id}`); });
      return;
    }
    const changed = Object.fromEntries(Object.entries({ ...rest, status }).filter(([k, x]) => x !== (initial as Record<string, unknown>)[k]));
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    const parsed = updateTeamSchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/teams/${team!.id}`, parsed.data), () => setOpen(false));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(initial); setError(null); } }}>
      <DialogTrigger asChild>
        {editing ? <Button variant="outline"><Pencil className="h-4 w-4" aria-hidden />Edit team</Button> : <Button><Plus className="h-4 w-4" aria-hidden />New team</Button>}
      </DialogTrigger>
      <DialogContent title={editing ? "Edit team" : "New team"} description="Permanent team identity. Owners, captains and squads are set per season." className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <Field id="t-name" label="Team name"><Input id="t-name" value={v.name} onChange={set("name")} disabled={pending} required /></Field>
            <Field id="t-short" label="Short name" hint="2 to 5 letters"><Input id="t-short" value={v.shortName} onChange={set("shortName")} maxLength={5} disabled={pending} required /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="t-c1" label="Theme colour" hint="Used as the team's card and highlight colour across the whole website."><Input id="t-c1" type="color" value={v.primaryColor} onChange={set("primaryColor")} disabled={pending} className="p-1" /></Field>
            <Field id="t-c2" label="Secondary colour"><Input id="t-c2" type="color" value={v.secondaryColor} onChange={set("secondaryColor")} disabled={pending} className="p-1" /></Field>
          </div>
          <div aria-label="Theme preview" className="flex items-center justify-between rounded-md border-2 px-4 py-3 text-lg font-medium" style={teamTheme(v.primaryColor).surface}>
            <span>{v.name || "Team name"}</span><span className="text-sm opacity-80">{v.shortName || "SHT"} · preview</span>
          </div>
          <Field id="t-owner" label="Owner" hint="Default owner. Each season records its own owner when the team is registered."><Input id="t-owner" value={v.ownerName} onChange={set("ownerName")} disabled={pending} /></Field>
          <Field id="t-logo" label="Logo link (optional)" hint="A direct https link to a picture hosted elsewhere."><ImageUrlInput id="t-logo" label="team logo" value={v.logoUrl} onChange={(x) => setV((y) => ({ ...y, logoUrl: x }))} disabled={pending} /></Field>
          <Field id="t-desc" label="Description"><Textarea id="t-desc" value={v.description} onChange={set("description")} disabled={pending} /></Field>
          {editing ? (
            <Field id="t-status" label="Status" hint="Inactive teams are hidden from the public team list and cannot be registered in new seasons.">
              <Select id="t-status" value={v.status} onChange={set("status")} disabled={pending}>{TEAM_STATUSES.map((s) => <option key={s} value={s}>{TEAM_STATUS_LABELS[s]}</option>)}</Select>
            </Field>
          ) : null}
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create team"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Registers a permanent team in a season. `fixed` pins either the season or the team; the other is chosen from `options`. */
export function RegisterTeamForm({ fixed, options, label }: {
  fixed: { seasonId: string } | { teamId: string }; options: { id: string; name: string }[]; label: string;
}) {
  const [choice, setChoice] = useState("");
  const [owner, setOwner] = useState("");
  const { pending, error, run } = useMutation();
  if (!options.length) return <p className="text-sm text-chalk-mute">Nothing available to register right now.</p>;
  const seasonId = "seasonId" in fixed ? fixed.seasonId : choice;
  const teamId = "teamId" in fixed ? fixed.teamId : choice;
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
      e.preventDefault();
      if (!choice) return;
      if (await run(() => apiRequest("POST", `/api/admin/seasons/${seasonId}/teams`, { teamId, ...(owner.trim() ? { ownerName: owner.trim() } : {}) }))) { setChoice(""); setOwner(""); }
    }}>
      <Field id="reg-choice" label={label} className="min-w-52"><Select id="reg-choice" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={pending}><option value="">Choose…</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
      <Field id="reg-owner" label="Season owner (optional)" className="min-w-52"><Input id="reg-owner" value={owner} onChange={(e) => setOwner(e.target.value)} disabled={pending} /></Field>
      <Button type="submit" disabled={pending || !choice}>{pending ? "Registering…" : "Register"}</Button>
      {error ? <Alert variant="error" className="basis-full">{error}</Alert> : null}
    </form>
  );
}

export function SeasonTeamActions({ seasonId, teamId, ownerName, canWithdraw }: { seasonId: string; teamId: string; ownerName: string; canWithdraw: boolean }) {
  const [owner, setOwner] = useState(ownerName);
  const [confirm, setConfirm] = useState(false);
  const { pending, error, run } = useMutation();
  const url = `/api/admin/seasons/${seasonId}/teams/${teamId}`;
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(() => apiRequest("PATCH", url, { ownerName: owner.trim() })); }}>
        <Field id="so-owner" label="Owner this season" className="min-w-56"><Input id="so-owner" value={owner} onChange={(e) => setOwner(e.target.value)} disabled={pending} /></Field>
        <Button type="submit" variant="outline" disabled={pending || owner.trim() === ownerName}>Save owner</Button>
        {canWithdraw ? <Button type="button" variant="ghost" onClick={() => setConfirm(true)} disabled={pending}>Withdraw team from season</Button> : null}
      </form>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Withdraw this team?" description="The team leaves this season. Its record stays in the season history. The squad must be empty first." confirmLabel="Withdraw" danger pending={pending}
        onConfirm={async () => { await run(() => apiRequest("PATCH", url, { status: "withdrawn" })); setConfirm(false); }} />
    </div>
  );
}
