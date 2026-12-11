"use client";
import { useState } from "react";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/client/api";
import { updateSettingsSchema } from "@/lib/validation/settings";
import type { SiteSettings } from "@/types/settings";

function Block({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-chalk/10 bg-pitch-800/40 p-5 md:p-6">
      <legend className="px-2 font-display text-2xl text-gold">{title}</legend>
      <p className="-mt-1 mb-4 text-sm text-chalk-mute">{description}</p>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** Edits the site settings. Only changed fields are sent; the server validates everything again. */
export function SettingsForm({ initial }: { initial: SiteSettings }) {
  const [v, setV] = useState(initial);
  const [saved, setSaved] = useState(false);
  const { pending, error, setError, run } = useMutation();
  const text = (k: keyof SiteSettings) => ({ id: `s-${k}`, value: String(v[k]), disabled: pending, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setSaved(false); setV((x) => ({ ...x, [k]: e.target.value })); } });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setSaved(false);
    const changed = Object.fromEntries((Object.keys(initial) as (keyof SiteSettings)[]).filter((k) => v[k] !== initial[k]).map((k) => [k, v[k]]));
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    const parsed = updateSettingsSchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", "/api/admin/settings", parsed.data), () => setSaved(true));
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate aria-busy={pending}>
      <Block title="League" description="The name and tagline shown in the website footer.">
        <Field id="s-leagueName" label="League name"><Input {...text("leagueName")} maxLength={80} required /></Field>
        <Field id="s-tagline" label="Tagline"><Input {...text("tagline")} maxLength={120} /></Field>
      </Block>
      <Block title="Contact" description="Shown in the website footer. Leave a field empty to hide it.">
        <Field id="s-contactLocation" label="Location"><Input {...text("contactLocation")} maxLength={160} /></Field>
        <Field id="s-contactPhone" label="Phone"><Input {...text("contactPhone")} type="tel" inputMode="tel" maxLength={40} /></Field>
        <Field id="s-contactEmail" label="Email" className="sm:col-span-2"><Input {...text("contactEmail")} type="email" inputMode="email" maxLength={120} /></Field>
      </Block>
      <Block title="Social media" description="Full links starting with https://. They appear in the footer and as the follow line at the bottom of the post-match image.">
        <Field id="s-facebookUrl" label="Facebook page"><Input {...text("facebookUrl")} type="url" placeholder="https://facebook.com/…" maxLength={300} /></Field>
        <Field id="s-youtubeUrl" label="YouTube channel"><Input {...text("youtubeUrl")} type="url" placeholder="https://youtube.com/@…" maxLength={300} /></Field>
        <Field id="s-instagramUrl" label="Instagram"><Input {...text("instagramUrl")} type="url" placeholder="https://instagram.com/…" maxLength={300} /></Field>
        <Field id="s-whatsappUrl" label="WhatsApp group or channel"><Input {...text("whatsappUrl")} type="url" placeholder="https://chat.whatsapp.com/…" maxLength={300} /></Field>
        <Field id="s-followMessage" label="Follow message on the match image" hint="The big line at the bottom of the image (Bengali is fine). The links above are printed under it." className="sm:col-span-2"><Input {...text("followMessage")} maxLength={80} lang="bn" className="font-bn" /></Field>
      </Block>
      <Block title="Announcement banner" description="A one-line notice at the top of every public page, for example when registration closes or the auction starts.">
        <label className="flex cursor-pointer items-center gap-3 sm:col-span-2"><input type="checkbox" className="h-5 w-5 accent-[#D4A93C]" checked={v.announcementEnabled} disabled={pending} onChange={(e) => { setSaved(false); setV((x) => ({ ...x, announcementEnabled: e.target.checked })); }} /><span>Show the banner</span></label>
        <Field id="s-announcementText" label="Announcement text" className="sm:col-span-2"><Input {...text("announcementText")} maxLength={200} /></Field>
        <Field id="s-announcementLink" label="Link (optional)" hint="Where the banner leads, for example the registration page." className="sm:col-span-2"><Input {...text("announcementLink")} type="url" placeholder="https://…" maxLength={300} /></Field>
      </Block>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {saved ? <Alert variant="success">Settings saved. The public site updates within a minute.</Alert> : null}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button></div>
    </form>
  );
}
