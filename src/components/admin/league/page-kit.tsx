import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { ApplicationStatus } from "@/types/registration";
import { STATUS_LABELS as STATUS_LABELS_APP } from "@/domain/registration-rules";
import {
  PARTICIPATION_STATUS_LABELS, PLAYER_STATUS_LABELS, REGISTRATION_STATUS_LABELS, SEASON_STATUS_LABELS, SEASON_TEAM_STATUS_LABELS,
  TEAM_STATUS_LABELS, TOURNAMENT_STATUS_LABELS,
} from "@/lib/constants/league";
import type {
  ParticipationStatus, PlayerStatus, RegistrationStatus, SeasonStatus, SeasonTeamStatus, TeamStatus, TournamentStatus,
} from "@/types/league";

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="inline-flex items-center gap-1.5 text-sm text-chalk-mute hover:text-gold"><ArrowLeft className="h-4 w-4" aria-hidden />{children}</Link>;
}

export function PageTitle({ title, description, actions, badges }: { title: string; description?: string; actions?: React.ReactNode; badges?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-3"><h1 className="text-5xl">{title}</h1>{badges}</div>
        {description ? <p className="mt-2 max-w-2xl text-chalk-dim">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export const LoadError = ({ preview }: { preview?: boolean }) => (
  <Alert variant={preview ? "info" : "error"}>
    {preview ? "Not available in UI preview mode, because it needs the database." : "This could not be loaded. Check the Firebase Admin configuration, and that the Firestore indexes are deployed (npx firebase-tools deploy --only firestore:indexes). The server log has the exact reason."}
  </Alert>
);

/** Runs a loader; returns null on any failure so the page can show an honest error instead of crashing. */
export async function load<T>(fn: () => Promise<T>): Promise<T | null> {
  try { return await fn(); } catch (e) { console.error("[admin] load failed", e instanceof Error ? e.message : "unknown"); return null; }
}

export const SeasonStatusBadge = ({ status }: { status: SeasonStatus }) => (
  <Badge variant={status === "active" ? "win" : status === "upcoming" ? "gold" : "neutral"}>{SEASON_STATUS_LABELS[status]}</Badge>
);
export const TournamentStatusBadge = ({ status }: { status: TournamentStatus }) => (
  <Badge variant={status === "ongoing" ? "live" : status === "upcoming" ? "gold" : status === "completed" ? "win" : "neutral"}>{TOURNAMENT_STATUS_LABELS[status]}</Badge>
);
export const TeamStatusBadge = ({ status }: { status: TeamStatus | SeasonTeamStatus }) => (
  <Badge variant={status === "active" || status === "registered" ? "win" : "neutral"}>{status in TEAM_STATUS_LABELS ? TEAM_STATUS_LABELS[status as TeamStatus] : SEASON_TEAM_STATUS_LABELS[status as SeasonTeamStatus]}</Badge>
);
export const PlayerStatusBadge = ({ status }: { status: PlayerStatus }) => (
  <Badge variant={status === "active" ? "win" : "neutral"}>{PLAYER_STATUS_LABELS[status]}</Badge>
);
export const RegistrationBadge = ({ status }: { status: RegistrationStatus }) => (
  <Badge variant={status === "approved" ? "win" : status === "pending" ? "gold" : "neutral"}>{REGISTRATION_STATUS_LABELS[status]}</Badge>
);
export const ParticipationBadge = ({ status }: { status: ParticipationStatus }) => (
  <Badge variant={status === "active" ? "win" : "neutral"}>{PARTICIPATION_STATUS_LABELS[status]}</Badge>
);

export function DefList({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k}><dt className="text-sm text-chalk-mute">{k}</dt><dd className="break-words">{v || "—"}</dd></div>
      ))}
    </dl>
  );
}

export function FilterBar({ children }: { children: React.ReactNode }) {
  return <form role="search" className="mt-6 flex flex-wrap items-end gap-3">{children}</form>;
}

export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  const v = status === "approved" ? "win" : status === "rejected" ? "live" : status === "waitlisted" ? "neutral" : "gold";
  return <Badge variant={v}>{STATUS_LABELS_APP[status]}</Badge>;
}

/** Result of loading one record for a page. A record that does not exist (404) is NOT the same as a database failure (error banner). */
export type Loaded<T> = { status: "ok"; data: T } | { status: "missing" } | { status: "error" };
export async function loadFound<T>(fn: () => Promise<T | null>): Promise<Loaded<T>> {
  try {
    const data = await fn();
    return data === null ? { status: "missing" } : { status: "ok", data };
  } catch (e) { console.error("[admin] load failed", e instanceof Error ? e.message : "unknown"); return { status: "error" }; }
}
