"use client";
import { trackEvent } from "@/lib/analytics/track";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ImageUrlPreview } from "@/components/shared/image-url-field";
import { Bn, bi, describedBy, FormField, hintOf, Section } from "@/components/public/registration/form-kit";
import { CONSENT_TEXT } from "@/lib/constants/registration";
import { BATTING_STYLE_BN, BOWLING_STYLE_BN, CONSENT_TEXT_BN, FIELD_ERROR_BN, HOW_TO_APPLY_BN, PLAYING_ROLE_BN, optionLabel } from "@/lib/constants/registration-bn";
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

  const started = useRef(false);
  const onInvalid = (errs: Record<string, unknown>) => trackEvent("registration_error", { reason: "validation", fields: Object.keys(errs).join(",") });

  async function onValid(data: RegistrationFormData) {
    setServerError(null);
    trackEvent("registration_submit", { season_id: data.seasonId });
    const token = await getAppCheckToken();
    try {
      const res = await fetch("/api/registration", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "X-Firebase-AppCheck": token } : {}) }, body: JSON.stringify(data) });
      const out = (await res.json().catch(() => ({}))) as { reference?: string; seasonId?: string; error?: string };
      if (!res.ok || !out.reference) { trackEvent("registration_error", { reason: "server", status: res.status }); setServerError(out.error ?? "We could not submit your application. Please try again. / আবেদন জমা দেওয়া যায়নি, আবার চেষ্টা করুন।"); return; }
      trackEvent("registration_success", { season_id: out.seasonId ?? data.seasonId });
      router.push(`/registration-success?ref=${encodeURIComponent(out.reference)}&season=${encodeURIComponent(out.seasonId ?? data.seasonId)}`);
    } catch {
      trackEvent("registration_error", { reason: "network" });
      setServerError("We could not reach the server. Check your connection and try again. / সার্ভারে যোগাযোগ করা যায়নি, ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।");
    }
  }

  const f = (name: keyof RegistrationFormInput) => ({
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": describedBy(String(name), false, Boolean(errors[name])),
    disabled: isSubmitting,
  });
  const err = (name: keyof RegistrationFormInput) => (errors[name]?.message as string | undefined);
  const errBn = (name: keyof RegistrationFormInput) => (errors[name] ? FIELD_ERROR_BN[name] : undefined);
  const choose = "বেছে নিন… (Choose…)";

  return (
    <form onSubmit={handleSubmit(onValid, onInvalid)} onFocusCapture={() => { if (!started.current) { started.current = true; trackEvent("registration_start"); } }} noValidate className="space-y-6" aria-busy={isSubmitting}>
      <aside aria-label="কীভাবে আবেদন করবেন · How to apply" className="rounded-lg border border-gold/30 bg-pitch-800/60 p-5">
        <h2 className="font-display text-2xl text-gold"><Bn>কীভাবে আবেদন করবেন</Bn> · How to apply</h2>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-chalk-dim">{HOW_TO_APPLY_BN.map((t) => <li key={t}><Bn>{t}</Bn></li>)}</ol>
        <p className="mt-3 text-sm text-chalk-mute">Every field has a Bengali name and an English name. Fields marked * are required. Names and addresses can be written in Bengali or English.</p>
      </aside>

      {seasons.length > 1 ? (
        <Section title={bi("মৌসুম", "Season")} description={hintOf("একাধিক মৌসুমের রেজিস্ট্রেশন খোলা আছে। যে মৌসুমে খেলতে চান সেটি বেছে নিন।", "More than one season is open. Choose the one you are applying for.")}>
          <FormField id="seasonId" label={bi("মৌসুম", "Season")} required error={err("seasonId")} errorBn={errBn("seasonId")} className="sm:col-span-2">
            <Select id="seasonId" {...register("seasonId")} {...f("seasonId")}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>)}</Select>
          </FormField>
        </Section>
      ) : <input type="hidden" {...register("seasonId")} />}

      <Section title={bi("ব্যক্তিগত তথ্য", "Personal information")} description={hintOf("আপনার ফোন নম্বর, ঠিকানা ও জন্ম তারিখ গোপন থাকবে।", "Your phone, address and date of birth stay private.")}>
        <FormField id="fullName" label={bi("পূর্ণ নাম", "Full name")} required hint={hintOf("আপনার আসল নাম লিখুন, যেমন: মোঃ রহিম উদ্দিন।")} error={err("fullName")} errorBn={errBn("fullName")} className="sm:col-span-2">
          <Input id="fullName" autoComplete="name" {...register("fullName")} {...f("fullName")} />
        </FormField>
        <FormField id="photoUrl" label={bi("ছবির লিংক", "Photograph link")} hint={hintOf("আপনার পরিষ্কার ছবির সরাসরি https লিংক দিন (যেমন Imgur বা Cloudinary)। অনুমোদন পেলে তবেই ছবিটি সবাইকে দেখানো হবে।", "A direct https link to a clear photo of you (the link must open the picture itself, for example an Imgur or Cloudinary link). Shown publicly only if you are approved.")} error={err("photoUrl")} errorBn={errBn("photoUrl")} className="sm:col-span-2">
          <Input id="photoUrl" type="url" inputMode="url" autoComplete="off" placeholder="https://…" {...register("photoUrl")} {...f("photoUrl")} />
          <ImageUrlPreview url={photoUrl} label="your photograph" />
        </FormField>
        <FormField id="dateOfBirth" label={bi("জন্ম তারিখ", "Date of birth")} required error={err("dateOfBirth")} errorBn={errBn("dateOfBirth")}>
          <Input id="dateOfBirth" type="date" autoComplete="bday" {...register("dateOfBirth")} {...f("dateOfBirth")} />
        </FormField>
        <FormField id="phoneNumber" label={bi("মোবাইল নম্বর", "Mobile number")} required hint={hintOf("আবেদনের অবস্থা দেখতে এই নম্বর লাগবে। উদাহরণ: 01712345678", "Used to track your application. Example: 01712345678")} error={err("phoneNumber")} errorBn={errBn("phoneNumber")}>
          <Input id="phoneNumber" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" {...register("phoneNumber")} {...f("phoneNumber")} />
        </FormField>
        <FormField id="email" label={bi("ইমেইল ঠিকানা", "Email address")} error={err("email")} errorBn={errBn("email")}>
          <Input id="email" type="email" inputMode="email" autoComplete="email" {...register("email")} {...f("email")} />
        </FormField>
        <FormField id="village" label={bi("গ্রাম", "Village")} required error={err("village")} errorBn={errBn("village")}>
          <Input id="village" autoComplete="address-level2" {...register("village")} {...f("village")} />
        </FormField>
        <FormField id="address" label={bi("পূর্ণ ঠিকানা", "Full address")} required hint={hintOf("গ্রাম, ইউনিয়ন, উপজেলা ও জেলাসহ লিখুন।")} error={err("address")} errorBn={errBn("address")} className="sm:col-span-2">
          <Textarea id="address" autoComplete="street-address" className="min-h-20" {...register("address")} {...f("address")} />
        </FormField>
      </Section>

      <Section title={bi("ক্রিকেট সংক্রান্ত তথ্য", "Cricket information")}>
        <FormField id="playingRole" label={bi("খেলার ভূমিকা", "Playing role")} required error={err("playingRole")} errorBn={errBn("playingRole")}>
          <Select id="playingRole" defaultValue="" {...register("playingRole")} {...f("playingRole")}>
            <option value="" disabled>{choose}</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{optionLabel(PLAYING_ROLE_BN[r], PLAYING_ROLE_LABELS[r])}</option>)}
          </Select>
        </FormField>
        <FormField id="battingStyle" label={bi("ব্যাটিং স্টাইল", "Batting style")} required error={err("battingStyle")} errorBn={errBn("battingStyle")}>
          <Select id="battingStyle" defaultValue="" {...register("battingStyle")} {...f("battingStyle")}>
            <option value="" disabled>{choose}</option>{BATTING_STYLES.map((r) => <option key={r} value={r}>{optionLabel(BATTING_STYLE_BN[r], BATTING_STYLE_LABELS[r])}</option>)}
          </Select>
        </FormField>
        <FormField id="bowlingStyle" label={bi("বোলিং স্টাইল", "Bowling style")} hint={hintOf("বল না করলে “প্রযোজ্য নয়” রাখুন।")} error={err("bowlingStyle")} errorBn={errBn("bowlingStyle")}>
          <Select id="bowlingStyle" {...register("bowlingStyle")} {...f("bowlingStyle")}>{BOWLING_OPTIONS.map((r) => <option key={r} value={r}>{optionLabel(BOWLING_STYLE_BN[r], BOWLING_STYLE_LABELS[r])}</option>)}</Select>
        </FormField>
        <FormField id="preferredJerseyNumber" label={bi("পছন্দের জার্সি নম্বর", "Preferred jersey number")} hint={hintOf("০ থেকে ৯৯ এর মধ্যে। পছন্দের নম্বর পাওয়ার নিশ্চয়তা নেই।", "0 to 99. Not guaranteed.")} error={err("preferredJerseyNumber")} errorBn={errBn("preferredJerseyNumber")}>
          <Input id="preferredJerseyNumber" type="number" inputMode="numeric" min={0} max={99} {...register("preferredJerseyNumber")} {...f("preferredJerseyNumber")} />
        </FormField>
        <FormField id="previousTeam" label={bi("আগের দল বা টুর্নামেন্ট", "Previous team or tournament")} error={err("previousTeam")} errorBn={errBn("previousTeam")}>
          <Input id="previousTeam" {...register("previousTeam")} {...f("previousTeam")} />
        </FormField>
        <FormField id="previousExperience" label={bi("ক্রিকেট খেলার আগের অভিজ্ঞতা", "Previous cricket experience")} hint={hintOf("কোথায়, কতদিন খেলেছেন বা কোনো উল্লেখযোগ্য সাফল্য থাকলে লিখুন।")} error={err("previousExperience")} errorBn={errBn("previousExperience")} className="sm:col-span-2">
          <Textarea id="previousExperience" {...register("previousExperience")} {...f("previousExperience")} />
        </FormField>
      </Section>

      <Section title={bi("অতিরিক্ত তথ্য", "Additional information")}>
        <FormField id="additionalInformation" label={bi("আয়োজকদের জন্য বার্তা", "Message to the organisers")} error={err("additionalInformation")} errorBn={errBn("additionalInformation")} className="sm:col-span-2">
          <Textarea id="additionalInformation" {...register("additionalInformation")} {...f("additionalInformation")} />
        </FormField>
        <div className="sm:col-span-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-chalk/15 p-4 has-[:checked]:border-gold/60">
            <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#D4A93C]" {...register("consent")} aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? "consent-error" : undefined} disabled={isSubmitting} />
            <span className="text-sm text-chalk-dim"><Bn className="block text-base">{CONSENT_TEXT_BN}</Bn><span className="mt-2 block">{CONSENT_TEXT}<span className="text-gold" aria-hidden> *</span></span></span>
          </label>
          {errors.consent ? <p id="consent-error" role="alert" className="mt-1 text-sm text-live"><Bn className="block">{FIELD_ERROR_BN.consent}</Bn>{errors.consent.message as string}</p> : null}
        </div>
        {/* Honeypot: invisible to people, tempting to bots. Any value is rejected by the server. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor="website">Leave this field empty</label>
          <input id="website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
        </div>
      </Section>

      {serverError ? <Alert variant="error">{serverError}</Alert> : null}
      {Object.keys(errors).length > 0 && !serverError ? <Alert variant="error"><Bn className="block">অনুগ্রহ করে লাল চিহ্নিত ঘরগুলো ঠিক করে আবার চেষ্টা করুন।</Bn>Please fix the highlighted fields and try again.</Alert> : null}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={isSubmitting}>{isSubmitting ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /><Bn>জমা হচ্ছে…</Bn> Submitting…</> : <><Bn>আবেদন জমা দিন</Bn> · Submit application</>}</Button>
        <p className="text-sm text-chalk-mute"><span className="text-gold">*</span> <Bn>আবশ্যক</Bn> · required</p>
      </div>
    </form>
  );
}
