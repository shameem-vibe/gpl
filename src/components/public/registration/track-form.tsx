"use client";
import { trackEvent } from "@/lib/analytics/track";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/public/registration/form-kit";
import { APPLICATION_STATUS_VARIANT } from "@/lib/constants/registration";
import { STATUS_APPLICANT_HINT } from "@/domain/registration-rules";
import { getAppCheckToken } from "@/lib/firebase/client";
import { formatDate } from "@/lib/utils/format";
import type { PublicApplicationStatus } from "@/types/registration";

async function post<T>(url: string, body: unknown): Promise<T> {
  const token = await getAppCheckToken();
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "X-Firebase-AppCheck": token } : {}) }, body: JSON.stringify(body) });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error ?? "Something went wrong. Please try again.");
  return out;
}

export function TrackForm({ initialReference }: { initialReference: string }) {
  const [reference, setReference] = useState(initialReference);
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<PublicApplicationStatus | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [replyDone, setReplyDone] = useState(false);

  async function lookup(e?: React.FormEvent) {
    e?.preventDefault();
    setPending(true); setError(null); setReplyDone(false);
    try { setResult(await post<PublicApplicationStatus>("/api/registration/track", { reference, phoneNumber: phone })); trackEvent("track_application", { result: "found" }); }
    catch (err) { setResult(null); trackEvent("track_application", { result: "not_found_or_error" }); setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setPending(false); }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    setPending(true); setError(null);
    try {
      await post("/api/registration/respond", { reference, phoneNumber: phone, message: reply });
      setReply(""); setReplyDone(true);
      setResult(await post<PublicApplicationStatus>("/api/registration/track", { reference, phoneNumber: phone }));
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setPending(false); }
  }

  return (
    <div className="space-y-8">
      <form onSubmit={lookup} className="space-y-5 rounded-lg border border-chalk/10 bg-pitch-800/40 p-5 md:p-7" noValidate aria-busy={pending}>
        <FormField id="reference" label="Application reference" required hint="Example: GPL-2026-ABCD2345">
          <Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} disabled={pending} />
        </FormField>
        <FormField id="phone" label="Mobile number you applied with" required hint="We ask for this so only you can see your application.">
          <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" disabled={pending} />
        </FormField>
        {error ? <Alert variant="error">{error}</Alert> : null}
        <Button type="submit" disabled={pending || !reference.trim() || !phone.trim()}>{pending ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Checking…</> : "Check status"}</Button>
      </form>

      {result ? (
        <section aria-live="polite" className="space-y-5 rounded-lg border border-gold/30 bg-pitch-800 p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm text-chalk-mute">Reference</p><p className="font-display text-3xl text-gold">{result.applicationReference}</p></div>
            <Badge variant={APPLICATION_STATUS_VARIANT[result.status]} className="px-3 py-1 text-sm">{result.statusLabel}</Badge>
          </div>
          <p className="text-chalk-dim">{STATUS_APPLICANT_HINT[result.status]}</p>
          {result.message ? <div className="rounded-md border border-chalk/15 p-4"><p className="text-sm text-chalk-mute">Message from the organisers</p><p className="mt-1 whitespace-pre-line">{result.message}</p></div> : null}
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-chalk-mute">Season</dt><dd>{result.seasonName || "—"}</dd></div>
            <div><dt className="text-chalk-mute">Submitted</dt><dd>{result.submittedAt ? formatDate(result.submittedAt) : "—"}</dd></div>
            <div><dt className="text-chalk-mute">Last update</dt><dd>{result.updatedAt ? formatDate(result.updatedAt) : "—"}</dd></div>
          </dl>
          {result.canRespond ? (
            <form onSubmit={sendReply} className="space-y-3 border-t border-chalk/10 pt-5">
              <FormField id="reply" label="Your reply" required hint="Answer what the organisers asked. Your original application stays as it is.">
                <Textarea id="reply" value={reply} onChange={(e) => setReply(e.target.value)} disabled={pending} />
              </FormField>
              <Button type="submit" disabled={pending || reply.trim().length < 5}>{pending ? "Sending…" : "Send reply"}</Button>
            </form>
          ) : null}
          {replyDone ? <Alert variant="success">Your reply was sent. The organisers will review it.</Alert> : null}
        </section>
      ) : null}
    </div>
  );
}
