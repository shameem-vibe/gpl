"use client";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Field, useMutation } from "@/components/admin/league/form-kit";
import { apiRequest } from "@/lib/client/api";
import type { ApplicationAction, PlayerMatch } from "@/types/registration";

const LABEL: Record<ApplicationAction, string> = {
  review: "Mark under review", approve: "Approve", reject: "Reject", waitlist: "Waitlist", request_info: "Request information", reopen: "Re-open for review",
};

export function ApplicationActions({ id, actions, matches, canAct, seasonLocked, approvalBlocked = false }: {
  id: string; actions: ApplicationAction[]; matches: PlayerMatch[]; canAct: boolean; seasonLocked: boolean;
  /** the duplicate-player check could not run, so approving would be unsafe */
  approvalBlocked?: boolean;
}) {
  const [open, setOpen] = useState<ApplicationAction | null>(null);
  const [text, setText] = useState("");
  const strong = matches.filter((m) => m.strength === "strong");
  const [link, setLink] = useState<string>(strong[0]?.playerId ?? "");
  const { pending, error, setError, run, router } = useMutation();
  if (!canAct || !actions.length) return null;
  const url = `/api/admin/registrations/${id}/status`;
  const close = () => { setOpen(null); setText(""); setError(null); };

  const send = async (body: Record<string, unknown>) => { if (await run(() => apiRequest("POST", url, body), () => router.refresh())) close(); };
  const needsText = open === "reject" || open === "request_info";
  const textOk = !needsText || text.trim().length >= (open === "reject" ? 3 : 5);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button key={a} variant={a === "approve" ? "primary" : a === "reject" ? "outline" : "secondary"} disabled={a === "approve" && (seasonLocked || approvalBlocked)} onClick={() => { setError(null); setText(""); setOpen(a); }}>{LABEL[a]}</Button>
        ))}
      </div>
      {seasonLocked && actions.includes("approve") ? <p className="text-sm text-chalk-mute">This season is completed or archived, so applications can no longer be approved.</p> : null}

      {open === "approve" ? (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent title="Approve application" description="This adds the player to the season's player pool. No team is assigned." className="max-h-[90vh] overflow-y-auto">
            <div className="space-y-4">
              {strong.length ? (
                <div className="space-y-2">
                  <Alert variant="info">A matching player already exists. To avoid a duplicate, link this application to them.</Alert>
                  {strong.map((m) => (
                    <label key={m.playerId} className="flex cursor-pointer items-start gap-3 rounded-md border border-chalk/15 p-3 has-[:checked]:border-gold/60">
                      <input type="radio" name="link" className="mt-1 accent-[#D4A93C]" checked={link === m.playerId} onChange={() => setLink(m.playerId)} />
                      <span><span className="block font-medium">Link to {m.fullName}</span><span className="text-sm text-chalk-mute">{m.village} · {m.reasons.join(", ")}</span></span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-chalk-dim">A new player profile will be created from this application. The application&apos;s photograph becomes the public profile photo.</p>
                  {matches.length ? (
                    <Alert variant="info">Possible matches, not strong enough to link automatically: {matches.map((m) => `${m.fullName} (${m.reasons.join(", ")})`).join("; ")}. If one is the same person, correct their details first, then approve again.</Alert>
                  ) : null}
                </div>
              )}
              <Field id="ap-msg" label="Message to the applicant (optional)" hint="Shown on their tracking page."><Textarea id="ap-msg" value={text} onChange={(e) => setText(e.target.value)} disabled={pending} /></Field>
              {error ? <Alert variant="error">{error}</Alert> : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={close} disabled={pending}>Cancel</Button>
                <Button disabled={pending || (strong.length > 0 && !link)} onClick={() => send({ action: "approve", ...(strong.length ? { linkPlayerId: link } : {}), ...(text.trim() ? { message: text.trim() } : {}) })}>
                  {pending ? "Approving…" : strong.length ? "Approve and link" : "Approve and create player"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      {needsText ? (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent title={open === "reject" ? "Reject application" : "Request more information"} description="The applicant will see what you write here on their tracking page.">
            <div className="space-y-4">
              <Field id="act-text" label={open === "reject" ? "Reason for rejecting (required)" : "What do you need from the applicant? (required)"}>
                <Textarea id="act-text" value={text} onChange={(e) => setText(e.target.value)} disabled={pending} />
              </Field>
              {error ? <Alert variant="error">{error}</Alert> : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={close} disabled={pending}>Cancel</Button>
                <Button variant={open === "reject" ? "danger" : "primary"} disabled={pending || !textOk} onClick={() => send(open === "reject" ? { action: "reject", reason: text.trim() } : { action: "request_info", message: text.trim() })}>
                  {pending ? "Saving…" : open === "reject" ? "Reject application" : "Send request"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      {open === "review" || open === "waitlist" || open === "reopen" ? (
        <ConfirmDialog open onOpenChange={(o) => !o && close()} title={`${LABEL[open]}?`} description={open === "waitlist" ? "The applicant will see they are on the waiting list." : open === "reopen" ? "The rejection is lifted and the application returns to review." : "The applicant will see their application is under review."} confirmLabel={LABEL[open]} pending={pending}
          onConfirm={() => send({ action: open })} />
      ) : null}
      {error && !open ? <Alert variant="error">{error}</Alert> : null}
    </div>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [text, setText] = useState("");
  const { pending, error, run } = useMutation();
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await run(() => apiRequest("POST", `/api/admin/registrations/${id}/notes`, { text: text.trim() }))) setText(""); }}>
      <Field id="note" label="Add an internal note" hint="Only administrators can see notes. Applicants never do."><Textarea id="note" value={text} onChange={(e) => setText(e.target.value)} disabled={pending} /></Field>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <Button type="submit" variant="outline" disabled={pending || text.trim().length < 2}>{pending ? "Saving…" : "Add note"}</Button>
    </form>
  );
}

export function RegistrationToggle({ seasonId, enabled }: { seasonId: string; enabled: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const { pending, error, run } = useMutation();
  return (
    <div className="space-y-3">
      <Button variant={enabled ? "outline" : "primary"} onClick={() => setConfirm(true)} disabled={pending}>{enabled ? "Close registration" : "Open registration"}</Button>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={enabled ? "Close player registration?" : "Open player registration?"}
        description={enabled ? "The public form stops accepting applications for this season straight away." : "The public form accepts applications for this season whenever today is inside the registration dates."}
        confirmLabel={enabled ? "Close registration" : "Open registration"} danger={enabled} pending={pending}
        onConfirm={async () => { await run(() => apiRequest("PATCH", `/api/admin/seasons/${seasonId}/registration`, { enabled: !enabled })); setConfirm(false); }} />
    </div>
  );
}
