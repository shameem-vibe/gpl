import "server-only";
import { seasonPlayerId, seasonTeamId } from "@/domain/ids";
import {
  planAdd, planRemove, planTransfer, SQUAD_VIOLATION_MESSAGES, type PlayerState, type SquadPlan, type SquadResult, type TeamState,
} from "@/domain/squad-rules";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { seasonPlayerRef, seasonPlayersCol, toSeasonPlayer } from "@/lib/repositories/players";
import { auctionsCol, toAuction } from "@/lib/repositories/auctions";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { seasonTeamRef, toSeasonTeam } from "@/lib/repositories/teams";
import { toTournament, tournamentsCol } from "@/lib/repositories/tournaments";
import { paths } from "@/lib/firebase/paths";
import type { SquadChangeInput } from "@/lib/validation/league";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";
import type { AuditAction } from "@/types/domain";
import type { SeasonTeam } from "@/types/league";

const AUDIT: Record<SquadPlan["event"]["type"], AuditAction> = { add: "squad.add", remove: "squad.remove", transfer: "squad.transfer" };
const teamState = (t: SeasonTeam | null): TeamState | null =>
  t ? { id: t.teamId, status: t.status, squadSize: t.squadSize, captainPlayerId: t.captainPlayerId, viceCaptainPlayerId: t.viceCaptainPlayerId } : null;

/**
 * Add, remove or transfer one player. Everything happens in one transaction: the season-player document, both
 * teams' squad counters and captain slots, the append-only history entry and the audit entry. Reads come first
 * (Firestore requires it), the pure rules in src/domain/squad-rules.ts decide, then the writes are applied.
 * Earlier team assignments are never edited: they stay visible in the player's history.
 */
export async function applySquadChange(actor: AdminUser, seasonId: string, change: SquadChangeInput): Promise<void> {
  const spId = seasonPlayerId(seasonId, change.playerId);
  await adminDb().runTransaction(async (tx) => {
    const season = toSeason(await tx.get(seasonRef(seasonId)));
    if (!season) throw notFound("Season");
    const sp = toSeasonPlayer(await tx.get(seasonPlayerRef(spId)));
    if (!sp) throw new HttpError(404, "This player is not enrolled in this season.");
    const player: PlayerState = {
      registrationStatus: sp.registrationStatus, participationStatus: sp.participationStatus, teamId: sp.teamId, jerseyNumber: sp.jerseyNumber,
    };

    const teamIds = change.action === "add" ? [change.teamId] : change.action === "remove" ? [sp.teamId] : [sp.teamId, change.toTeamId];
    const wanted = teamIds.filter((t): t is string => Boolean(t));
    const snaps = wanted.length ? await tx.getAll(...wanted.map((t) => seasonTeamRef(seasonTeamId(seasonId, t)))) : [];
    const teams = new Map<string, SeasonTeam | null>();
    snaps.forEach((s, i) => { const t = wanted[i]; if (t) teams.set(t, toSeasonTeam(s)); });

    // A running auction owns the squads of its teams: manual edits would make its squad counts and bid limits stale.
    const running = (await tx.get(auctionsCol().where("seasonId", "==", seasonId))).docs.map(toAuction)
      .filter((x) => x && (x.status === "live" || x.status === "paused") && x.teams.some((t) => wanted.includes(t.teamId)));
    if (running.length) throw new HttpError(409, `A player auction ("${running[0]?.name}") is running for this team. Squads are locked until it is completed.`);

    const targetTeamId = change.action === "add" ? change.teamId : change.action === "transfer" ? change.toTeamId : null;
    let taken: number[] = [];
    if (targetTeamId) {
      const mates = (await tx.get(seasonPlayersCol().where("seasonId", "==", seasonId).where("teamId", "==", targetTeamId))).docs;
      taken = mates.filter((m) => m.id !== spId).map((m) => m.data().jerseyNumber).filter((n): n is number => typeof n === "number");
    }

    let result: SquadResult;
    if (change.action === "add") {
      result = planAdd({ seasonStatus: season.status, playerId: change.playerId, player, team: teamState(teams.get(change.teamId) ?? null), takenJerseys: taken, jerseyNumber: change.jerseyNumber });
    } else if (change.action === "remove") {
      result = planRemove({ seasonStatus: season.status, playerId: change.playerId, player, team: teamState(sp.teamId ? (teams.get(sp.teamId) ?? null) : null) });
    } else {
      const tournaments = (await tx.get(tournamentsCol().where("seasonId", "==", seasonId))).docs.map(toTournament);
      result = planTransfer({
        seasonStatus: season.status, playerId: change.playerId, player,
        from: teamState(sp.teamId ? (teams.get(sp.teamId) ?? null) : null), to: teamState(teams.get(change.toTeamId) ?? null),
        takenJerseysInTarget: taken, jerseyNumber: change.jerseyNumber,
        transferWindowOpen: !tournaments.some((t) => t?.status === "ongoing"),
      });
    }
    if (!result.ok) throw new HttpError(409, SQUAD_VIOLATION_MESSAGES[result.violation]);
    const { plan } = result;

    // ---- writes ----
    tx.update(seasonPlayerRef(spId), { ...plan.playerPatch, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    for (const d of plan.teamDeltas) {
      const t = teams.get(d.teamId);
      if (!t) continue;
      tx.update(seasonTeamRef(t.id), {
        squadSize: Math.max(0, t.squadSize + d.squadSizeDelta),
        ...(d.clearCaptain ? { captainPlayerId: null } : {}),
        ...(d.clearVice ? { viceCaptainPlayerId: null } : {}),
        updatedAt: serverTimestamp(), updatedBy: actor.uid,
      });
    }
    tx.create(adminDb().collection(paths.seasonPlayerHistory(spId)).doc(), {
      type: plan.event.type, fromTeamId: plan.event.fromTeamId, toTeamId: plan.event.toTeamId, jerseyNumber: plan.event.jerseyNumber,
      by: actor.uid, at: serverTimestamp(),
    });
    const cleared = plan.teamDeltas.filter((d) => d.clearCaptain || d.clearVice);
    auditIn(tx, {
      actor: actorOf(actor), action: AUDIT[plan.event.type], targetType: "seasonPlayer", targetId: spId,
      summary: `${plan.event.type === "add" ? "Added" : plan.event.type === "remove" ? "Removed" : "Transferred"} ${change.playerId} (${seasonId}): ${plan.event.fromTeamId ?? "pool"} -> ${plan.event.toTeamId ?? "pool"}${cleared.length ? "; captaincy cleared" : ""}`,
      changes: { team: { from: plan.event.fromTeamId, to: plan.event.toTeamId } },
    });
  });
}
