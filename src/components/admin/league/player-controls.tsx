"use client";
import type { PlayerCategory } from "@/types/player-category";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, firstIssue, numOrNull, useMutation } from "@/components/admin/league/form-kit";
import { ImageUrlInput } from "@/components/shared/image-url-field";
import { apiRequest } from "@/lib/client/api";
import {
  BATTING_STYLE_LABELS, BOWLING_STYLE_LABELS, PARTICIPATION_STATUS_LABELS, PLAYER_STATUS_LABELS, PLAYING_ROLE_LABELS, REGISTRATION_STATUS_LABELS,
} from "@/lib/constants/league";
import { createPlayerSchema, updatePlayerSchema, updateSeasonPlayerSchema } from "@/lib/validation/league";
import {
  BATTING_STYLES, BOWLING_STYLES, PARTICIPATION_STATUSES, PLAYER_STATUSES, PLAYING_ROLES, REGISTRATION_STATUSES,
  type Player, type PlayerPrivateProfile, type SeasonPlayer,
} from "@/types/league";

export function PlayerFormDialog({ player, privateProfile }: { player?: Player; privateProfile?: PlayerPrivateProfile | null }) {
  const editing = Boolean(player);
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run, router } = useMutation();
  const initial = {
    fullName: player?.fullName ?? "", dateOfBirth: privateProfile?.dateOfBirth ?? "", phoneNumber: privateProfile?.phoneNumber ?? "",
    email: privateProfile?.email ?? "", address: privateProfile?.address ?? "", village: player?.village ?? "Gobindapur",
    playingRole: player?.playingRole ?? "batsman", battingStyle: player?.battingStyle ?? "right_hand", bowlingStyle: player?.bowlingStyle ?? "none",
    jerseyNumber: player?.jerseyNumber === null || player?.jerseyNumber === undefined ? "" : String(player.jerseyNumber),
    biography: player?.biography ?? "", previousExperience: player?.previousExperience ?? "", profileImageUrl: player?.profileImageUrl ?? "", status: player?.status ?? "active",
  };
  const [v, setV] = useState<Record<keyof typeof initial, string>>(initial);
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const body = (x: typeof v) => ({ ...x, jerseyNumber: numOrNull(x.jerseyNumber) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { status, ...rest } = body(v);
    if (!editing) {
      const parsed = createPlayerSchema.safeParse(rest);
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest<{ id: string }>("POST", "/api/admin/players", parsed.data), (r) => { setOpen(false); router.push(`/admin/players/${r.id}`); });
      return;
    }
    const before = body(initial as typeof v);
    const changed = Object.fromEntries(Object.entries({ ...rest, status }).filter(([k, x]) => x !== (before as Record<string, unknown>)[k]));
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    const parsed = updatePlayerSchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/players/${player!.id}`, parsed.data), () => setOpen(false));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(initial); setError(null); } }}>
      <DialogTrigger asChild>
        {editing ? <Button variant="outline"><Pencil className="h-4 w-4" aria-hidden />Edit player</Button> : <Button><Plus className="h-4 w-4" aria-hidden />New player</Button>}
      </DialogTrigger>
      <DialogContent title={editing ? "Edit player" : "New player"} description="Phone, email, address and date of birth are private and never shown on the public site." className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="p-name" label="Full name"><Input id="p-name" value={v.fullName} onChange={set("fullName")} disabled={pending} required /></Field>
            <Field id="p-dob" label="Date of birth (private)"><Input id="p-dob" type="date" value={v.dateOfBirth} onChange={set("dateOfBirth")} disabled={pending} required /></Field>
            <Field id="p-phone" label="Mobile number (private)" hint="01XXXXXXXXX"><Input id="p-phone" type="tel" inputMode="tel" value={v.phoneNumber} onChange={set("phoneNumber")} disabled={pending} required /></Field>
            <Field id="p-email" label="Email (private, optional)"><Input id="p-email" type="email" value={v.email} onChange={set("email")} disabled={pending} /></Field>
            <Field id="p-address" label="Address (private)"><Input id="p-address" value={v.address} onChange={set("address")} disabled={pending} required /></Field>
            <Field id="p-village" label="Village"><Input id="p-village" value={v.village} onChange={set("village")} disabled={pending} required /></Field>
            <Field id="p-role" label="Playing role"><Select id="p-role" value={v.playingRole} onChange={set("playingRole")} disabled={pending}>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{PLAYING_ROLE_LABELS[r]}</option>)}</Select></Field>
            <Field id="p-jersey" label="Preferred jersey number" hint="Optional, 0 to 99"><Input id="p-jersey" type="number" min={0} max={99} value={v.jerseyNumber} onChange={set("jerseyNumber")} disabled={pending} /></Field>
            <Field id="p-bat" label="Batting style"><Select id="p-bat" value={v.battingStyle} onChange={set("battingStyle")} disabled={pending}>{BATTING_STYLES.map((r) => <option key={r} value={r}>{BATTING_STYLE_LABELS[r]}</option>)}</Select></Field>
            <Field id="p-bowl" label="Bowling style"><Select id="p-bowl" value={v.bowlingStyle} onChange={set("bowlingStyle")} disabled={pending}>{BOWLING_STYLES.map((r) => <option key={r} value={r}>{BOWLING_STYLE_LABELS[r]}</option>)}</Select></Field>
          </div>
          <Field id="p-photo" label="Photograph link (public, optional)" hint="A direct https link to a picture hosted elsewhere."><ImageUrlInput id="p-photo" label="the player" value={v.profileImageUrl} onChange={(x) => setV((y) => ({ ...y, profileImageUrl: x }))} disabled={pending} /></Field>
          <Field id="p-bio" label="Biography (public)"><Textarea id="p-bio" value={v.biography} onChange={set("biography")} disabled={pending} /></Field>
          <Field id="p-exp" label="Previous experience (public)"><Textarea id="p-exp" value={v.previousExperience} onChange={set("previousExperience")} disabled={pending} /></Field>
          {editing ? (
            <Field id="p-status" label="Status" hint="Inactive players are hidden from the public site. Retired players keep a public history page.">
              <Select id="p-status" value={v.status} onChange={set("status")} disabled={pending}>{PLAYER_STATUSES.map((s) => <option key={s} value={s}>{PLAYER_STATUS_LABELS[s]}</option>)}</Select>
            </Field>
          ) : null}
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create player"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EnrollButton({ seasonId, playerId }: { seasonId: string; playerId: string }) {
  const { pending, error, run } = useMutation();
  return (
    <span>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => apiRequest("POST", `/api/admin/seasons/${seasonId}/players`, { playerId, registrationStatus: "approved" }))}>
        {pending ? "Adding…" : "Add to season"}
      </Button>
      {error ? <span role="alert" className="ml-2 text-xs text-live">{error}</span> : null}
    </span>
  );
}

export function SeasonPlayerEditor({ seasonId, sp, categories = [] }: { seasonId: string; sp: SeasonPlayer; categories?: PlayerCategory[] }) {
  const [open, setOpen] = useState(false);
  const [reg, setReg] = useState(sp.registrationStatus);
  const [part, setPart] = useState(sp.participationStatus);
  const [jersey, setJersey] = useState(sp.jerseyNumber === null ? "" : String(sp.jerseyNumber));
  const [categoryId, setCategoryId] = useState(sp.categoryId ?? "");
  const { pending, error, setError, run } = useMutation();
  // Active categories can be assigned; the one the player already has stays selectable even if it was deactivated since.
  const choices = categories.filter((c) => c.status === "active" || c.id === sp.categoryId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const changed = {
      ...(reg !== sp.registrationStatus ? { registrationStatus: reg } : {}),
      ...(part !== sp.participationStatus ? { participationStatus: part } : {}),
      ...(numOrNull(jersey) !== sp.jerseyNumber ? { jerseyNumber: numOrNull(jersey) } : {}),
      ...((categoryId || null) !== (sp.categoryId ?? null) ? { categoryId: categoryId || null } : {}),
    };
    const parsed = updateSeasonPlayerSchema.safeParse(changed);
    if (!parsed.success) return setError(Object.keys(changed).length ? firstIssue(parsed) : "Nothing changed.");
    await run(() => apiRequest("PATCH", `/api/admin/seasons/${seasonId}/players/${sp.playerId}`, parsed.data), () => setOpen(false));
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setError(null); }}>
      <DialogTrigger asChild><Button size="sm" variant="ghost">Edit</Button></DialogTrigger>
      <DialogContent title="Season participation" description="Only affects this season. The player's permanent profile is not changed.">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field id="sp-reg" label="Registration"><Select id="sp-reg" value={reg} onChange={(e) => setReg(e.target.value as typeof reg)} disabled={pending}>{REGISTRATION_STATUSES.map((s) => <option key={s} value={s}>{REGISTRATION_STATUS_LABELS[s]}</option>)}</Select></Field>
          <Field id="sp-part" label="Participation"><Select id="sp-part" value={part} onChange={(e) => setPart(e.target.value as typeof part)} disabled={pending}>{PARTICIPATION_STATUSES.map((s) => <option key={s} value={s}>{PARTICIPATION_STATUS_LABELS[s]}</option>)}</Select></Field>
          <Field id="sp-jersey" label="Jersey number this season"><Input id="sp-jersey" type="number" min={0} max={99} value={jersey} onChange={(e) => setJersey(e.target.value)} disabled={pending} /></Field>
          <Field id="sp-cat" label="Price category" hint="Sets the player's base price when they are added to an auction. Manage categories under Player Categories."><Select id="sp-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} disabled={pending}><option value="">No category</option>{choices.map((c) => <option key={c.id} value={c.id}>{c.name} · ৳{c.basePrice.toLocaleString("en-IN")}{c.status === "inactive" ? " (inactive)" : ""}</option>)}</Select></Field>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
