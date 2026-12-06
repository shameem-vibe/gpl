"use client";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { apiRequest } from "@/lib/client/api";
import { addTeamSchema, purseAdjustSchema, updateTeamSchema } from "@/lib/validation/auction";

export function AddTeamButton({ auctionId, options, defaultPurse }: { auctionId: string; options: { id: string; name: string }[]; defaultPurse: number }) {
  const [open, setOpen] = useState(false);
  const [teamId, setTeamId] = useState(options[0]?.id ?? "");
  const [purse, setPurse] = useState("");
  const { pending, error, setError, run } = useMutation();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = addTeamSchema.safeParse({ teamId, ...(purse.trim() ? { initialPurse: Number(purse) } : {}) });
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("POST", `/api/admin/auctions/${auctionId}/teams`, parsed.data), () => { setOpen(false); setPurse(""); });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setError(null); setTeamId(options[0]?.id ?? ""); } }}>
      <DialogTrigger asChild><Button disabled={!options.length}><Plus className="h-4 w-4" aria-hidden />Add team</Button></DialogTrigger>
      <DialogContent title="Add a team" description="Only teams registered in this season are listed.">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field id="t-team" label="Team"><Select id="t-team" value={teamId} onChange={(e) => setTeamId(e.target.value)} disabled={pending}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
          <Field id="t-purse" label="Purse (৳)" hint={`Leave empty to use the auction default of ৳${defaultPurse.toLocaleString("en-IN")}.`}><Input id="t-purse" inputMode="numeric" value={purse} onChange={(e) => setPurse(e.target.value)} disabled={pending} /></Field>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add team"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Before the start: edit the starting purse or remove the team. After the start: audited adjustments only. */
export function TeamRowActions({ auctionId, teamId, name, initialPurse, setupOpen, canAdjust }: { auctionId: string; teamId: string; name: string; initialPurse: number; setupOpen: boolean; canAdjust: boolean }) {
  const [dlg, setDlg] = useState<"purse" | "adjust" | "remove" | null>(null);
  const [purse, setPurse] = useState(String(initialPurse));
  const [delta, setDelta] = useState("");
  const [sign, setSign] = useState<"1" | "-1">("1");
  const [reason, setReason] = useState("");
  const { pending, error, setError, run } = useMutation();
  const base = `/api/admin/auctions/${auctionId}/teams/${teamId}`;
  const close = () => setDlg(null);
  async function savePurse(e: React.FormEvent) {
    e.preventDefault();
    const p = updateTeamSchema.safeParse({ initialPurse: Number(purse) });
    if (!p.success) return setError(firstIssue(p));
    await run(() => apiRequest("PATCH", base, p.data), close);
  }
  async function adjust(e: React.FormEvent) {
    e.preventDefault();
    const p = purseAdjustSchema.safeParse({ delta: Number(delta) * Number(sign), reason });
    if (!p.success) return setError(firstIssue(p));
    await run(() => apiRequest("POST", `${base}/purse`, p.data), () => { close(); setDelta(""); setReason(""); });
  }
  const open = (d: "purse" | "adjust" | "remove") => () => { setError(null); setDlg(d); };
  return (
    <div className="flex justify-end gap-1.5">
      {setupOpen ? <Button size="sm" variant="outline" onClick={open("purse")}>Set purse</Button> : null}
      {canAdjust ? <Button size="sm" variant="outline" onClick={open("adjust")}>Adjust purse</Button> : null}
      {setupOpen ? <Button size="sm" variant="ghost" aria-label={`Remove ${name}`} onClick={open("remove")}><Trash2 className="h-4 w-4" aria-hidden /></Button> : null}
      <Dialog open={dlg === "purse"} onOpenChange={(o) => !o && close()}>
        <DialogContent title={`${name}: starting purse`} description="Can be changed until the auction starts.">
          <form onSubmit={savePurse} className="space-y-4" noValidate>
            <Field id="p-purse" label="Purse (৳)"><Input id="p-purse" inputMode="numeric" value={purse} onChange={(e) => setPurse(e.target.value)} disabled={pending} /></Field>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={close} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending}>Save</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={dlg === "adjust"} onOpenChange={(o) => !o && close()}>
        <DialogContent title={`${name}: adjust purse`} description="Every adjustment is recorded with your name, the amount and the reason.">
          <form onSubmit={adjust} className="space-y-4" noValidate>
            <div className="grid grid-cols-[8rem_1fr] gap-3">
              <Field id="a-sign" label="Change"><Select id="a-sign" value={sign} onChange={(e) => setSign(e.target.value as "1" | "-1")} disabled={pending}><option value="1">Add</option><option value="-1">Deduct</option></Select></Field>
              <Field id="a-delta" label="Amount (৳)"><Input id="a-delta" inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} disabled={pending} /></Field>
            </div>
            <Field id="a-reason" label="Reason (required)"><Input id="a-reason" value={reason} onChange={(e) => setReason(e.target.value)} disabled={pending} /></Field>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={close} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending}>{sign === "1" ? <Plus className="h-4 w-4" aria-hidden /> : <Minus className="h-4 w-4" aria-hidden />}Apply</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={dlg === "remove"} onOpenChange={(o) => !o && close()} title={`Remove ${name}?`} description="The team leaves this auction. Its purse record is deleted." confirmLabel="Remove team" danger pending={pending} onConfirm={() => run(() => apiRequest("DELETE", base, {}), close)} />
    </div>
  );
}
