import "server-only";
import { checkCaptains, CAPTAIN_VIOLATION_MESSAGES } from "@/domain/squad-rules";
import { seasonPlayerId, seasonTeamId, slugify } from "@/domain/ids";
import { isSeasonStructureLocked, SEASON_VIOLATION_MESSAGES } from "@/domain/season-rules";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { seasonPlayerRef, toSeasonPlayer } from "@/lib/repositories/players";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { seasonTeamRef, teamRef, teamsCol, toSeasonTeam, toTeam } from "@/lib/repositories/teams";
import { tournamentsCol, toTournament } from "@/lib/repositories/tournaments";
import { TEAM_STATUS_LABELS } from "@/lib/constants/league";
import type { CreateTeamInput, UpdateTeamInput } from "@/lib/validation/league";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { Season } from "@/types/league";

const EDITABLE = ["name", "shortName", "primaryColor", "secondaryColor", "description", "ownerName"] as const;

function assertSeasonOpen(season: Season | null): Season {
  if (!season) throw notFound("Season");
  if (isSeasonStructureLocked(season.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);
  return season;
}

export async function createTeam(actor: AdminUser, input: CreateTeamInput): Promise<{ id: string }> {
  const base = slugify(input.name, "team");
  return adminDb().runTransaction(async (tx) => {
    const ref = await allocateRef(tx, teamsCol(), base);
    tx.create(ref, {
      ...input, logoUrl: null, logoPath: null, status: "active",
      createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
    });
    auditIn(tx, { actor: actorOf(actor), action: "team.create", targetType: "team", targetId: ref.id, summary: `Created team ${input.name}` });
    return { id: ref.id };
  });
}

/** Edits the permanent identity only. Season participation (squads, captains, season owner) is never touched. */
export async function updateTeam(actor: AdminUser, id: string, patch: UpdateTeamInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toTeam(await tx.get(teamRef(id)));
    if (!cur) throw notFound("Team");
    const { status, ...rest } = patch;
    const merged = { ...cur, ...rest };
    const changes = diffChanges(cur as unknown as Record<string, unknown>, merged as unknown as Record<string, unknown>, EDITABLE);
    const statusChanged = Boolean(status && status !== cur.status);
    if (!Object.keys(changes).length && !statusChanged) throw new HttpError(400, "Nothing changed.");
    tx.update(teamRef(id), { ...rest, ...(statusChanged ? { status } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
    if (Object.keys(changes).length) auditIn(tx, { actor: actorOf(actor), action: "team.update", targetType: "team", targetId: id, summary: `Edited team ${cur.name}`, changes });
    if (statusChanged && status) {
      auditIn(tx, {
        actor: actorOf(actor), action: "team.status_change", targetType: "team", targetId: id,
        summary: `${cur.name}: ${TEAM_STATUS_LABELS[cur.status]} -> ${TEAM_STATUS_LABELS[status]}`,
        changes: { status: { from: cur.status, to: status } },
      });
    }
  });
}

/** Registers a permanent team in a season. The deterministic document id makes duplicates impossible. */
export async function registerTeamInSeason(actor: AdminUser, seasonId: string, input: { teamId: string; ownerName?: string }): Promise<void> {
  const id = seasonTeamId(seasonId, input.teamId);
  await adminDb().runTransaction(async (tx) => {
    const season = assertSeasonOpen(toSeason(await tx.get(seasonRef(seasonId))));
    const team = toTeam(await tx.get(teamRef(input.teamId)));
    if (!team) throw notFound("Team");
    if (team.status !== "active") throw new HttpError(409, "Only active teams can be registered in a season.");
    const existing = toSeasonTeam(await tx.get(seasonTeamRef(id)));
    const ownerName = input.ownerName ?? team.ownerName;
    if (existing && existing.status === "registered") throw new HttpError(409, "This team is already registered in this season.");
    if (existing) {
      tx.update(seasonTeamRef(id), { status: "registered", ownerName, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    } else {
      tx.create(seasonTeamRef(id), {
        seasonId, teamId: input.teamId, ownerName, captainPlayerId: null, viceCaptainPlayerId: null, squadSize: 0, status: "registered",
        createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
      });
    }
    auditIn(tx, {
      actor: actorOf(actor), action: "team.season_register", targetType: "seasonTeam", targetId: id,
      summary: `Registered ${team.name} in ${season.name}${existing ? " (re-registered)" : ""}`,
    });
  });
}

export async function updateSeasonTeamOwner(actor: AdminUser, seasonId: string, teamId: string, ownerName: string): Promise<void> {
  const id = seasonTeamId(seasonId, teamId);
  await adminDb().runTransaction(async (tx) => {
    assertSeasonOpen(toSeason(await tx.get(seasonRef(seasonId))));
    const cur = toSeasonTeam(await tx.get(seasonTeamRef(id)));
    if (!cur) throw notFound("Season team");
    if (cur.ownerName === ownerName) throw new HttpError(400, "Nothing changed.");
    tx.update(seasonTeamRef(id), { ownerName, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, {
      actor: actorOf(actor), action: "team.season_update", targetType: "seasonTeam", targetId: id,
      summary: `Changed the ${seasonId} owner of ${teamId}`, changes: { ownerName: { from: cur.ownerName || null, to: ownerName || null } },
    });
  });
}

/** Withdraws a team from a season. Blocked while the team still has players or sits in a tournament; history is kept. */
export async function withdrawTeamFromSeason(actor: AdminUser, seasonId: string, teamId: string): Promise<void> {
  const id = seasonTeamId(seasonId, teamId);
  await adminDb().runTransaction(async (tx) => {
    assertSeasonOpen(toSeason(await tx.get(seasonRef(seasonId))));
    const cur = toSeasonTeam(await tx.get(seasonTeamRef(id)));
    if (!cur) throw notFound("Season team");
    if (cur.status === "withdrawn") throw new HttpError(409, "This team has already withdrawn.");
    if (cur.squadSize > 0) throw new HttpError(409, "Remove every player from the squad before withdrawing the team.");
    const inTournament = (await tx.get(tournamentsCol().where("seasonId", "==", seasonId))).docs
      .map(toTournament).some((t) => t?.participatingTeamIds.includes(teamId) && t.status !== "cancelled");
    if (inTournament) throw new HttpError(409, "Remove the team from its tournaments before withdrawing it.");
    tx.update(seasonTeamRef(id), { status: "withdrawn", captainPlayerId: null, viceCaptainPlayerId: null, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, { actor: actorOf(actor), action: "team.season_withdraw", targetType: "seasonTeam", targetId: id, summary: `Withdrew ${teamId} from ${seasonId}` });
  });
}

/** Captain and vice-captain are season-specific and must be in that team's current squad. */
export async function setCaptains(
  actor: AdminUser, seasonId: string, teamId: string, input: { captainPlayerId: string | null; viceCaptainPlayerId: string | null },
): Promise<void> {
  const id = seasonTeamId(seasonId, teamId);
  await adminDb().runTransaction(async (tx) => {
    const season = toSeason(await tx.get(seasonRef(seasonId)));
    if (!season) throw notFound("Season");
    const team = toSeasonTeam(await tx.get(seasonTeamRef(id)));
    if (!team) throw notFound("Season team");
    const nominated = [input.captainPlayerId, input.viceCaptainPlayerId].filter((p): p is string => Boolean(p));
    const snaps = nominated.length ? await tx.getAll(...nominated.map((p) => seasonPlayerRef(seasonPlayerId(seasonId, p)))) : [];
    const teamOf = new Map<string, string | null>();
    snaps.forEach((s, i) => { const sp = toSeasonPlayer(s); const pid = nominated[i]; if (pid) teamOf.set(pid, sp && sp.participationStatus === "active" ? sp.teamId : null); });
    const violation = checkCaptains({
      seasonStatus: season.status, team, teamId, ...input, teamOfPlayer: (p) => teamOf.get(p) ?? null,
    });
    if (violation) throw new HttpError(409, CAPTAIN_VIOLATION_MESSAGES[violation]);
    if (team.captainPlayerId === input.captainPlayerId && team.viceCaptainPlayerId === input.viceCaptainPlayerId) throw new HttpError(400, "Nothing changed.");
    tx.update(seasonTeamRef(id), { captainPlayerId: input.captainPlayerId, viceCaptainPlayerId: input.viceCaptainPlayerId, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, {
      actor: actorOf(actor), action: "squad.captain_change", targetType: "seasonTeam", targetId: id,
      summary: `Updated captain and vice-captain of ${teamId} in ${seasonId}`,
      changes: {
        captainPlayerId: { from: team.captainPlayerId, to: input.captainPlayerId },
        viceCaptainPlayerId: { from: team.viceCaptainPlayerId, to: input.viceCaptainPlayerId },
      },
    });
  });
}
