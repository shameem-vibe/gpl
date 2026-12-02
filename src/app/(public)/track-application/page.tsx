import type { Metadata } from "next";
import Link from "next/link";
import { TrackForm } from "@/components/public/registration/track-form";
import { PageHeader } from "@/components/shared/page-header";
import { normalizeReference, REFERENCE_PATTERN } from "@/domain/registration-rules";

export const metadata: Metadata = { title: "Track your application", robots: { index: false, follow: false } };

export default async function TrackApplicationPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const ref = normalizeReference((await searchParams).ref ?? "");
  return (
    <>
      <PageHeader title="Track your application" description="Enter your reference and mobile number to see where your application stands." />
      <div className="container max-w-2xl py-12">
        <TrackForm initialReference={REFERENCE_PATTERN.test(ref) ? ref : ""} />
        <p className="mt-8 text-chalk-mute">Have not applied yet? <Link href="/register-player" className="text-gold hover:underline">Register as a player</Link>.</p>
      </div>
    </>
  );
}
