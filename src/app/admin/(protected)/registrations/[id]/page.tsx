import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/admin/access-denied";
import { ApplicationActions, NoteForm } from "@/components/admin/league/registration-controls";
import { ApplicationStatusBadge, BackLink, DefList, LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { RemoteImage } from "@/components/shared/remote-image";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { availableActions, STATUS_LABELS } from "@/domain/registration-rules";
import { HttpError } from "@/lib/auth/guard";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import { requirePagePermission } from "@/lib/auth/guard";
import { notificationsEnabled } from "@/lib/notifications";
import { BATTING_STYLE_LABELS, BOWLING_STYLE_LABELS, PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { getApplication, listHistory, listNotes } from "@/lib/repositories/registrations";
import { getSeason } from "@/lib/repositories/seasons";
import { previewMatches } from "@/lib/services/registration-admin";
import { formatDate, formatTime } from "@/lib/utils/format";
import { idSchema } from "@/lib/validation/league";

export const metadata = { title: "Application" };
const hostOf = (u: string) => { try { return new URL(u).hostname; } catch { return "an unknown site"; } };
const when = (iso: string | null) => (iso ? `${formatDate(iso)}, ${formatTime(iso)}` : "—");
const day = (d: string) => (d ? formatDate(`${d}T00:00:00+06:00`) : "—");

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await requirePagePermission("registrations:review");
  if (!allowed) return <AccessDenied />;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  if (user.preview) return <div className="mx-auto max-w-5xl"><LoadError preview /></div>;

  const data = await load(async () => {
    const app = await getApplication(id.data);
    if (!app) return { found: false as const };
    const actions = availableActions(app.status);
    // The duplicate-player lookup must never take the whole page down. If it cannot run (for example the Firestore index
    // has not been deployed yet) the application is still shown, approval is blocked and the reason is displayed.
    let matchesError: string | null = null;
    const [season, history, notes, matches] = await Promise.all([
      getSeason(app.seasonId), listHistory(app.id), listNotes(app.id),
      actions.includes("approve")
        ? previewMatches(app).then((r) => r.matches).catch((e: unknown) => {
            if (e instanceof HttpError && e.status === 503) { matchesError = e.message; return []; }
            throw e;
          })
        : Promise.resolve([]),
    ]);
    return { found: true as const, app, season, history, notes, matches, actions, matchesError };
  });
  if (data === null) return <div className="mx-auto max-w-5xl"><BackLink href="/admin/registrations">All applications</BackLink><div className="mt-4"><LoadError /></div></div>;
  if (!data.found) notFound();
  const { app, season, history, notes, matches, actions, matchesError } = data;
  const describe = (e: (typeof history)[number]) =>
    e.type === "submitted" ? "Application submitted"
    : e.type === "applicant_response" ? "Applicant replied"
    : e.type === "player_created" ? `Player profile created (${e.detail})`
    : e.type === "player_linked" ? `Linked to existing player (${e.detail})`
    : `${e.from ? STATUS_LABELS[e.from] : "—"} → ${e.to ? STATUS_LABELS[e.to] : "—"}`;

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href="/admin/registrations">All applications</BackLink>
      <div className="mt-3"><PageTitle title={app.fullName} description={`${app.applicationReference} · ${season?.name ?? app.seasonId}`} badges={<ApplicationStatusBadge status={app.status} />} /></div>

      <Card className="mt-6">
        <CardHeader><CardTitle>Decision</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {matchesError ? <Alert variant="error">{matchesError}</Alert> : null}
          <ApplicationActions id={app.id} actions={actions} matches={matches} canAct seasonLocked={season ? isSeasonStructureLocked(season.status) : true} approvalBlocked={matchesError !== null} />
          {actions.length === 0 ? <p className="text-chalk-mute">{app.status === "approved" ? "Approved. Fix any details on the player's profile." : "No actions are available."}</p> : null}
          {app.playerId ? <p>Player profile: <Link className="text-gold hover:underline" href={`/admin/players/${app.playerId}`}>{app.playerId}</Link></p> : null}
          {app.publicMessage ? <p className="text-sm text-chalk-dim">Message shown to the applicant: “{app.publicMessage}”</p> : null}
          {!notificationsEnabled() ? <p className="text-xs text-chalk-mute">Email and SMS notifications are not enabled. Applicants only see changes on their tracking page.</p> : null}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[14rem_1fr]">
        <Card>
          <CardHeader><CardTitle>Photograph</CardTitle></CardHeader>
          <CardContent>
            {app.photoUrl ? (
              <div className="space-y-2">
                <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-md bg-pitch-950">
                  <RemoteImage src={app.photoUrl} alt={`Photograph of ${app.fullName}`} width={224} height={224} className="h-full w-full object-cover" fallback={<span className="p-2 text-center text-sm text-chalk-mute">The link is not showing a picture.</span>} />
                </div>
                <p className="break-all text-xs text-chalk-mute">Link supplied by the applicant, hosted on {hostOf(app.photoUrl)}. It is not checked or stored by GPL: look at it before approving, because its owner can change it later.</p>
              </div>
            ) : <p className="text-chalk-mute">No photograph was provided (it is optional).</p>}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Personal information</CardTitle></CardHeader>
            <CardContent><DefList items={[["Full name", app.fullName], ["Date of birth", day(app.dateOfBirth)], ["Mobile", app.phoneNumber], ["Email", app.email ?? ""], ["Village", app.village], ["Address", app.address]]} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Cricket information</CardTitle></CardHeader>
            <CardContent>
              <DefList items={[["Playing role", PLAYING_ROLE_LABELS[app.playingRole]], ["Batting", BATTING_STYLE_LABELS[app.battingStyle]], ["Bowling", BOWLING_STYLE_LABELS[app.bowlingStyle]], ["Preferred jersey", app.preferredJerseyNumber === null ? "" : `#${app.preferredJerseyNumber}`], ["Previous team or tournament", app.previousTeam]]} />
              {app.previousExperience ? <div className="mt-4"><p className="text-sm text-chalk-mute">Previous experience</p><p className="whitespace-pre-line text-chalk-dim">{app.previousExperience}</p></div> : null}
              {app.additionalInformation ? <div className="mt-4"><p className="text-sm text-chalk-mute">Message from the applicant</p><p className="whitespace-pre-line text-chalk-dim">{app.additionalInformation}</p></div> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Application</CardTitle></CardHeader>
            <CardContent><DefList items={[["Season", season?.name ?? app.seasonId], ["Submitted", when(app.submittedAt)], ["Status updated", when(app.statusUpdatedAt)], ["Last reviewed", when(app.reviewedAt)], ["Replies from applicant", String(app.responseCount)], ["Privacy consent", app.consentVersion]]} /></CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>History</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-4 border-l border-chalk/15 pl-4">
              {history.map((e) => (
                <li key={e.id}>
                  <p className="font-medium">{describe(e)}</p>
                  <p className="text-xs text-chalk-mute">{when(e.at)}{e.byEmail ? ` · ${e.byEmail}` : e.type === "submitted" || e.type === "applicant_response" ? " · applicant" : ""}</p>
                  {e.publicMessage ? <p className="mt-1 text-sm text-chalk-dim">Shown to applicant: “{e.publicMessage}”</p> : null}
                  {e.type === "applicant_response" && e.detail ? <p className="mt-1 whitespace-pre-line rounded-md bg-pitch-800 p-2 text-sm text-chalk-dim">{e.detail}</p> : null}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Internal notes</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <Alert variant="info">Internal notes are never shown to applicants.</Alert>
            {notes.length === 0 ? <p className="text-chalk-mute">No notes yet.</p> : (
              <ul className="space-y-3">{notes.map((n) => <li key={n.id} className="rounded-md border border-chalk/10 p-3"><p className="whitespace-pre-line">{n.text}</p><p className="mt-1 text-xs text-chalk-mute">{n.byEmail ?? n.byUid} · {when(n.at)}</p></li>)}</ul>
            )}
            <NoteForm id={app.id} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
