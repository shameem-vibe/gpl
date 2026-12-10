import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { CopyButton } from "@/components/public/registration/copy-button";
import { Bn } from "@/components/public/registration/form-kit";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { normalizeReference, REFERENCE_PATTERN } from "@/domain/registration-rules";
import { getPublicSeason } from "@/lib/repositories/public-league";
import { idSchema } from "@/lib/validation/league";

export const metadata: Metadata = { title: "Application received", robots: { index: false, follow: false } };

/**
 * Shown right after a submission. The URL carries only the applicant's own reference and the public season id, never a
 * phone number or any personal data. A made-up URL reveals nothing: the page cannot look an application up.
 */
export default async function RegistrationSuccessPage({ searchParams }: { searchParams: Promise<{ ref?: string; season?: string }> }) {
  const sp = await searchParams;
  const ref = normalizeReference(sp.ref ?? "");
  if (!REFERENCE_PATTERN.test(ref)) redirect("/register-player");
  const seasonId = idSchema.safeParse(sp.season);
  const season = seasonId.success ? await getPublicSeason(seasonId.data) : null;

  return (
    <>
      <PageHeader title="Application received" description="Thank you for applying to play in the Gobindapur Premier League." />
      <div className="container max-w-2xl space-y-8 py-12">
        <div className="rounded-lg border border-win/40 bg-pitch-800 p-6 text-center md:p-8">
          <CircleCheck className="mx-auto h-10 w-10 text-win" aria-hidden />
          <p className="mt-3 text-chalk-dim"><Bn>আপনার আবেদনের রেফারেন্স কোড</Bn> · Your application reference</p>
          <p className="mt-1 break-all font-display text-4xl tracking-wider text-gold md:text-5xl" aria-label={`Application reference ${ref}`}>{ref}</p>
          <div className="mt-4 flex justify-center"><CopyButton value={ref} label="Copy reference" /></div>
          {season ? <p className="mt-5 text-chalk-dim">Season: <span className="font-medium text-chalk">{season.name}</span></p> : null}
        </div>

        <div>
          <h2 className="text-3xl">What happens next</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-6 text-chalk-dim">
            <li><strong className="text-chalk">Save your reference.</strong> Write it down or take a screenshot. You need it, together with the mobile number you applied with, to check your application.</li>
            <li>The organisers review every application. They may ask you for more information.</li>
            <li>Use <Link href={`/track-application?ref=${encodeURIComponent(ref)}`} className="text-gold hover:underline">Track your application</Link> any time to see your status.</li>
            <li>If you are approved you join the season&apos;s player pool. Teams are chosen later, for example in the player auction.</li>
          </ol>
          <p className="mt-4 rounded-md bg-pitch-800 p-3 text-chalk-dim"><Bn>এই কোড এবং আবেদনে দেওয়া মোবাইল নম্বর দিয়ে যেকোনো সময় আবেদনের অবস্থা দেখতে পারবেন। কোডটি লিখে রাখুন বা স্ক্রিনশট নিন। আমরা এখনও ইমেইল বা এসএমএস পাঠাই না, তাই নিজে এসে দেখে নিন।</Bn></p>
          <p className="mt-4 rounded-md bg-pitch-800 p-3 text-sm text-chalk-mute">We do not send email or SMS updates yet, so please check the tracking page for news.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link href={`/track-application?ref=${encodeURIComponent(ref)}`}>Track your application</Link></Button>
          <Button asChild variant="ghost"><Link href="/">Back to home</Link></Button>
        </div>
      </div>
    </>
  );
}
