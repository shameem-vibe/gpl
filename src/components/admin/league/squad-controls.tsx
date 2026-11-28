"use client";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, numOrNull, useMutation } from "@/components/admin/league/form-kit";
import { apiRequest } from "@/lib/client/api";

export function AddToSquadForm({ seasonId, teamId, candidates, full }: { seasonId: string; teamId: string; candidates: { id: string; name: string }[]; full: boolean }) {
  const [playerId, setPlayerId] = useState("");
  const [jersey, setJersey] = useState("");
  const { pending, error, run } = useMutation();
  if (full) return <Alert variant="info">This squad is full.</Alert>;
  if (!candidates.length) return <p className="text-sm text-chalk-mute">No eligible players. Players must be approved and active in this season, and not already in a team. Enrol players from the season&apos;s player pool.</p>;
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
      e.preventDefault();
      if (!playerId) return;
      const j = numOrNull(jersey);
      if (await run(() => apiRequest("POST", `/api/admin/seasons/${seasonId}/squad`, { action: "add", teamId, playerId, ...(j !== null ? { jerseyNumber: j } : {}) }))) { setPlayerId(""); setJersey(""); }
    }}>
      <Field id="sq-player" label="Add player" className="min-w-56"><Select id="sq-player" value={playerId} onChange={(e) => setPlayerId(e.target.value)} disabled={pending}><option value="">Choose…</option>{candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field id="sq-jersey" label="Jersey (optional)" className="w-32"><Input id="sq-jersey" type="number" min={0} max={99} value={jersey} onChange={(e) => setJersey(e.target.value)} disabled={pending} /></Field>
      <Button type="submit" disabled={pending || !playerId}>{pending ? "Adding…" : "Add to squad"}</Button>
      {error ? <Alert variant="error" className="basis-full">{error}</Alert> : null}
    </form>
  );
}

export function SquadMemberActions({ seasonId, playerId, playerName, otherTeams, isLeader }: {
  seasonId: string; playerId: string; playerName: string; otherTeams: { id: string; name: string }[]; isLeader: boolean;
}) {
  const [remove, setRemove] = useState(false);
  const [open, setOpen] = useState(false);
  const [toTeam, setToTeam] = useState("");
  const [jersey, setJersey] = useState("");
  const { pending, error, setError, run } = useMutation();
  const url = `/api/admin/seasons/${seasonId}/squad`;
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {otherTeams.length ? (
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setError(null); }}>
          <DialogTrigger asChild><Button size="sm" variant="ghost">Transfer</Button></DialogTrigger>
          <DialogContent title={`Transfer ${playerName}`} description="Moves the player to another team this season. The earlier assignment stays in the player's history.">
            <form className="space-y-4" onSubmit={async (e) => {
              e.preventDefault();
              if (!toTeam) return;
              const j = numOrNull(jersey);
              await run(() => apiRequest("POST", url, { action: "transfer", playerId, toTeamId: toTeam, ...(j !== null ? { jerseyNumber: j } : {}) }), () => setOpen(false));
            }}>
              <Field id="tr-team" label="New team"><Select id="tr-team" value={toTeam} onChange={(e) => setToTeam(e.target.value)} disabled={pending}><option value="">Choose…</option>{otherTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
              <Field id="tr-jersey" label="Jersey in the new team (optional)" hint="Leave empty to keep the current number."><Input id="tr-jersey" type="number" min={0} max={99} value={jersey} onChange={(e) => setJersey(e.target.value)} disabled={pending} /></Field>
              {error ? <Alert variant="error">{error}</Alert> : null}
              <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending || !toTeam}>{pending ? "Transferring…" : "Transfer"}</Button></div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
      <Button size="sm" variant="ghost" onClick={() => { setError(null); setRemove(true); }}>Remove</Button>
      <ConfirmDialog open={remove} onOpenChange={setRemove} title={`Remove ${playerName}?`} description={isLeader ? "This player is the captain or vice-captain. That role is cleared when they leave the squad." : "The player returns to the season's player pool. The assignment stays in their history."} confirmLabel="Remove from squad" danger pending={pending}
        onConfirm={async () => { await run(() => apiRequest("POST", url, { action: "remove", playerId })); setRemove(false); }} />
      {error && !open ? <span role="alert" className="basis-full text-right text-xs text-live">{error}</span> : null}
    </div>
  );
}

export function CaptainForm({ seasonId, teamId, members, captainId, viceId }: {
  seasonId: string; teamId: string; members: { id: string; name: string }[]; captainId: string | null; viceId: string | null;
}) {
  const [captain, setCaptain] = useState(captainId ?? "");
  const [vice, setVice] = useState(viceId ?? "");
  const { pending, error, run } = useMutation();
  const dirty = captain !== (captainId ?? "") || vice !== (viceId ?? "");
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(() => apiRequest("PUT", `/api/admin/seasons/${seasonId}/teams/${teamId}/captains`, { captainPlayerId: captain || null, viceCaptainPlayerId: vice || null })); }}>
      <Field id="cap" label="Captain" className="min-w-48"><Select id="cap" value={captain} onChange={(e) => setCaptain(e.target.value)} disabled={pending || !members.length}><option value="">None</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      <Field id="vice" label="Vice-captain" className="min-w-48"><Select id="vice" value={vice} onChange={(e) => setVice(e.target.value)} disabled={pending || !members.length}><option value="">None</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      <Button type="submit" variant="outline" disabled={pending || !dirty}>{pending ? "Saving…" : "Save leadership"}</Button>
      {error ? <Alert variant="error" className="basis-full">{error}</Alert> : null}
    </form>
  );
}
