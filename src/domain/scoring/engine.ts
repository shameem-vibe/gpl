import {
  BALLS_PER_OVER, BOWLER_CREDITED, DISMISSAL_LABELS, emptyScoreState, ScoringError,
  type BatterLine, type BowlerLine, type DismissalType, type EventOutcome, type ExtraType, type InningsEndReason, type InningsState,
  type ScoreState, type ScoringContext, type ScoringEvent, type WicketInput,
} from "@/domain/scoring/types";

const MAX_RUNS_PER_DELIVERY = 12;
const MAX_PENALTY_RUNS = 10;

/**
 * Which dismissals are possible on each kind of delivery (Laws of Cricket).
 * Bowled / caught / LBW / stumped(no-ball) / hit-wicket(no-ball) cannot happen on a no-ball, and bowled/caught/LBW
 * cannot happen on a wide. A free hit narrows it further (see FREE_HIT_DISMISSALS).
 */
const ALLOWED: Record<"legal" | ExtraType, readonly DismissalType[]> = {
  legal: ["bowled", "caught", "lbw", "run_out", "stumped", "hit_wicket", "obstructing_field", "hit_ball_twice"],
  wide: ["run_out", "stumped", "hit_wicket", "obstructing_field"],
  no_ball: ["run_out", "obstructing_field", "hit_ball_twice"],
  bye: ["run_out", "obstructing_field"],
  leg_bye: ["run_out", "obstructing_field"],
};
const FREE_HIT_DISMISSALS: readonly DismissalType[] = ["run_out", "obstructing_field", "hit_ball_twice"];
/** Dismissals where the batter out must be the striker. Only these can dismiss the non-striker. */
const NON_STRIKER_CAN_BE_OUT: readonly DismissalType[] = ["run_out", "obstructing_field"];

export const overLabelOf = (over: number, ball: number) => `${over}.${ball}`;
const fail = (m: string, code: ConstructorParameters<typeof ScoringError>[0] = "rule_violation"): never => { throw new ScoringError(code, m); };

function liveInnings(s: ScoreState): InningsState {
  const i = s.innings[s.innings.length - 1];
  if (!i || i.status !== "in_progress" || s.phase !== "in_play") return fail("No innings is in progress.", "invalid_state");
  return i;
}
const inXI = (ctx: ScoringContext, teamId: string, id: string) => Boolean(ctx.squads[teamId]?.xi.includes(id));
const inSquad = (ctx: ScoringContext, teamId: string, id: string) => Boolean(ctx.squads[teamId]) && (inXI(ctx, teamId, id) || Boolean(ctx.squads[teamId]?.reserves.includes(id)));
const otherTeam = (ctx: ScoringContext, id: string) => (id === ctx.teamAId ? ctx.teamBId : ctx.teamAId);

const newBatter = (playerId: string, position: number): BatterLine => ({ playerId, position, runs: 0, balls: 0, fours: 0, sixes: 0, out: null, retiredHurt: false });
const newBowler = (playerId: string): BowlerLine => ({ playerId, legalBalls: 0, runs: 0, wickets: 0, maidens: 0, wides: 0, noBalls: 0 });
const freshOver = (over: number, bowlerId: string | null) => ({ over, bowlerId, runs: 0, bowlerRuns: 0, wickets: 0, labels: [] as string[] });

function openPartnership(i: InningsState, a: string, b: string) {
  i.currentPartnership = { number: i.partnerships.length + 1, batterAId: a, batterBId: b, runs: 0, balls: 0, aRuns: 0, bRuns: 0, ended: false };
}
function closePartnership(i: InningsState, ended: boolean) {
  if (!i.currentPartnership) return;
  i.partnerships.push({ ...i.currentPartnership, ended });
  i.currentPartnership = null;
}

/** Batting order: who may still come in (in the XI, not yet batted). Retired-hurt batters are not recalled in this version. */
export function availableBatters(i: InningsState, ctx: ScoringContext): string[] {
  return (ctx.squads[i.battingTeamId]?.xi ?? []).filter((id) => !i.batters[id]);
}
const wicketsFallen = (i: InningsState) => i.wickets;

/** Which innings is next, and which team must bat in it. Innings 3 and 4 are the super over. */
export function nextInningsPlan(s: ScoreState, ctx: ScoringContext): { number: number; battingTeamId: string; isSuperOver: boolean } {
  const n = s.innings.length + 1;
  if (n === 1) return { number: 1, battingTeamId: ctx.battingFirstTeamId, isSuperOver: false };
  if (n === 2) return { number: 2, battingTeamId: otherTeam(ctx, ctx.battingFirstTeamId), isSuperOver: false };
  const second = s.innings[1]!.battingTeamId; // the team that batted second bats first in the super over
  if (n === 3) return { number: 3, battingTeamId: second, isSuperOver: true };
  if (n === 4) return { number: 4, battingTeamId: otherTeam(ctx, second), isSuperOver: true };
  return fail("No more innings can be played.", "invalid_state");
}

function endInnings(s: ScoreState, i: InningsState, reason: InningsEndReason, ctx: ScoringContext): void {
  i.status = "completed";
  i.endReason = reason;
  closePartnership(i, false);
  i.freeHit = false;
  const first = s.innings[0], second = s.innings[1];
  if (i.number === 1 || i.number === 3) s.phase = "innings_break";
  else if (i.number === 2) s.phase = ctx.rules.superOver && first && second && second.runs === first.runs ? "awaiting_super_over" : "ended";
  else s.phase = "ended";
}

function checkInningsComplete(s: ScoreState, i: InningsState, ctx: ScoringContext): InningsEndReason | null {
  let reason: InningsEndReason | null = null;
  if (i.target !== null && i.runs >= i.target) reason = "target";
  else if (wicketsFallen(i) >= i.maxWickets) reason = "all_out";
  else if (i.legalBalls >= i.maxBalls) reason = "overs";
  if (reason) endInnings(s, i, reason, ctx);
  return reason;
}

function bowlerEligibility(i: InningsState, bowlerId: string, ctx: ScoringContext): void {
  if (!inXI(ctx, i.bowlingTeamId, bowlerId)) fail("The bowler must be in the bowling team's playing XI.", "invalid_player");
  if (i.lastOverBowlerId === bowlerId) fail("A bowler cannot bowl two overs in a row.");
  const max = i.isSuperOver ? null : ctx.rules.maxOversPerBowler;
  const done = i.bowlers[bowlerId] ? Math.floor(i.bowlers[bowlerId]!.legalBalls / BALLS_PER_OVER) : 0;
  if (max !== null && done >= max) fail(`This bowler has already bowled the maximum of ${max} over${max === 1 ? "" : "s"}.`);
}

function ensureBowler(i: InningsState, id: string): BowlerLine {
  let b = i.bowlers[id];
  if (!b) { b = newBowler(id); i.bowlers[id] = b; i.bowlerOrder.push(id); }
  return b;
}

const blankOutcome = (kind: ScoringEvent["kind"], i: InningsState | null): EventOutcome => ({
  kind, inningsNumber: i?.number ?? 0,
  overLabel: i ? overLabelOf(Math.floor(i.legalBalls / BALLS_PER_OVER), (i.legalBalls % BALLS_PER_OVER) + 1) : "0.1",
  label: "", strikerId: i?.strikerId ?? null, nonStrikerId: i?.nonStrikerId ?? null, bowlerId: i?.bowlerId ?? null,
  extra: null, batRuns: 0, teamRuns: 0, boundary: false, legal: false, wicket: null, overCompleted: false, inningsEnded: null, playerId: null, note: null,
});

export interface ApplyResult { state: ScoreState; outcome: EventOutcome }

/**
 * The single place where a scoring event changes the match. Pure: it never mutates `prev`, and it either returns a
 * fully consistent new state or throws ScoringError (so a rejected event can never leave half-applied totals).
 */
export function applyEvent(prev: ScoreState, event: ScoringEvent, ctx: ScoringContext): ApplyResult {
  const s = structuredClone(prev);
  switch (event.kind) {
    case "start_innings": return { state: s, outcome: startInnings(s, event, ctx) };
    case "select_bowler": return { state: s, outcome: selectBowler(s, event.bowlerId, ctx) };
    case "delivery": return { state: s, outcome: delivery(s, event, ctx) };
    case "penalty": return { state: s, outcome: penalty(s, event.runs, ctx) };
    case "retire": return { state: s, outcome: retire(s, event, ctx) };
    case "end_innings": return { state: s, outcome: manualEnd(s, event.reason, ctx) };
    default: return fail("Unknown scoring event.", "invalid_input");
  }
}

function startInnings(s: ScoreState, e: Extract<ScoringEvent, { kind: "start_innings" }>, ctx: ScoringContext): EventOutcome {
  if (s.phase !== "awaiting_start" && s.phase !== "innings_break" && s.phase !== "awaiting_super_over") fail("A new innings cannot be started now.", "invalid_state");
  const plan = nextInningsPlan(s, ctx);
  if (e.battingTeamId !== plan.battingTeamId) fail("That is not the team due to bat in this innings.");
  const bowlingTeamId = otherTeam(ctx, plan.battingTeamId);
  if (e.strikerId === e.nonStrikerId) fail("The two opening batters must be different players.", "invalid_player");
  for (const id of [e.strikerId, e.nonStrikerId]) if (!inXI(ctx, plan.battingTeamId, id)) fail("Opening batters must be in the batting team's playing XI.", "invalid_player");
  if (!inXI(ctx, bowlingTeamId, e.bowlerId)) fail("The opening bowler must be in the bowling team's playing XI.", "invalid_player");

  const target = plan.number === 2 || plan.number === 4 ? (s.innings[plan.number - 2]!.runs + 1) : null;
  const i: InningsState = {
    number: plan.number, isSuperOver: plan.isSuperOver, battingTeamId: plan.battingTeamId, bowlingTeamId, status: "in_progress", endReason: null,
    maxBalls: plan.isSuperOver ? BALLS_PER_OVER : ctx.rules.oversPerInnings * BALLS_PER_OVER,
    maxWickets: plan.isSuperOver ? 2 : ctx.rules.playersPerSide - 1,
    target, runs: 0, wickets: 0, legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
    batters: { [e.strikerId]: newBatter(e.strikerId, 1), [e.nonStrikerId]: newBatter(e.nonStrikerId, 2) },
    battingOrder: [e.strikerId, e.nonStrikerId], bowlers: {}, bowlerOrder: [],
    strikerId: e.strikerId, nonStrikerId: e.nonStrikerId, bowlerId: e.bowlerId, lastOverBowlerId: null,
    fow: [], partnerships: [], currentPartnership: null, overs: [], currentOver: freshOver(0, e.bowlerId), freeHit: false,
  };
  ensureBowler(i, e.bowlerId);
  openPartnership(i, e.strikerId, e.nonStrikerId);
  s.innings.push(i);
  s.phase = "in_play";
  const o = blankOutcome("start_innings", i);
  o.overLabel = "0.0";
  o.note = target !== null ? String(target) : null;
  return o;
}

function selectBowler(s: ScoreState, bowlerId: string, ctx: ScoringContext): EventOutcome {
  const i = liveInnings(s);
  if (i.bowlerId !== null) fail("The current over is still in progress. The bowler can only be changed between overs.", "invalid_state");
  bowlerEligibility(i, bowlerId, ctx);
  i.bowlerId = bowlerId;
  i.currentOver.bowlerId = bowlerId;
  ensureBowler(i, bowlerId);
  const o = blankOutcome("select_bowler", i);
  o.playerId = bowlerId;
  return o;
}

/** Dismissals where no runs can be scored off the bat (the Laws: the ball is dead once the batter is out). */
const NO_RUNS_DISMISSALS: readonly DismissalType[] = ["bowled", "caught", "lbw", "stumped", "hit_wicket"];

function validateWicket(i: InningsState, w: WicketInput, extra: ExtraType | null, ctx: ScoringContext, runs: number): void {
  const kind: "legal" | ExtraType = extra ?? "legal";
  if (w.type === "retired_out" || w.type === "timed_out") fail(`${DISMISSAL_LABELS[w.type]} is recorded between balls, not on a delivery.`, "invalid_input");
  if (!ALLOWED[kind].includes(w.type)) fail(`${DISMISSAL_LABELS[w.type]} is not possible on ${kind === "legal" ? "a legal delivery" : kind === "wide" ? "a wide" : kind === "no_ball" ? "a no-ball" : kind === "bye" ? "a bye" : "a leg-bye"}.`);
  if (i.freeHit && !FREE_HIT_DISMISSALS.includes(w.type)) fail(`${DISMISSAL_LABELS[w.type]} is not possible on a free hit.`);
  if (w.playerOutId !== i.strikerId && w.playerOutId !== i.nonStrikerId) fail("The dismissed batter must be one of the two batters at the crease.", "invalid_player");
  if (w.playerOutId === i.nonStrikerId && !NON_STRIKER_CAN_BE_OUT.includes(w.type)) fail(`${DISMISSAL_LABELS[w.type]} can only dismiss the batter on strike.`, "invalid_player");
  if (NO_RUNS_DISMISSALS.includes(w.type) && runs > 0) fail(`No runs can be scored on a ${DISMISSAL_LABELS[w.type].toLowerCase()} dismissal.`, "invalid_input");
  if (w.type === "caught" && !w.fielderId) fail("Select the fielder who took the catch.", "invalid_input");
  if (w.fielderId && !inSquad(ctx, i.bowlingTeamId, w.fielderId)) fail("The fielder must belong to the bowling team's squad.", "invalid_player");
  if (w.crossed && w.type !== "caught") fail("Only a caught dismissal can have the batters crossing.", "invalid_input");
}

function delivery(s: ScoreState, e: Extract<ScoringEvent, { kind: "delivery" }>, ctx: ScoringContext): EventOutcome {
  const i = liveInnings(s);
  const strikerId = i.strikerId, nonStrikerId = i.nonStrikerId, bowlerId = i.bowlerId;
  if (!bowlerId) return fail("Select the next bowler before scoring another ball.", "invalid_state");
  if (!strikerId || !nonStrikerId) return fail("Batters are not set.", "invalid_state");
  if (!Number.isInteger(e.runs) || e.runs < 0 || e.runs > MAX_RUNS_PER_DELIVERY) fail(`Runs must be a whole number from 0 to ${MAX_RUNS_PER_DELIVERY}.`, "invalid_input");
  const extra = e.extra;
  if ((extra === "bye" || extra === "leg_bye") && e.runs < 1) fail("Enter at least one bye or leg-bye run, or score a dot ball.", "invalid_input");
  if (extra !== "no_ball" && e.noBallRunsFrom) fail("Run source only applies to a no-ball.", "invalid_input");
  const nbFrom = extra === "no_ball" ? (e.noBallRunsFrom ?? "bat") : null;

  const batRuns = extra === null || nbFrom === "bat" ? e.runs : 0;
  const byeRuns = extra === "bye" || nbFrom === "bye" ? e.runs : 0;
  const lbRuns = extra === "leg_bye" || nbFrom === "leg_bye" ? e.runs : 0;
  const wideTotal = extra === "wide" ? ctx.rules.wideRuns + e.runs : 0;
  const nbTotal = extra === "no_ball" ? ctx.rules.noBallRuns : 0;
  const boundary = e.boundary ?? (batRuns === 4 || batRuns === 6);
  if (boundary) {
    const fromBat = batRuns > 0;
    if (fromBat ? !(e.runs === 4 || e.runs === 6) : e.runs !== 4) fail(fromBat ? "A boundary off the bat is worth 4 or 6 runs." : "A boundary that does not come off the bat adds 4 runs.", "invalid_input");
  }
  if (e.wicket) validateWicket(i, e.wicket, extra, ctx, batRuns);

  const legal = extra === null || extra === "bye" || extra === "leg_bye";
  const teamRuns = batRuns + byeRuns + lbRuns + wideTotal + nbTotal;
  const bowlerRuns = batRuns + wideTotal + nbTotal;
  // The slot being bowled, captured BEFORE anything changes: "3.4" is the fourth legal ball of the fourth over.
  const overIdx = Math.floor(i.legalBalls / BALLS_PER_OVER);
  const ballSlot = (i.legalBalls % BALLS_PER_OVER) + 1;
  const o = blankOutcome("delivery", i);
  const striker = i.batters[strikerId]!;
  const bowler = ensureBowler(i, bowlerId);

  // --- totals ---
  i.runs += teamRuns;
  i.extras.wides += wideTotal; i.extras.noBalls += nbTotal; i.extras.byes += byeRuns; i.extras.legByes += lbRuns;
  bowler.runs += bowlerRuns;
  if (extra === "wide") bowler.wides += wideTotal;
  if (extra === "no_ball") bowler.noBalls += nbTotal;
  if (extra !== "wide") striker.balls += 1; // a wide is not a ball faced
  if (batRuns) {
    striker.runs += batRuns;
    if (boundary && batRuns === 4) striker.fours += 1;
    if (boundary && batRuns === 6) striker.sixes += 1;
  }
  if (legal) { i.legalBalls += 1; bowler.legalBalls += 1; }
  const oc = i.currentOver;
  oc.runs += teamRuns; oc.bowlerRuns += bowlerRuns;
  if (i.currentPartnership) {
    const p = i.currentPartnership;
    p.runs += teamRuns;
    if (legal) p.balls += 1;
    if (batRuns) { if (p.batterAId === strikerId) p.aRuns += batRuns; else p.bRuns += batRuns; }
  }

  // --- strike rotation from runs actually run (a boundary involves no running) ---
  const ran = boundary ? 0 : e.runs;
  if (e.wicket?.type === "caught" && e.wicket.crossed) [i.strikerId, i.nonStrikerId] = [i.nonStrikerId, i.strikerId];
  else if (ran % 2 === 1) [i.strikerId, i.nonStrikerId] = [i.nonStrikerId, i.strikerId];

  // --- wicket ---
  let incomingId: string | null = null;
  const credited = e.wicket ? BOWLER_CREDITED.includes(e.wicket.type) : false;
  if (e.wicket) {
    const w = e.wicket;
    const out = i.batters[w.playerOutId]!;
    out.out = { type: w.type, bowlerId: credited ? bowlerId : null, fielderId: w.fielderId ?? null, creditedToBowler: credited };
    i.wickets += 1;
    if (credited) bowler.wickets += 1;
    oc.wickets += 1;
    i.fow.push({ wicket: i.wickets, runs: i.runs, playerId: out.playerId, overLabel: overLabelOf(overIdx, ballSlot), legalBalls: i.legalBalls, type: w.type });
    closePartnership(i, true);
    const outIsStriker = w.playerOutId === i.strikerId;
    const survivor = outIsStriker ? i.nonStrikerId : i.strikerId;
    const at = w.incomingAt ?? (outIsStriker ? "striker" : "non_striker");
    if (i.wickets >= i.maxWickets || (i.target !== null && i.runs >= i.target)) {
      // the innings is over: nobody comes in
      i.strikerId = at === "striker" ? null : survivor; i.nonStrikerId = at === "striker" ? survivor : null;
    } else {
      incomingId = w.incomingBatterId ?? null;
      if (!incomingId) fail("Select the next batter.", "invalid_input");
      placeIncoming(i, incomingId!, survivor, at, ctx);
    }
  }

  // --- label and outcome ---
  const label = labelOf(extra, e.runs, nbFrom, Boolean(e.wicket));
  oc.labels.push(label);
  o.label = label; o.extra = extra; o.batRuns = batRuns; o.teamRuns = teamRuns; o.boundary = boundary; o.legal = legal;
  o.strikerId = strikerId; o.nonStrikerId = nonStrikerId; o.bowlerId = bowlerId; o.overLabel = overLabelOf(overIdx, ballSlot);
  if (e.wicket) o.wicket = { type: e.wicket.type, playerOutId: e.wicket.playerOutId, fielderId: e.wicket.fielderId ?? null, creditedToBowler: credited, incomingBatterId: incomingId };

  // free hit: a no-ball earns one, a legal ball uses it up, a wide leaves it pending
  if (extra === "no_ball" && ctx.rules.freeHitOnNoBall) i.freeHit = true;
  else if (legal) i.freeHit = false;

  // --- over completion: new bowler needed, batters change ends ---
  const overDone = legal && i.legalBalls % BALLS_PER_OVER === 0;
  if (overDone) {
    const maiden = oc.bowlerRuns === 0;
    if (maiden) bowler.maidens += 1;
    i.overs.push({ over: oc.over, bowlerId, runs: oc.runs, wickets: oc.wickets, maiden, labels: oc.labels });
    i.lastOverBowlerId = bowlerId;
    i.bowlerId = null;
    i.currentOver = freshOver(oc.over + 1, null);
    if (i.strikerId && i.nonStrikerId) [i.strikerId, i.nonStrikerId] = [i.nonStrikerId, i.strikerId];
    o.overCompleted = true;
  }

  const ended = checkInningsComplete(s, i, ctx);
  if (ended) {
    if (!overDone) i.overs.push({ over: oc.over, bowlerId, runs: oc.runs, wickets: oc.wickets, maiden: false, labels: oc.labels });
    o.inningsEnded = ended;
  }
  return o;
}

function placeIncoming(i: InningsState, incomingId: string, survivorId: string | null, at: "striker" | "non_striker", ctx: ScoringContext): void {
  if (!inXI(ctx, i.battingTeamId, incomingId)) fail("The next batter must be in the batting team's playing XI.", "invalid_player");
  if (i.batters[incomingId]) fail("That player has already batted or is at the crease.", "invalid_player");
  i.batters[incomingId] = newBatter(incomingId, i.battingOrder.length + 1);
  i.battingOrder.push(incomingId);
  if (at === "striker") { i.strikerId = incomingId; i.nonStrikerId = survivorId; } else { i.strikerId = survivorId; i.nonStrikerId = incomingId; }
  if (survivorId) openPartnership(i, survivorId, incomingId);
}

function labelOf(extra: ExtraType | null, runs: number, nbFrom: "bat" | "bye" | "leg_bye" | null, wicket: boolean): string {
  let base: string;
  if (extra === null) base = String(runs);
  else if (extra === "wide") base = runs ? `Wd+${runs}` : "Wd";
  else if (extra === "no_ball") base = nbFrom === "bye" ? `Nb+${runs}b` : nbFrom === "leg_bye" ? `Nb+${runs}lb` : runs ? `Nb+${runs}` : "Nb";
  else if (extra === "bye") return wicket ? `${runs}b+W` : `${runs}b`;
  else return wicket ? `${runs}lb+W` : `${runs}lb`;
  if (!wicket) return base;
  return extra === null ? (runs ? `${runs}W` : "W") : `${base}+W`;
}

function penalty(s: ScoreState, runs: number, ctx: ScoringContext): EventOutcome {
  const i = liveInnings(s);
  if (!Number.isInteger(runs) || runs < 1 || runs > MAX_PENALTY_RUNS) fail(`Penalty runs must be a whole number from 1 to ${MAX_PENALTY_RUNS}.`, "invalid_input");
  i.runs += runs; i.extras.penalty += runs;
  i.currentOver.runs += runs;
  if (i.currentPartnership) i.currentPartnership.runs += runs;
  const o = blankOutcome("penalty", i);
  o.teamRuns = runs; o.label = `P${runs}`;
  o.inningsEnded = checkInningsComplete(s, i, ctx);
  return o;
}

function retire(s: ScoreState, e: Extract<ScoringEvent, { kind: "retire" }>, ctx: ScoringContext): EventOutcome {
  const i = liveInnings(s);
  if (e.playerId !== i.strikerId && e.playerId !== i.nonStrikerId) fail("Only a batter at the crease can retire.", "invalid_player");
  const line = i.batters[e.playerId]!;
  const wasStriker = e.playerId === i.strikerId;
  const survivor = wasStriker ? i.nonStrikerId : i.strikerId;
  const isWicket = e.reason !== "retired_hurt";
  const o = blankOutcome("retire", i);
  o.playerId = e.playerId; o.note = e.reason; o.label = isWicket ? "W" : "RH";
  if (isWicket) {
    line.out = { type: e.reason === "timed_out" ? "timed_out" : "retired_out", bowlerId: null, fielderId: null, creditedToBowler: false };
    i.wickets += 1;
    i.currentOver.wickets += 1;
    const ballNo = i.legalBalls % BALLS_PER_OVER;
    i.fow.push({ wicket: i.wickets, runs: i.runs, playerId: e.playerId, overLabel: overLabelOf(Math.floor(i.legalBalls / BALLS_PER_OVER), ballNo), legalBalls: i.legalBalls, type: line.out.type });
    o.wicket = { type: line.out.type, playerOutId: e.playerId, fielderId: null, creditedToBowler: false, incomingBatterId: e.incomingBatterId ?? null };
  } else line.retiredHurt = true;
  closePartnership(i, true);
  const noOneLeft = availableBatters(i, ctx).length === 0;
  if ((isWicket && i.wickets >= i.maxWickets) || (!isWicket && noOneLeft)) {
    i.strikerId = wasStriker ? null : survivor; i.nonStrikerId = wasStriker ? survivor : null;
    endInnings(s, i, "all_out", ctx);
    o.inningsEnded = "all_out";
    return o;
  }
  if (!e.incomingBatterId) fail("Select the next batter.", "invalid_input");
  placeIncoming(i, e.incomingBatterId!, survivor, wasStriker ? "striker" : "non_striker", ctx);
  return o;
}

function manualEnd(s: ScoreState, reason: "declared" | "time" | "forced", ctx: ScoringContext): EventOutcome {
  const i = liveInnings(s);
  const oc = i.currentOver;
  if (oc.labels.length) i.overs.push({ over: oc.over, bowlerId: oc.bowlerId ?? "", runs: oc.runs, wickets: oc.wickets, maiden: false, labels: oc.labels });
  endInnings(s, i, reason, ctx);
  const o = blankOutcome("end_innings", i);
  o.inningsEnded = reason; o.note = reason;
  return o;
}

/**
 * Rebuilds the full state from stored events. Voided events (undo) are skipped; they are never deleted from storage.
 * `events` must be in sequence order. `void` records are `{ seq, voids }`; every other record is `{ seq, event }`.
 */
export interface StoredEvent { seq: number; event?: ScoringEvent; voids?: number }
export function replay(events: readonly StoredEvent[], ctx: ScoringContext): ScoreState {
  const voided = new Set(events.flatMap((e) => (e.voids !== undefined ? [e.voids] : [])));
  let state = emptyScoreState();
  for (const e of events) {
    state.lastSeq = e.seq;
    if (e.voids !== undefined || !e.event || voided.has(e.seq)) continue;
    const seq = e.seq;
    state = applyEvent(state, e.event, ctx).state;
    state.lastSeq = seq;
  }
  return state;
}

export const currentInnings = (s: ScoreState): InningsState | null => s.innings[s.innings.length - 1] ?? null;

export interface BowlerOption { id: string; oversBowled: number; allowed: boolean; reason: string | null }

/** Everyone in the bowling XI with whether they may bowl the next over (no back-to-back overs, per-bowler limit). */
export function bowlerOptions(i: InningsState, ctx: ScoringContext): BowlerOption[] {
  const max = i.isSuperOver ? null : ctx.rules.maxOversPerBowler;
  return (ctx.squads[i.bowlingTeamId]?.xi ?? []).map((id) => {
    const done = Math.floor((i.bowlers[id]?.legalBalls ?? 0) / BALLS_PER_OVER);
    const reason = i.lastOverBowlerId === id ? "Bowled the last over" : max !== null && done >= max ? `Bowled ${max} over${max === 1 ? "" : "s"} (limit)` : null;
    return { id, oversBowled: done, allowed: reason === null, reason };
  });
}

/** The side that bowls in this innings and who may come in next. */
export const fieldingSquad = (i: InningsState, ctx: ScoringContext): string[] => {
  const s = ctx.squads[i.bowlingTeamId];
  return s ? [...s.xi, ...s.reserves] : [];
};
