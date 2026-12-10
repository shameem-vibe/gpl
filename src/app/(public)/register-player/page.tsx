import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Lock, Search } from "lucide-react";
import { RegistrationForm } from "@/components/public/registration/registration-form";
import { day } from "@/components/public/league-bits";
import { Bn } from "@/components/public/registration/form-kit";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { AVAILABILITY_MESSAGES, registrationAvailability } from "@/domain/registration-rules";
import { todayInDhaka } from "@/domain/season-rules";
import { registrationSecret } from "@/lib/security/registration-secret";
import { getPublicSeasons } from "@/lib/repositories/public-league";
import type { OpenSeason } from "@/types/registration";

export const revalidate = 60;
export const metadata: Metadata = { title: "Register as a player", description: "Apply to play in the Gobindapur Premier League." };

export default async function RegisterPlayerPage() {
  const today = todayInDhaka();
  const seasons = await getPublicSeasons();
  const eligible = seasons.filter((s) => s.status === "upcoming" || s.status === "active");
  const withState = eligible.map((s) => ({ s, state: registrationAvailability(s, today) }));
  const open: OpenSeason[] = withState.filter((x) => x.state === "open")
    .sort((a, b) => Number(b.s.isCurrent) - Number(a.s.isCurrent) || a.s.startDate.localeCompare(b.s.startDate))
    .map(({ s }) => ({ id: s.id, name: s.name, year: s.year, registrationEndDate: s.registrationEndDate, isCurrent: s.isCurrent }));
  // The season the page talks about when nothing is open: the current one, else the next one to open.
  const focus = withState.find((x) => x.s.isCurrent) ?? withState.sort((a, b) => a.s.registrationStartDate.localeCompare(b.s.registrationStartDate))[0];
  const configured = registrationSecret() !== null;
  const defaultSeason = open[0];

  return (
    <>
      <PageHeader title="Register as a player" description="Apply for a place in the next GPL season. Selected players go into the player auction." />
      <div className="container max-w-3xl py-10 md:py-14">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-chalk/10 p-4">
          <p className="text-chalk-dim"><Bn>আগেই আবেদন করেছেন?</Bn> · Already applied?</p>
          <Button asChild variant="outline" size="sm"><Link href="/track-application"><Search className="h-4 w-4" aria-hidden /><Bn>আবেদনের অবস্থা দেখুন</Bn> · Track your application</Link></Button>
        </div>

        {!configured ? (
          <EmptyState icon={Lock} title="Registration is temporarily unavailable" description="Please try again later or contact the GPL organisers." />
        ) : defaultSeason ? (
          <>
            <Alert variant="success" className="mb-6">
              <Bn className="block">রেজিস্ট্রেশন চলছে, শেষ তারিখ {day(defaultSeason.registrationEndDate)}।</Bn>
              Registration is open{open.length === 1 ? ` for ${defaultSeason.name}` : ""} until {day(defaultSeason.registrationEndDate)}.
            </Alert>
            <RegistrationForm seasons={open} defaultSeasonId={defaultSeason.id} />
          </>
        ) : (
          <EmptyState
            icon={CalendarClock}
            title={focus ? (focus.state === "not_started" ? "Registration opens soon" : "Registration is closed") : "No season is open yet"}
            description={focus
              ? `${focus.s.name}: ${AVAILABILITY_MESSAGES[focus.state]}${focus.state === "not_started" ? ` It opens on ${day(focus.s.registrationStartDate)}.` : focus.state === "closed" ? ` It closed on ${day(focus.s.registrationEndDate)}.` : ""}`
              : "The next season has not been announced yet. Check back soon."}
            action={<Button asChild variant="outline"><Link href="/seasons">See seasons</Link></Button>}
          />
        )}
      </div>
    </>
  );
}
