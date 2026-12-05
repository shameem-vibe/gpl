import { DISMISSAL_LABELS, type DismissalInfo } from "@/domain/scoring/types";

type Name = (id: string | null | undefined) => string;

/** Scorecard dismissal wording: "c Rahim b Karim", "b Karim", "run out (Rahim)", "lbw b Karim", "st Rahim b Karim". */
export function dismissalText(o: DismissalInfo | null, name: Name, retiredHurt = false): string {
  if (retiredHurt) return "retired hurt";
  if (!o) return "not out";
  const b = name(o.bowlerId);
  switch (o.type) {
    case "bowled": return `b ${b}`;
    case "lbw": return `lbw b ${b}`;
    case "caught": return o.fielderId === o.bowlerId ? `c & b ${b}` : `c ${name(o.fielderId)} b ${b}`;
    case "stumped": return `st ${name(o.fielderId)} b ${b}`;
    case "hit_wicket": return `hit wicket b ${b}`;
    case "run_out": return o.fielderId ? `run out (${name(o.fielderId)})` : "run out";
    default: return DISMISSAL_LABELS[o.type].toLowerCase();
  }
}
