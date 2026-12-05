import { BALLS_PER_OVER, type BatterLine, type BowlerLine, type InningsState } from "@/domain/scoring/types";

/** 83 legal balls -> "13.5" */
export const oversText = (legalBalls: number) => `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

export const strikeRate = (b: Pick<BatterLine, "runs" | "balls">) => (b.balls ? r2((b.runs / b.balls) * 100) : 0);
export const economy = (b: Pick<BowlerLine, "runs" | "legalBalls">) => (b.legalBalls ? r2((b.runs / b.legalBalls) * BALLS_PER_OVER) : 0);
export const runRate = (i: Pick<InningsState, "runs" | "legalBalls">) => (i.legalBalls ? r2((i.runs / i.legalBalls) * BALLS_PER_OVER) : 0);
export const ballsRemaining = (i: Pick<InningsState, "maxBalls" | "legalBalls">) => Math.max(0, i.maxBalls - i.legalBalls);

export interface Chase { target: number; runsNeeded: number; ballsLeft: number; requiredRate: number | null }
/** Target, runs still needed, balls left and the required run rate. Null for a first innings. */
export function chaseOf(i: InningsState): Chase | null {
  if (i.target === null) return null;
  const runsNeeded = Math.max(0, i.target - i.runs);
  const ballsLeft = ballsRemaining(i);
  return { target: i.target, runsNeeded, ballsLeft, requiredRate: ballsLeft > 0 ? r2((runsNeeded / ballsLeft) * BALLS_PER_OVER) : null };
}

export const totalExtras = (i: InningsState) => i.extras.wides + i.extras.noBalls + i.extras.byes + i.extras.legByes + i.extras.penalty;
export const scoreText = (i: Pick<InningsState, "runs" | "wickets">) => `${i.runs}/${i.wickets}`;
