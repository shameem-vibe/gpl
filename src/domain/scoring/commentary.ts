import { DISMISSAL_LABELS, type EventOutcome } from "@/domain/scoring/types";

type Name = (id: string | null | undefined) => string;

/**
 * Readable commentary for one event. Pure text generation, deliberately separate from the scoring maths:
 * it only describes an outcome the engine has already accepted.
 */
export function describeOutcome(o: EventOutcome, name: Name): string {
  const prefix = `${o.overLabel} `;
  switch (o.kind) {
    case "start_innings": return `Innings ${o.inningsNumber} begins. ${name(o.strikerId)} and ${name(o.nonStrikerId)} open the batting, ${name(o.bowlerId)} takes the ball.${o.note ? ` Target: ${o.note}.` : ""}`;
    case "select_bowler": return `${name(o.playerId)} comes on to bowl.`;
    case "penalty": return `${o.teamRuns} penalty runs awarded.`;
    case "end_innings": return `Innings closed (${o.note?.replace("_", " ") ?? "ended"}).`;
    case "retire": return o.wicket ? `${name(o.playerId)} is out: ${DISMISSAL_LABELS[o.wicket.type].toLowerCase()}.` : `${name(o.playerId)} retires hurt.`;
    case "delivery": break;
  }
  const bowler = name(o.bowlerId), striker = name(o.strikerId);
  let text: string;
  if (o.extra === "wide") text = `${prefix}${bowler} to ${striker}: wide${o.teamRuns > 1 ? `, ${o.teamRuns} runs` : ""}.`;
  else if (o.extra === "no_ball") {
    const more = o.teamRuns - 1 - o.batRuns;
    text = `${prefix}${bowler} to ${striker}: no-ball${o.batRuns ? `, ${o.batRuns} off the bat` : ""}${more > 0 ? `, ${more} more as extras` : ""}.`;
  }
  else if (o.extra === "bye" || o.extra === "leg_bye") text = `${prefix}${bowler} to ${striker}: ${o.teamRuns} ${o.extra === "bye" ? "bye" : "leg-bye"}${o.teamRuns === 1 ? "" : "s"}.`;
  else if (o.batRuns === 0) text = `${prefix}${bowler} to ${striker}: no run.`;
  else if (o.boundary && o.batRuns === 6) text = `${prefix}${bowler} to ${striker}: SIX!`;
  else if (o.boundary && o.batRuns === 4) text = `${prefix}${bowler} to ${striker}: FOUR!`;
  else text = `${prefix}${bowler} to ${striker}: ${o.batRuns} run${o.batRuns === 1 ? "" : "s"}.`;
  if (o.wicket) {
    const how = DISMISSAL_LABELS[o.wicket.type].toLowerCase();
    const by = o.wicket.type === "caught" && o.wicket.fielderId ? ` (taken by ${name(o.wicket.fielderId)})` : o.wicket.type === "stumped" && o.wicket.fielderId ? ` (by ${name(o.wicket.fielderId)})` : "";
    text += ` WICKET! ${name(o.wicket.playerOutId)} is out, ${how}${by}${o.wicket.creditedToBowler ? ` b ${bowler}` : ""}.`;
  }
  if (o.overCompleted) text += " End of the over.";
  if (o.inningsEnded) text += ` Innings over (${o.inningsEnded.replace("_", " ")}).`;
  return text;
}
