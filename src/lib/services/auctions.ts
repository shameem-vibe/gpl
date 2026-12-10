import { playerCategoryRef, toPlayerCategory } from "@/lib/repositories/player-categories";
import type { PlayerCategory } from "@/types/player-category";
import "server-only";
import { auctionPlayerId, auctionTeamId, canMove, isFinished, isSetupOpen, moveStats, emptyStats, poolIneligibility, readinessIssues, remainingOf, validateRules } from "@/domain/auction-rules";
import { seasonPlayerId, seasonTeamId, slugify } from "@/domain/ids";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import {
  auctionNoteRef, auctionPlayerRef, auctionRef, auctionsCol, auctionTeamRef, eventRef, listAuctionPlayers, listAuctionTeams,
  toAuction, toAuctionPlayer, toAuctionTeam,
} from "@/lib/repositories/auctions";
import { playerRef, seasonPlayerRef, toPlayer, toSeasonPlayer } from "@/lib/repositories/players";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { seasonTeamRef, teamRef, toSeasonTeam, toTeam } from "@/lib/repositories/teams";
import { toTournament } from "@/lib/repositories/tournaments";
import { tournamentRef } from "@/lib/repositories/tournaments";
import { actorOf, allocateRef, auditIn, diffChanges, notFound } from "@/lib/services/shared";
import type { AddPlayersInput } from "@/lib/services/auction-types";
import type { CreateAuctionInput, UpdateAuctionInput, UpdatePoolPlayerInput } from "@/lib/validation/auction";
import { isSeasonStructureLocked } from "@/domain/season-rules";
import type { Auction, AuctionRunStatus, AuctionTeamRef } from "@/types/auction";

const MAX_TEAMS = 20;
const conflict = (m: string) => new HttpError(409, m);

async function loadAuction(tx: FirebaseFirestore.Transaction, id: string): Promise<Auction> {
  const a = toAuction(await tx.get(auctionRef(id)));
  if (!a) throw notFound("Auction");
  return a;
}
const teamRefOf = (t: { teamId: string; name: string; shortName: string; logoUrl: string | null; primaryColor: string }): AuctionTeamRef =>
  ({ teamId: t.teamId, name: t.name, shortName: t.shortName, logoUrl: t.logoUrl, primaryColor: t.primaryColor });

// ---------- create / update ----------
export async function createAuction(actor: AdminUser, input: CreateAuctionInput): Promise<{ id: string }> {
  return adminDb().runTransaction(async (tx) => {
    const season = toSeason(await tx.get(seasonRef(input.seasonId)));
    if (!season) throw notFound("Season");
    if (isSeasonStructureLocked(season.status)) throw conflict("This season is completed or archived, so it cannot get a new auction.");
    if (input.tournamentId) {
      const t = toTournament(await tx.get(tournamentRef(input.tournamentId)));
      if (!t || t.seasonId !== input.seasonId) throw new HttpError(400, "That tournament does not belong to this season.");
    }
    const ref = await allocateRef(tx, auctionsCol(), slugify(`${input.name}`, "auction"));
    tx.create(ref, {
      name: input.name, seasonId: input.seasonId, tournamentId: input.tournamentId, description: input.description, venue: input.venue,
      scheduledAt: input.scheduledAt, status: "draft", currency: input.currency, rules: input.rules, rulesText: input.rulesText,
      eligibilityNote: input.eligibilityNote, publicVisible: input.publicVisible, showPublicPurses: input.showPublicPurses,
      teams: [], stats: emptyStats(), current: null, eventSeq: 0, lotSeq: 0, soldSeq: 0, bidSeq: 0, startedAt: null, completedAt: null,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1,
    });
    auditIn(tx, { actor: actorOf(actor), action: "auction.create", targetType: "auction", targetId: ref.id, summary: `Created auction "${input.name}" (${input.seasonId})` });
    return { id: ref.id };
  });
}

const DESCRIPTIVE = ["name", "description", "venue", "scheduledAt", "rulesText", "eligibilityNote", "publicVisible", "showPublicPurses"] as const;

export async function updateAuction(actor: AdminUser, id: string, patch: UpdateAuctionInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const cur = await loadAuction(tx, id);
    if (isFinished(cur.status)) throw conflict("A completed or cancelled auction can no longer be edited.");
    if (!isSetupOpen(cur.status) && (patch.rules !== undefined || patch.tournamentId !== undefined)) {
      throw conflict("The rules and tournament are locked once the auction has started. Descriptive details can still be edited.");
    }
    if (patch.tournamentId) {
      const t = toTournament(await tx.get(tournamentRef(patch.tournamentId)));
      if (!t || t.seasonId !== cur.seasonId) throw new HttpError(400, "That tournament does not belong to this season.");
    }
    const next: Record<string, unknown> = {};
    for (const k of DESCRIPTIVE) if (patch[k] !== undefined) next[k] = patch[k];
    if (patch.tournamentId !== undefined) next.tournamentId = patch.tournamentId;
    if (patch.rules) {
      const m = validateRules(patch.rules as never);
      if (m) throw new HttpError(400, m);
      next.rules = patch.rules;
    }
    tx.update(auctionRef(id), { ...next, updatedAt: serverTimestamp() });
    auditIn(tx, {
      actor: actorOf(actor), action: "auction.update", targetType: "auction", targetId: id, summary: `Updated auction "${cur.name}"`,
      changes: diffChanges(cur as never, { ...cur, ...next } as never, [...DESCRIPTIVE, "tournamentId", "rules"], ["rulesText"]),
    });
  });
}

// ---------- lifecycle (setup side) ----------
export async function changeAuctionStatus(actor: AdminUser, id: string, to: Extract<AuctionRunStatus, "draft" | "scheduled" | "ready" | "cancelled">): Promise<void> {
  const teams = await listAuctionTeams(id);
  await adminDb().runTransaction(async (tx) => {
    const cur = await loadAuction(tx, id);
    if (!canMove(cur.status, to)) throw conflict(`An auction that is ${cur.status} cannot be set to ${to}.`);
    if (to === "ready") {
      const issues = readinessIssues({ rules: cur.rules, teamCount: cur.teams.length, poolCount: cur.stats.open, teams, scheduledAt: cur.scheduledAt });
      if (issues.length) throw conflict(`Not ready yet: ${issues.join(" ")}`);
    }
    if (to === "cancelled" && cur.current) throw conflict("Cancel the active round before cancelling the auction.");
    tx.update(auctionRef(id), { status: to, updatedAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "auction.status_change", targetType: "auction", targetId: id, summary: `Auction "${cur.name}": ${cur.status} -> ${to}`, changes: { status: { from: cur.status, to } } });
  });
  if (to === "cancelled") await releasePool(id);
}

/** After a cancellation, players that never sold go back to "not listed" so they can join another auction. Idempotent. */
export async function releasePool(auctionId: string, only?: readonly string[]): Promise<void> {
  const players = (await listAuctionPlayers(auctionId)).filter((p) => p.status !== "sold" && (!only || only.includes(p.status)));
  for (let i = 0; i < players.length; i += 200) {
    const batch = adminDb().batch();
    for (const p of players.slice(i, i + 200)) {
      const ref = seasonPlayerRef(seasonPlayerId(p.seasonId, p.playerId));
      if ((await ref.get()).data()?.auctionId === auctionId) batch.update(ref, { auctionStatus: "not_listed", auctionId: null, updatedAt: serverTimestamp() });
    }
    await batch.commit();
  }
}

// ---------- teams ----------
export async function addAuctionTeam(actor: AdminUser, id: string, input: { teamId: string; initialPurse?: number }): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (!isSetupOpen(a.status)) throw conflict("Teams can only be added before the auction starts.");
    if (a.teams.length >= MAX_TEAMS) throw conflict(`An auction can have at most ${MAX_TEAMS} teams.`);
    const atId = auctionTeamId(id, input.teamId);
    const [st, team, existing] = await Promise.all([
      tx.get(seasonTeamRef(seasonTeamId(a.seasonId, input.teamId))), tx.get(teamRef(input.teamId)), tx.get(auctionTeamRef(atId)),
    ]);
    const seasonTeam = toSeasonTeam(st), t = toTeam(team);
    if (!seasonTeam || seasonTeam.status !== "registered" || !t) throw conflict("That team is not registered in this season.");
    if (existing.exists) throw conflict("That team is already in this auction.");
    if (a.tournamentId) {
      const tour = toTournament(await tx.get(tournamentRef(a.tournamentId)));
      if (tour && tour.participatingTeamIds.length && !tour.participatingTeamIds.includes(input.teamId)) throw conflict("That team is not taking part in the selected tournament.");
    }
    const purse = input.initialPurse ?? a.rules.initialPurse;
    const ref = teamRefOf({ teamId: t.id, name: t.name, shortName: t.shortName, logoUrl: t.logoUrl, primaryColor: t.primaryColor });
    tx.create(auctionTeamRef(atId), {
      auctionId: id, seasonId: a.seasonId, teamId: t.id, ...{ name: t.name, shortName: t.shortName, logoUrl: t.logoUrl, primaryColor: t.primaryColor },
      initialPurse: purse, adjustment: 0, spent: 0, remainingPurse: purse, squadStart: seasonTeam.squadSize, playersBought: 0, categoryCounts: {},
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    tx.update(auctionRef(id), { teams: [...a.teams, ref], updatedAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "auction.team_add", targetType: "auction", targetId: id, summary: `Added ${t.name} to auction "${a.name}" with purse ${purse}` });
  });
}

export async function setTeamPurse(actor: AdminUser, id: string, teamId: string, initialPurse: number): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (!isSetupOpen(a.status)) throw conflict("The starting purse can only change before the auction starts. Use a purse adjustment instead.");
    const t = toAuctionTeam(await tx.get(auctionTeamRef(auctionTeamId(id, teamId))));
    if (!t) throw notFound("Auction team");
    if (initialPurse < a.rules.minBasePrice * a.rules.minSquadSize) throw new HttpError(400, "The purse must cover the minimum squad at the minimum base price.");
    tx.update(auctionTeamRef(t.id), { initialPurse, remainingPurse: remainingOf({ initialPurse, adjustment: t.adjustment, spent: t.spent }), updatedAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "auction.team_update", targetType: "auction", targetId: id, summary: `Set ${t.name} purse to ${initialPurse}`, changes: { initialPurse: { from: String(t.initialPurse), to: String(initialPurse) } } });
  });
}

export async function removeAuctionTeam(actor: AdminUser, id: string, teamId: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (!isSetupOpen(a.status)) throw conflict("Teams can only be removed before the auction starts.");
    const t = toAuctionTeam(await tx.get(auctionTeamRef(auctionTeamId(id, teamId))));
    if (!t) throw notFound("Auction team");
    tx.delete(auctionTeamRef(t.id));
    tx.update(auctionRef(id), { teams: a.teams.filter((x) => x.teamId !== teamId), updatedAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "auction.team_remove", targetType: "auction", targetId: id, summary: `Removed ${t.name} from auction "${a.name}"` });
  });
}

/** Audited manual purse change (positive or negative). The only way a purse changes besides a sale. */
export async function adjustPurse(actor: AdminUser, id: string, teamId: string, delta: number, reason: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (isFinished(a.status)) throw conflict("This auction is finished, so purses can no longer be adjusted.");
    const t = toAuctionTeam(await tx.get(auctionTeamRef(auctionTeamId(id, teamId))));
    if (!t) throw notFound("Auction team");
    const adjustment = t.adjustment + delta;
    const remaining = remainingOf({ initialPurse: t.initialPurse, adjustment, spent: t.spent });
    if (remaining < 0) throw conflict("That adjustment would leave the team with a negative purse.");
    if (a.current?.leadingTeamId === teamId && a.current.bid !== null && remaining < a.current.bid) throw conflict("The team is currently leading a bid it could no longer afford. Resolve the active round first.");
    const seq = a.eventSeq + 1;
    tx.update(auctionTeamRef(t.id), { adjustment, remainingPurse: remaining, updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { eventSeq: seq, updatedAt: serverTimestamp() });
    tx.create(eventRef(id, seq), { seq, type: "purse_adjusted", auctionPlayerId: null, teamId, amount: delta, note: reason, actorUid: actor.uid, actorRole: actor.role, at: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "auction.purse_adjust", targetType: "auction", targetId: id, summary: `Purse of ${t.name} ${delta > 0 ? "+" : ""}${delta}: ${reason}`, changes: { remainingPurse: { from: String(t.remainingPurse), to: String(remaining) } } });
  });
}

// ---------- player pool ----------
export interface AddPlayersResult { added: string[]; skipped: { playerId: string; reason: string }[] }

export async function addPoolPlayers(actor: AdminUser, id: string, input: AddPlayersInput): Promise<AddPlayersResult> {
  return adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (!isSetupOpen(a.status)) throw conflict("Players can only be added to the pool before the auction starts.");
    const season = toSeason(await tx.get(seasonRef(a.seasonId)));
    if (!season) throw notFound("Season");
    if (isSeasonStructureLocked(season.status)) throw conflict("This season is completed or archived.");
    const ids = input.playerIds;
    const [spSnaps, pSnaps, apSnaps] = await Promise.all([
      tx.getAll(...ids.map((p) => seasonPlayerRef(seasonPlayerId(a.seasonId, p)))),
      tx.getAll(...ids.map(playerRef)),
      tx.getAll(...ids.map((p) => auctionPlayerRef(auctionPlayerId(id, p)))),
    ]);
    const sps = spSnaps.map(toSeasonPlayer);
    // Price categories: the one chosen in the dialog (applied to everyone) and each player's own season tag. All reads happen before any write.
    const catIds = [...new Set([input.priceCategoryId, ...sps.map((s) => s?.categoryId)].filter((c): c is string => Boolean(c)))];
    const cats = new Map<string, PlayerCategory>();
    if (catIds.length) (await tx.getAll(...catIds.map(playerCategoryRef))).forEach((s) => { const c = toPlayerCategory(s); if (c) cats.set(c.id, c); });
    if (input.priceCategoryId) {
      const chosen = cats.get(input.priceCategoryId);
      if (!chosen) throw new HttpError(400, "That player category does not exist.");
      if (chosen.status !== "active") throw new HttpError(409, "That player category is inactive.");
    }
    const otherIds = [...new Set(sps.filter((s) => s && s.auctionStatus === "in_pool" && s.auctionId && s.auctionId !== id).map((s) => s!.auctionId as string))];
    const others = new Map<string, Auction | null>();
    if (otherIds.length) (await tx.getAll(...otherIds.map(auctionRef))).forEach((s, i) => others.set(otherIds[i]!, toAuction(s)));

    const added: string[] = [], skipped: AddPlayersResult["skipped"] = [];
    const plans: { pid: string; player: NonNullable<ReturnType<typeof toPlayer>>; enrolled: boolean; category: Auction["rules"]["allowedCategories"][number]; basePrice: number; pc: PlayerCategory | null }[] = [];
    ids.forEach((pid, i) => {
      const sp = sps[i] ?? null, player = toPlayer(pSnaps[i]!);
      if (!player) { skipped.push({ playerId: pid, reason: "Player not found." }); return; }
      const category = input.category ?? player.playingRole;
      const other = sp?.auctionId ? others.get(sp.auctionId) : null;
      const reason = poolIneligibility({
        enrolled: Boolean(sp), registrationStatus: sp?.registrationStatus ?? "", participationStatus: sp?.participationStatus ?? "", teamId: sp?.teamId ?? null,
        auctionStatus: sp?.auctionStatus ?? "not_listed", playerStatus: player.status, alreadyInThisPool: apSnaps[i]!.exists,
        inOtherActiveAuction: Boolean(sp && sp.auctionStatus === "in_pool" && sp.auctionId && sp.auctionId !== id && other && !isFinished(other.status)), category,
      }, a.rules);
      const catId = input.priceCategoryId ?? sp?.categoryId ?? null;
      const pc = catId ? cats.get(catId) ?? null : null;
      // Base price: an explicit price, else the player's price category, else the role-based price in the auction rules, else the minimum.
      const basePrice = input.basePrice ?? pc?.basePrice ?? a.rules.categoryBasePrices[category] ?? a.rules.minBasePrice;
      if (reason) { skipped.push({ playerId: pid, reason }); return; }
      if (basePrice < a.rules.minBasePrice) { skipped.push({ playerId: pid, reason: `Base price is below the minimum (${a.rules.minBasePrice}).` }); return; }
      plans.push({ pid, player, enrolled: Boolean(sp), category, basePrice, pc });
    });

    let stats = a.stats;
    plans.forEach((p, n) => {
      tx.create(auctionPlayerRef(auctionPlayerId(id, p.pid)), {
        auctionId: id, seasonId: a.seasonId, playerId: p.pid, name: p.player.fullName, imageUrl: p.player.profileImageUrl, village: p.player.village, role: p.player.playingRole,
        battingStyle: p.player.battingStyle, bowlingStyle: p.player.bowlingStyle, category: p.category, priceCategoryId: p.pc?.id ?? null, priceCategoryName: p.pc?.name ?? null, basePrice: p.basePrice, order: a.stats.total + n + 1, priority: false,
        status: "pending", round: 0, reentries: 0, soldToTeamId: null, soldPrice: null, soldSeq: null, bidCount: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      const spRef = seasonPlayerRef(seasonPlayerId(a.seasonId, p.pid));
      if (p.enrolled) {
        tx.update(spRef, { auctionStatus: "in_pool", auctionId: id, ...(input.priceCategoryId ? { categoryId: input.priceCategoryId } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
      } else {
        // The administrator chose this player for the auction: that is the approval. The season record the squad needs is created here.
        tx.create(spRef, {
          seasonId: a.seasonId, playerId: p.pid, teamId: null, jerseyNumber: p.player.jerseyNumber, registrationStatus: "approved", participationStatus: "active",
          auctionStatus: "in_pool", auctionId: id, categoryId: p.pc?.id ?? null, createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1,
        });
        auditIn(tx, { actor: actorOf(actor), action: "player.season_enroll", targetType: "seasonPlayer", targetId: spRef.id, summary: `Enrolled ${p.player.fullName} in ${season.name} (added to the pool of "${a.name}")` });
      }
      stats = moveStats(stats, null, "pending");
      added.push(p.pid);
    });
    if (added.length) {
      tx.update(auctionRef(id), { stats, updatedAt: serverTimestamp() });
      auditIn(tx, { actor: actorOf(actor), action: "auction.pool_add", targetType: "auction", targetId: id, summary: `Added ${added.length} player(s) to the pool of "${a.name}"` });
    }
    return { added, skipped };
  });
}

export async function updatePoolPlayer(actor: AdminUser, id: string, playerId: string, patch: UpdatePoolPlayerInput): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (isFinished(a.status)) throw conflict("This auction is finished.");
    const apId = auctionPlayerId(id, playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    const structural = patch.category !== undefined || patch.basePrice !== undefined || patch.priceCategoryId !== undefined;
    if (structural && !isSetupOpen(a.status)) throw conflict("Category and base price are locked once the auction has started.");
    if (patch.category && !a.rules.allowedCategories.includes(patch.category)) throw new HttpError(400, "That category is not allowed in this auction.");
    if (patch.basePrice !== undefined && patch.basePrice < a.rules.minBasePrice) throw new HttpError(400, `The base price cannot be below ${a.rules.minBasePrice}.`);
    if (patch.status !== undefined) {
      if (!["pending", "withdrawn", "unavailable"].includes(ap.status)) throw conflict(`A ${ap.status.replace("_", " ")} player's availability cannot be changed.`);
    }
    let pc: PlayerCategory | null = null;
    if (patch.priceCategoryId) {
      pc = toPlayerCategory(await tx.get(playerCategoryRef(patch.priceCategoryId)));
      if (!pc) throw new HttpError(400, "That player category does not exist.");
      if (pc.status !== "active" && pc.id !== ap.priceCategoryId) throw new HttpError(409, "That player category is inactive.");
      if (patch.basePrice === undefined && pc.basePrice < a.rules.minBasePrice) throw new HttpError(400, `The ${pc.name} base price is below this auction's minimum (${a.rules.minBasePrice}).`);
    }
    const spRef = seasonPlayerRef(seasonPlayerId(a.seasonId, playerId));
    const sp = patch.status !== undefined ? toSeasonPlayer(await tx.get(spRef)) : null;
    const next: Record<string, unknown> = {};
    for (const k of ["category", "basePrice", "order", "priority"] as const) if (patch[k] !== undefined) next[k] = patch[k];
    if (patch.priceCategoryId !== undefined) {
      next.priceCategoryId = pc?.id ?? null; next.priceCategoryName = pc?.name ?? null;
      // Choosing a category also sets its base price, unless an explicit price was typed in the same edit.
      if (pc && patch.basePrice === undefined) next.basePrice = pc.basePrice;
      tx.update(spRef, { categoryId: pc?.id ?? null, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    }
    if (patch.status !== undefined && patch.status !== ap.status) {
      next.status = patch.status;
      tx.update(auctionRef(id), { stats: moveStats(a.stats, ap.status, patch.status), updatedAt: serverTimestamp() });
      if (sp) tx.update(spRef, patch.status === "pending" ? { auctionStatus: "in_pool", auctionId: id, updatedAt: serverTimestamp() } : { auctionStatus: "not_listed", auctionId: null, updatedAt: serverTimestamp() });
    }
    if (Object.keys(next).length) tx.update(auctionPlayerRef(apId), { ...next, updatedAt: serverTimestamp() });
    if (patch.notes !== undefined) tx.set(auctionNoteRef(apId), { auctionId: id, playerId, notes: patch.notes, updatedAt: serverTimestamp(), updatedBy: actor.uid }, { merge: true });
    auditIn(tx, { actor: actorOf(actor), action: "auction.pool_update", targetType: "auction", targetId: id, summary: `Updated pool player ${ap.name}`, changes: diffChanges(ap as never, { ...ap, ...next } as never, ["category", "priceCategoryName", "basePrice", "order", "priority", "status"]) });
  });
}

export async function removePoolPlayer(actor: AdminUser, id: string, playerId: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (!isSetupOpen(a.status)) throw conflict("Players can only be removed before the auction starts.");
    const apId = auctionPlayerId(id, playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    tx.delete(auctionPlayerRef(apId));
    tx.delete(auctionNoteRef(apId));
    tx.update(seasonPlayerRef(seasonPlayerId(a.seasonId, playerId)), { auctionStatus: "not_listed", auctionId: null, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    tx.update(auctionRef(id), { stats: moveStats(a.stats, ap.status, null), updatedAt: serverTimestamp() });
    auditIn(tx, { actor: actorOf(actor), action: "auction.pool_remove", targetType: "auction", targetId: id, summary: `Removed ${ap.name} from the pool of "${a.name}"` });
  });
}

