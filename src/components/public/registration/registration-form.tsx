"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ImageUrlPreview } from "@/components/shared/image-url-field";
import { describedBy, FormField, Section } from "@/components/public/registration/form-kit";
import { CONSENT_TEXT } from "@/lib/constants/registration";
import { BATTING_STYLE_LABELS, BOWLING_STYLE_LABELS, PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { getAppCheckToken } from "@/lib/firebase/client";
import { registrationFormSchema, type RegistrationFormData, type RegistrationFormInput } from "@/lib/validation/registration";
import type { OpenSeason } from "@/types/registration";
import { BATTING_STYLES, PLAYING_ROLES } from "@/types/league";

/** The seven bowling options players recognise. Detailed Phase 3 values (off-break, orthodox...) are still accepted by the API. */
const BOWLING_OPTIONS = ["right_arm_fast", "right_arm_medium", "right_arm_spin", "left_arm_fast", "left_arm_medium", "left_arm_spin", "none"] as const;

export function RegistrationForm({ seasons, defaultSeasonId }: { seasons: OpenSeason[]; defaultSeasonId: string }) {
  const router = useRouter();
  const {
    register, handleSubmit, setValue, watch, formState: { errors, isSubmitting },
  } = useForm<RegistrationFormInput, unknown, RegistrationFormData>({
    resolver: zodResolver(registrationFormSchema),
    mode: "onTouched",
    defaultValues: {
      seasonId: defaultSeasonId, fullName: "", dateOfBirth: "", phoneNumber: "", email: "", village: "Gobindapur", address: "",
      playingRole: undefined, battingStyle: undefined, bowlingStyle: "none", previousExperience: "", previousTeam: "",
      preferredJerseyNumber: "", additionalInformation: "", photoUrl: "", website: "",
    },
  });
  const photoUrl = String(watch("photoUrl") ?? "");
  const [serverError, setServerError] = useState<string | null>(null);
  useEffect(() => { setValue("seasonId", defaultSeasonId); }, [defaultSeasonId, setValue]);

  async function onValid(data: RegistrationFormData) {
    setServerError(null);
    const token = await getAppCheckToken();
    try {
      const res = await fetch("/api/registration", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "X-Firebase-AppCheck": token } : {}) }, body: JSON.stringify(data) });
      const out = (await res.json().catch(() => ({}))) as { reference?: string; seasonId?: string; error?: string };
      if (!res.ok || !out.reference) { setServerError(out.error ?? "We could not submit your application. Please try again."); return; }
      router.push(`/registration-success?ref=${encodeURIComponent(out.reference)}&season=${encodeURIComponent(out.seasonId ?? data.seasonId)}`);
    } catch {
      setServerError("We could not reach the server. Check your connection and try again.");
    }
  }

  const f = (name: keyof RegistrationFormInput) => ({
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": describedBy(String(name), false, Boolean(errors[name])),
    disabled: isSubmitting,
  });
  const err = (name: keyof RegistrationFormInput) => (errors[name]?.message as string | undefined);

  return (
    <form onSubmit={handleSubmit(onValid)} noValidate className="space-y-6" aria-busy={isSubmitting}>
      {seasons.length > 1 ? (
        <Section title="Season" description="More than one season is open. Choose the one you are applying for.">
          <FormField id="seasonId" label="Season" required error={err("seasonId")} className="sm:col-span-2">
            <Select id="seasonId" {...register("seasonId")} {...f("seasonId")}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>)}</Select>
          </FormField>
        </Section>
      ) : <input type="hidden" {...register("seasonId")} />}

      <Section title="Personal information" description="Your phone, address and date of birth stay private.">
        <FormField id="fullName" label="Full name" required error={err("fullName")} className="sm:col-span-2">
          <Input id="fullName" autoComplete="name" {...register("fullName")} {...f("fullName")} />
        </FormField>
        <FormField id="photoUrl" label="Photograph link" hint="Optional. A direct https link to a clear photo of you (the link must open the picture itself, for example an Imgur or Cloudinary link). Shown publicly only if you are approved." error={err("photoUrl")} className="sm:col-span-2">
          <Input id="photoUrl" type="url" inputMode="url" autoComplete="off" placeholder="https://…" {...register("photoUrl")} {...f("photoUrl")} />
          <ImageUrlPreview url={photoUrl} label="your photograph" />
        </FormField>
        <FormField id="dateOfBirth" label="Date of birth" required error={err("dateOfBirth")}>
          <Input id="dateOfBirth" type="date" autoComplete="bday" {...register("dateOfBirth")} {...f("dateOfBirth")} />
        </FormField>
        <FormField id="phoneNumber" label="Mobile number" required hint="Used to track your application. Example: 01712345678" error={err("phoneNumber")}>
          <Input id="phoneNumber" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" {...register("phoneNumber")} {...f("phoneNumber")} />
        </FormField>
        <FormField id="email" label="Email address" error={err("email")}>
          <Input id="email" type="email" inputMode="email" autoComplete="email" {...register("email")} {...f("email")} />
        </FormField>
        <FormField id="village" label="Village" required error={err("village")}>
          <Input id="village" autoComplete="address-level2" {...register("village")} {...f("village")} />
        </FormField>
        <FormField id="address" label="Full address" required error={err("address")} className="sm:col-span-2">
          <Textarea id="address" autoComplete="street-address" className="min-h-20" {...register("address")} {...f("address")} />
        </FormField>
      </Section>

      <Section title="Cricket information">
        <FormField id="playingRole" label="Playing role" required error={err("playingRole")}>
          <Select id="playingRole" defaultValue="" {...register("playingRole")} {...f("playingRole")}>
            <option value="" disabled>Choose…</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{PLAYING_ROLE_LABELS[r]}</option>)}
          </Select>
        </FormField>
        <FormField id="battingStyle" label="Batting style" required error={err("battingStyle")}>
          <Select id="battingStyle" defaultValue="" {...register("battingStyle")} {...f("battingStyle")}>
            <option value="" disabled>Choose…</option>{BATTING_STYLES.map((r) => <option key={r} value={r}>{BATTING_STYLE_LABELS[r]}</option>)}
          </Select>
        </FormField>
        <FormField id="bowlingStyle" label="Bowling style" error={err("bowlingStyle")}>
          <Select id="bowlingStyle" {...register("bowlingStyle")} {...f("bowlingStyle")}>{BOWLING_OPTIONS.map((r) => <option key={r} value={r}>{BOWLING_STYLE_LABELS[r]}</option>)}</Select>
        </FormField>
        <FormField id="preferredJerseyNumber" label="Preferred jersey number" hint="0 to 99. Not guaranteed." error={err("preferredJerseyNumber")}>
          <Input id="preferredJerseyNumber" type="number" inputMode="numeric" min={0} max={99} {...register("preferredJerseyNumber")} {...f("preferredJerseyNumber")} />
        </FormField>
        <FormField id="previousTeam" label="Previous team or tournament" error={err("previousTeam")}>
          <Input id="previousTeam" {...register("previousTeam")} {...f("previousTeam")} />
        </FormField>
        <FormField id="previousExperience" label="Previous cricket experience" error={err("previousExperience")} className="sm:col-span-2">
          <Textarea id="previousExperience" {...register("previousExperience")} {...f("previousExperience")} />
        </FormField>
      </Section>

      <Section title="Additional information">
        <FormField id="additionalInformation" label="Message to the organisers" error={err("additionalInformation")} className="sm:col-span-2">
          <Textarea id="additionalInformation" {...register("additionalInformation")} {...f("additionalInformation")} />
        </FormField>
        <div className="sm:col-span-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-chalk/15 p-4 has-[:checked]:border-gold/60">
            <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#D4A93C]" {...register("consent")} aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? "consent-error" : undefined} disabled={isSubmitting} />
            <span className="text-sm text-chalk-dim">{CONSENT_TEXT}<span className="text-gold" aria-hidden> *</span></span>
          </label>
          {errors.consent ? <p id="consent-error" role="alert" className="mt-1 text-sm text-live">{errors.consent.message as string}</p> : null}
        </div>
        {/* Honeypot: invisible to people, tempting to bots. Any value is rejected by the server. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor="website">Leave this field empty</label>
          <input id="website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
        </div>
      </Section>

      {serverError ? <Alert variant="error">{serverError}</Alert> : null}
      {Object.keys(errors).length > 0 && !serverError ? <Alert variant="error">Please fix the highlighted fields and try again.</Alert> : null}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={isSubmitting}>{isSubmitting ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden />Submitting…</> : "Submit application"}</Button>
        <p className="text-sm text-chalk-mute"><span className="text-gold">*</span> required</p>
      </div>
    </form>
  );
}
