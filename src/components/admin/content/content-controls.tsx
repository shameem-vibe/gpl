"use client";
import { Eye, EyeOff, Pencil, Plus, Radio } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { ImageUrlInput } from "@/components/shared/image-url-field";
import { CONTENT_CONFIG } from "@/domain/content-rules";
import { apiRequest } from "@/lib/client/api";
import { contentSchemas } from "@/lib/validation/content";
import { NEWS_CATEGORIES, SPONSOR_TIERS, type ContentKind, type NewsArticle, type SponsorEntry, type StreamLink, type VideoEntry } from "@/types/content";

type Item = NewsArticle | VideoEntry | SponsorEntry | StreamLink;
export interface MatchOption { id: string; label: string }

const CATEGORY_LABELS: Record<string, string> = { announcement: "Announcement", fixtures: "Fixtures", results: "Results", auction: "Auction", general: "General" };
type V = Record<"title" | "excerpt" | "body" | "category" | "coverImageUrl" | "description" | "youtubeId" | "matchId" | "status" | "name" | "tier" | "logoUrl" | "websiteUrl" | "displayOrder" | "isLive", string>;
const TIER_LABELS: Record<string, string> = { title: "Title sponsor", gold: "Gold partner", partner: "Partner" };

/** Form values are strings; this turns them into the exact body the server schema expects. */
function build(kind: ContentKind, v: V): Record<string, unknown> {
  switch (kind) {
    case "news": return { title: v.title, excerpt: v.excerpt, body: v.body, category: v.category, coverImageUrl: v.coverImageUrl, status: v.status };
    case "videos": return { title: v.title, description: v.description, youtubeId: v.youtubeId, matchId: v.matchId || null, status: v.status };
    case "sponsors": return { name: v.name, tier: v.tier, logoUrl: v.logoUrl, websiteUrl: v.websiteUrl, displayOrder: Number(v.displayOrder), status: v.status };
    case "streams": return { title: v.title, youtubeId: v.youtubeId, matchId: v.matchId || null, isLive: v.isLive === "yes" };
  }
}
function initialOf(_kind: ContentKind, i?: Item): V {
  const a = (i ?? {}) as Partial<NewsArticle & VideoEntry & SponsorEntry & StreamLink>;
  return {
    title: a.title ?? "", excerpt: a.excerpt ?? "", body: a.body ?? "", category: a.category ?? "announcement", coverImageUrl: a.coverImageUrl ?? "",
    description: a.description ?? "", youtubeId: a.youtubeId ?? "", matchId: a.matchId ?? "", status: a.status ?? "draft",
    name: a.name ?? "", tier: a.tier ?? "partner", logoUrl: a.logoUrl ?? "", websiteUrl: a.websiteUrl ?? "", displayOrder: String(a.displayOrder ?? 100),
    isLive: a.isLive ? "yes" : "no",
  };
}

export function ContentFormDialog({ kind, item, matches = [] }: { kind: ContentKind; item?: Item; matches?: MatchOption[] }) {
  const cfg = CONTENT_CONFIG[kind];
  const editing = Boolean(item);
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run } = useMutation();
  const initial = initialOf(kind, item);
  const [v, setV] = useState(initial);
  const set = (k: keyof V) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const hasStatus = kind !== "streams";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = build(kind, v);
    let payload: Record<string, unknown> = body;
    if (editing) {
      const before = build(kind, initial);
      payload = Object.fromEntries(Object.entries(body).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(before[k])));
      if (!Object.keys(payload).length) return setError("Nothing changed.");
    }
    const parsed = (editing ? contentSchemas[kind].update : contentSchemas[kind].create).safeParse(payload);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(
      () => (editing ? apiRequest("PATCH", `/api/admin/content/${kind}/${item!.id}`, parsed.data) : apiRequest("POST", `/api/admin/content/${kind}`, parsed.data)),
      () => setOpen(false),
    );
  }

  const matchField = (
    <Field id="c-match" label="Related match (optional)" hint={kind === "streams" ? "The stream appears on this match's page while it is switched on." : undefined}>
      {matches.length ? (
        <Select id="c-match" value={v.matchId} onChange={set("matchId")} disabled={pending}><option value="">None</option>{matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>
      ) : <Input id="c-match" value={v.matchId} onChange={set("matchId")} disabled={pending} placeholder="match id (optional)" />}
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(initial); setError(null); } }}>
      <DialogTrigger asChild>
        {editing ? <Button variant="outline" size="sm"><Pencil className="h-4 w-4" aria-hidden />Edit</Button> : <Button><Plus className="h-4 w-4" aria-hidden />New {cfg.noun}</Button>}
      </DialogTrigger>
      <DialogContent title={editing ? `Edit ${cfg.noun}` : `New ${cfg.noun}`} className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
          {kind === "sponsors" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="c-name" label="Sponsor name"><Input id="c-name" value={v.name} onChange={set("name")} disabled={pending} required /></Field>
              <Field id="c-tier" label="Tier"><Select id="c-tier" value={v.tier} onChange={set("tier")} disabled={pending}>{SPONSOR_TIERS.map((t) => <option key={t} value={t}>{TIER_LABELS[t]}</option>)}</Select></Field>
            </div>
          ) : <Field id="c-title" label="Title"><Input id="c-title" value={v.title} onChange={set("title")} disabled={pending} required /></Field>}

          {kind === "news" ? (<>
            <Field id="c-cat" label="Category"><Select id="c-cat" value={v.category} onChange={set("category")} disabled={pending}>{NEWS_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select></Field>
            <Field id="c-excerpt" label="Summary" hint="One or two sentences shown in lists."><Textarea id="c-excerpt" value={v.excerpt} onChange={set("excerpt")} disabled={pending} className="min-h-16" /></Field>
            <Field id="c-body" label="Article text" hint="Plain text. Leave a blank line between paragraphs. HTML is not interpreted."><Textarea id="c-body" value={v.body} onChange={set("body")} disabled={pending} className="min-h-48" /></Field>
            <Field id="c-cover" label="Cover image link (optional)"><ImageUrlInput id="c-cover" label="cover image" value={v.coverImageUrl} onChange={(x) => setV((y) => ({ ...y, coverImageUrl: x }))} disabled={pending} /></Field>
          </>) : null}
          {kind === "videos" || kind === "streams" ? (<>
            <Field id="c-yt" label="YouTube link or video id" hint="Paste the address of the video or live stream. Only the video id is stored."><Input id="c-yt" value={v.youtubeId} onChange={set("youtubeId")} disabled={pending} /></Field>
            {kind === "videos" ? <Field id="c-desc" label="Description (optional)"><Textarea id="c-desc" value={v.description} onChange={set("description")} disabled={pending} /></Field> : null}
            {matchField}
          </>) : null}
          {kind === "sponsors" ? (<>
            <Field id="c-logo" label="Logo link (optional)"><ImageUrlInput id="c-logo" label="sponsor logo" value={v.logoUrl} onChange={(x) => setV((y) => ({ ...y, logoUrl: x }))} disabled={pending} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="c-web" label="Website (optional)" hint="Must start with https://"><Input id="c-web" value={v.websiteUrl} onChange={set("websiteUrl")} disabled={pending} inputMode="url" /></Field>
              <Field id="c-order" label="Display order" hint="Lower numbers first within a tier."><Input id="c-order" type="number" min={0} max={999} value={v.displayOrder} onChange={set("displayOrder")} disabled={pending} /></Field>
            </div>
          </>) : null}
          {hasStatus ? <Field id="c-status" label="Visibility"><Select id="c-status" value={v.status} onChange={set("status")} disabled={pending}><option value="draft">Draft (staff only)</option><option value="published">Published (public)</option></Select></Field>
            : <Field id="c-live" label="Show on the site"><Select id="c-live" value={v.isLive} onChange={set("isLive")} disabled={pending}><option value="no">Hidden</option><option value="yes">Live (visible on the match page)</option></Select></Field>}
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One-click publish/unpublish (or live on/off for streams). The server decides and audits. */
export function ContentToggle({ kind, item }: { kind: ContentKind; item: Item }) {
  const { pending, error, run } = useMutation();
  const isStream = kind === "streams";
  const on = isStream ? (item as StreamLink).isLive : (item as NewsArticle).status === "published";
  const body = isStream ? { isLive: !on } : { status: on ? "draft" : "published" };
  const Icon = isStream ? Radio : on ? EyeOff : Eye;
  const label = isStream ? (on ? "Switch off" : "Go live") : on ? "Unpublish" : "Publish";
  return (
    <span className="inline-flex flex-col items-end">
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(() => apiRequest("PATCH", `/api/admin/content/${kind}/${item.id}`, body))}><Icon className="h-4 w-4" aria-hidden />{pending ? "…" : label}</Button>
      {error ? <span role="alert" className="text-xs text-live">{error}</span> : null}
    </span>
  );
}
