"use client";
import { Download, ExternalLink, Newspaper } from "lucide-react";
import { useState } from "react";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { buildNewsDraft, type MatchSummary } from "@/domain/match-report";
import { CARD_IMAGE_MAX_BYTES } from "@/domain/match-card-image";
import { apiRequest } from "@/lib/client/api";
import { canvasToBlob, cardFilename, downloadBlob, renderMatchCard } from "@/lib/client/match-card";
import { matchNewsSchema } from "@/lib/validation/match-news";

const blobToBase64 = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
  r.onerror = () => reject(new Error("Could not read the image."));
  r.readAsDataURL(b);
});

/** JPEG, shrinking the quality until it fits the upload limit (a 1080x1350 card is normally 150 to 300 KB). */
async function jpegWithinLimit(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const q of [0.9, 0.82, 0.74, 0.65, 0.55]) {
    const b = await canvasToBlob(canvas, "image/jpeg", q);
    if (b.size <= CARD_IMAGE_MAX_BYTES) return b;
  }
  throw new Error("The image is too large to upload.");
}

export function MatchReportCard({ summary, matchId, followLines, canPost, existing }: {
  summary: MatchSummary; matchId: string; followLines: string[]; canPost: boolean; existing: "draft" | "published" | null;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => buildNewsDraft(summary));
  const [status, setStatus] = useState<"draft" | "published">(existing ?? "published");
  const [done, setDone] = useState<{ id: string; published: boolean } | null>(null);
  const { pending, error, setError, run } = useMutation();

  async function download() {
    setBusy(true); setMsg(null);
    try {
      const canvas = await renderMatchCard(summary, followLines);
      downloadBlob(await canvasToBlob(canvas, "image/png"), cardFilename(summary, "png"));
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function openNews() {
    setBusy(true); setMsg(null); setError(null); setDone(null);
    try {
      const canvas = await renderMatchCard(summary, followLines);
      setPreview(canvas.toDataURL("image/jpeg", 0.7));
      setDraft(buildNewsDraft(summary));
      setOpen(true);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    let image: string;
    try { image = await blobToBase64(await jpegWithinLimit(await renderMatchCard(summary, followLines))); }
    catch (err) { return setError((err as Error).message); }
    const parsed = matchNewsSchema.safeParse({ title: draft.headline, excerpt: draft.excerpt, body: draft.body, status, image });
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest<{ id: string }>("POST", `/api/admin/matches/${matchId}/news`, parsed.data), (r) => setDone({ id: r.id, published: status === "published" }));
  }

  return (
    <Card className="mt-6">
      <CardHeader><CardTitle>Match report</CardTitle></CardHeader>
      <CardContent>
        <p className="text-sm text-chalk-mute">Make a shareable summary image of this match, or post it to the news section with a ready-written Bengali report.</p>
        {!summary.mom ? <Alert className="mt-3" variant="info">Man of the Match is not chosen yet. Choose it in the Awards card above first, then the image will show it.</Alert> : null}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={download} disabled={busy}><Download className="h-4 w-4" aria-hidden />{busy ? "Preparing…" : "Download match info image"}</Button>
          {canPost ? <Button type="button" onClick={openNews} disabled={busy}><Newspaper className="h-4 w-4" aria-hidden />{existing ? "Update match news" : "Post match news"}</Button> : null}
        </div>
        {existing ? <p className="mt-2 text-sm text-chalk-mute">News for this match already exists ({existing === "published" ? "published" : "draft"}). Posting again updates it.</p> : null}
        {msg ? <Alert className="mt-3" variant="error">{msg}</Alert> : null}
      </CardContent>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setDone(null); }}>
        <DialogContent title="Post match news" description="The report is written from the match. Check it, change anything you like, then post." className="max-h-[92vh] max-w-3xl overflow-y-auto">
          {done ? (
            <div className="space-y-4">
              <Alert variant="success">{done.published ? "The news is published on the website." : "Saved as a draft. Publish it from the News page when you are ready."}</Alert>
              <div className="flex flex-wrap justify-end gap-2">
                {done.published ? <Button asChild variant="outline"><a href={`/news/${done.id}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden />View on website</a></Button> : null}
                <Button type="button" onClick={() => setOpen(false)}>Close</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={post} className="grid gap-5 md:grid-cols-[14rem_1fr]" noValidate aria-busy={pending}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {preview ? <img src={preview} alt="Preview of the match image that will be attached" className="w-full max-w-[14rem] rounded-md border border-chalk/15" /> : null}
              <div className="space-y-4">
                <Field id="n-title" label="Headline"><Input id="n-title" lang="bn" value={draft.headline} maxLength={140} disabled={pending} onChange={(e) => setDraft((d) => ({ ...d, headline: e.target.value }))} /></Field>
                <Field id="n-excerpt" label="Short summary"><Textarea id="n-excerpt" lang="bn" className="min-h-16" value={draft.excerpt} maxLength={300} disabled={pending} onChange={(e) => setDraft((d) => ({ ...d, excerpt: e.target.value }))} /></Field>
                <Field id="n-body" label="Report" hint="A blank line starts a new paragraph."><Textarea id="n-body" lang="bn" className="min-h-48" value={draft.body} disabled={pending} onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))} /></Field>
                <Field id="n-status" label="After posting"><Select id="n-status" value={status} disabled={pending} onChange={(e) => setStatus(e.target.value as "draft" | "published")}><option value="published">Publish now</option><option value="draft">Save as draft</option></Select></Field>
                {error ? <Alert variant="error">{error}</Alert> : null}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
                  <Button type="submit" disabled={pending}>{pending ? "Posting…" : existing ? "Update news" : "Post news"}</Button>
                </div>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

