import "server-only";
import { slugify } from "@/domain/ids";
import { isSeasonStructureLocked, SEASON_VIOLATION_MESSAGES } from "@/domain/season-rules";
import {
  checkTournamentStatusChange, normalizeFormatConfig, TOURNAMENT_VIOLATION_MESSAGES, validateTournamentSettings,
} from "@/domain/tournament-rules";
import { seasonTeamId } from "@/domain/ids";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { seasonTeamRef, toSeasonTeam } from "@/lib/repositories/teams";
import { toTournament, tournamentRef, tournamentsCol } from "@/lib/repositories/tournaments";
import { TOURNAMENT_STATUS_LABELS } from "@/lib/constants/league";
import type { CreateTournamentInput, UpdateTournamentInput } from "@/lib/validation/league";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { Season } from "@/types/league";

const EDITABLE = [
  "name", "description", "format", "formatConfig", "numberOfTeams", "oversPerInnings", "playersPerSide", "maxOversPerBowler",
  "pointsForWin", "pointsForTie", "pointsForNoResult", "pointsForLoss", "rules", "venues", "seasonId",
] as const;

function assertSeasonOpen(season: Season | null): Season {
  if (!season) throw notFound("Season");
  if (isSeasonStructureLocked(season.status)) throw new HttpError(409, SEASON_VIOLATION_MESSAGES.locked);
  return season;
}

export async function createTournament(actor: AdminUser, input: CreateTournamentInput): Promise<{ id: string }> {
  const formatConfig = normalizeFormatConfig(input.format, input.formatConfig);
  const base = slugify(input.name, "tournament");
  return adminDb().runTransaction(async (tx) => {
    assertSeasonOpen(toSeason(await tx.get(seasonRef(input.seasonId))));
    const ref = await allocateRef(tx, tournamentsCol(), base);
    tx.create(ref, {
      ...input, formatConfig,
      logoUrl: null, logoPath: null, participatingTeamIds: [], status: "draft",
      createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
    });
    auditIn(tx, { actor: actorOf(actor), action: "tournament.create", targetType: "tournament", targetId: ref.id, summary: `Created tournament ${input.name} in ${input.seasonId}` });
    return { id: ref.id };
  });
}

export async function updateTournament(actor: AdminUser, id: string, patch: UpdateTournamentInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = toTournament(await tx.get(tournamentRef(id)));
    if (!cur) throw notFound("Tournament");
    assertSeasonOpen(toSeason(await tx.get(seasonRef(cur.seasonId))));
    if (cur.status === "completed" || cur.status === "cancelled") throw new HttpError(409, "Completed or cancelled tournaments are read-only.");

    const { status, formatConfig: fc, ...rest } = patch;
    if (rest.seasonId && rest.seasonId !== cur.seasonId) {
      if (cur.status !== "draft") throw new HttpError(409, "A tournament can only move to another season while it is a draft.");
      if (cur.participatingTeamIds.length) throw new HttpError(409, "Remove the participating teams before moving the tournament to another season.");
      assertSeasonOpen(toSeason(await tx.get(seasonRef(rest.seasonId))));
    }

    const format = rest.format ?? cur.format;
    const merged = {
      ...cur, ...rest, format,
      formatConfig: normalizeFormatConfig(format, fc ?? (rest.format && rest.format !== cur.format ? {} : cur.formatConfig)),
    };
    const settingsError = validateTournamentSettings(merged);
    if (settingsError) throw new HttpError(400, settingsError);
    if (merged.numberOfTeams < cur.participatingTeamIds.length) throw new HttpError(409, "Fewer teams are allowed than are already selected. Remove teams first.");

    let violation: string | null = null;
    if (status && status !== cur.status) {
      const v = checkTournamentStatusChange(cur.status, status, cur.participatingTeamIds.length, merged.numberOfTeams);
      if (v) violation = TOURNAMENT_VIOLATION_MESSAGES[v];
    }
    if (violation) throw new HttpError(409, violation);

    const changes = diffChanges(cur as unknown as Record<string, unknown>, merged as unknown as Record<string, unknown>, EDITABLE);
    const statusChanged = Boolean(status && status !== cur.status);
    if (!Object.keys(changes).length && !statusChanged) throw new HttpError(400, "Nothing changed.");

    tx.update(tournamentRef(id), {
      ...rest, formatConfig: merged.formatConfig, ...(statusChanged ? { status } : {}),
      updatedAt: serverTimestamp(), updatedBy: actor.uid,
    });
    if (Object.keys(changes).length) {
      auditIn(tx, { actor: actorOf(actor), action: "tournament.update", targetType: "tournament", targetId: id, summary: `Edited tournament ${cur.name}`, changes });
    }
    if (statusChanged && status) {
      auditIn(tx, {
        actor: actorOf(actor), action: "tournament.status_change", targetType: "tournament", targetId: id,
        summary: `${cur.name}: ${TOURNAMENT_STATUS_LABELS[cur.status]} -> ${TOURNAMENT_STATUS_LABELS[status]}`,
        changes: { status: { from: cur.status, to: status } },
      });
    }
  });
}

/** Participating teams must already be registered in the tournament's season. Allowed while draft or upcoming. */
export async function setTournamentTeams(actor: AdminUser, id: string, teamIds: string[]): Promise<void> {
  const unique = [...new Set(teamIds)];
  await adminDb().runTransaction(async (tx) => {
    const cur = toTournament(await tx.get(tournamentRef(id)));
    if (!cur) throw notFound("Tournament");
    assertSeasonOpen(toSeason(await tx.get(seasonRef(cur.seasonId))));
    if (cur.status !== "draft" && cur.status !== "upcoming") throw new HttpError(409, "Teams can only be changed while the tournament is a draft or upcoming.");
    if (unique.length > cur.numberOfTeams) throw new HttpError(409, `This tournament allows ${cur.numberOfTeams} teams.`);
    if (unique.length) {
      const snaps = await tx.getAll(...unique.map((t) => seasonTeamRef(seasonTeamId(cur.seasonId, t))));
      for (const s of snaps) {
        if (toSeasonTeam(s)?.status !== "registered") throw new HttpError(409, "Every participating team must be registered in this season.");
      }
    }
    tx.update(tournamentRef(id), { participatingTeamIds: unique, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, {
      actor: actorOf(actor), action: "tournament.teams_update", targetType: "tournament", targetId: id,
      summary: `Set ${unique.length} participating team(s) for ${cur.name}`,
      changes: { participatingTeamIds: { from: cur.participatingTeamIds.join(", ") || null, to: unique.join(", ") || null } },
    });
  });
}
