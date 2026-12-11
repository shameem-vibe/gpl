import type { PlayerMatchStat } from "@/domain/scoring/performance";
import { BALLS_PER_OVER } from "@/domain/scoring/types";
import type { Match } from "@/types/match";

/**
 * Everything the post-match image and the Bengali match news need, derived from the finalized match. Pure and
 * framework-free: the same summary feeds the browser (image) and the server (news validation), so they cannot disagree.
 */
export interface ReportTeam { id: string; name: string; color: string; runs: number; wickets: number; legalBalls: number }
export interface TopBatter { name: string; runs: number; balls: number; out: boolean }
export interface TopBowler { name: string; wickets: number; runs: number; legalBalls: number }
export interface MatchSummary {
  matchNumber: number;
  tournamentName: string;
  stage: string;
  venue: string;
  startsAt: string;
  oversPerInnings: number;
  /** Batting first, then the chasing side. Falls back to the fixture order when no innings were played. */
  teams: [ReportTeam, ReportTeam];
  resultType: "win_by_runs" | "win_by_wickets" | "super_over" | "tie" | "no_result" | "abandoned";
  resultText: string;
  winnerId: string | null;
  margin: number | null;
  marginUnit: "runs" | "wickets" | null;
  tossWinnerId: string | null;
  tossDecision: "bat" | "bowl" | null;
  topBatters: Record<string, TopBatter[]>;
  topBowlers: Record<string, TopBowler[]>;
  mom: { name: string; teamId: string; teamName: string; line: string } | null;
}

export const oversOf = (legalBalls: number) => `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;

const BN = "০১২৩৪৫৬৭৮৯";
/** 54 -> "৫৪", "17.3" -> "১৭.৩". */
export const toBn = (v: number | string) => String(v).replace(/\d/g, (d) => BN[Number(d)]!);
const ORDINAL_BN = ["", "প্রথম", "দ্বিতীয়", "তৃতীয়", "চতুর্থ", "পঞ্চম", "ষষ্ঠ", "সপ্তম", "অষ্টম", "নবম", "দশম"];
export const ordinalBn = (n: number) => (n >= 1 && n <= 10 ? ORDINAL_BN[n]! : `${toBn(n)}তম`);

export function topBattersOf(stats: readonly PlayerMatchStat[], teamId: string, n = 2): TopBatter[] {
  return stats.filter((s) => s.teamId === teamId && s.bat && (s.bat.balls > 0 || s.bat.runs > 0))
    .sort((a, b) => b.bat!.runs - a.bat!.runs || a.bat!.balls - b.bat!.balls || a.name.localeCompare(b.name))
    .slice(0, n).map((s) => ({ name: s.name, runs: s.bat!.runs, balls: s.bat!.balls, out: s.bat!.out }));
}

/** Bowlers of `teamId` (the side that bowled for that team): most wickets, then fewest runs conceded. */
export function topBowlersOf(stats: readonly PlayerMatchStat[], teamId: string, n = 2): TopBowler[] {
  return stats.filter((s) => s.teamId === teamId && s.bowl && s.bowl.legalBalls > 0)
    .sort((a, b) => b.bowl!.wickets - a.bowl!.wickets || a.bowl!.runs - b.bowl!.runs || a.name.localeCompare(b.name))
    .slice(0, n).map((s) => ({ name: s.name, wickets: s.bowl!.wickets, runs: s.bowl!.runs, legalBalls: s.bowl!.legalBalls }));
}

function momLine(s: PlayerMatchStat | undefined): string {
  if (!s) return "";
  const parts: string[] = [];
  if (s.bat && (s.bat.balls > 0 || s.bat.runs > 0)) parts.push(`${s.bat.runs}${s.bat.out ? "" : "*"} (${s.bat.balls})`);
  if (s.bowl && s.bowl.legalBalls > 0) parts.push(`${s.bowl.wickets}/${s.bowl.runs}`);
  return parts.join("  ·  ");
}

/** Returns null when the match is not finalized (the buttons only exist for finalized matches). */
export function buildMatchSummary(
  m: Match, tournamentName: string, stats: readonly PlayerMatchStat[], colors: Record<string, string>,
): MatchSummary | null {
  if (!m.finalized || !m.result) return null;
  const name = (id: string) => m.teamNames[id] ?? id;
  const played = (m.live?.innings ?? []).filter((i) => !i.isSuperOver);
  const mk = (id: string): ReportTeam => {
    const i = played.find((x) => x.teamId === id);
    return { id, name: name(id), color: colors[id] ?? "#D4A93C", runs: i?.runs ?? 0, wickets: i?.wickets ?? 0, legalBalls: i?.legalBalls ?? 0 };
  };
  const order = played.length >= 2 ? [played[0]!.teamId, played[1]!.teamId] : m.battingFirstTeamId
    ? [m.battingFirstTeamId, m.battingFirstTeamId === m.teamAId ? m.teamBId : m.teamAId] : [m.teamAId, m.teamBId];
  const teams: [ReportTeam, ReportTeam] = [mk(order[0]!), mk(order[1]!)];
  const momAward = m.awards?.manOfTheMatch ?? null;
  const momStat = momAward ? stats.find((s) => s.playerId === momAward.playerId) : undefined;
  return {
    matchNumber: m.matchNumber, tournamentName, stage: m.stage, venue: m.venue || m.ground, startsAt: m.startsAt, oversPerInnings: m.rules.oversPerInnings, teams,
    resultType: m.result.type, resultText: m.result.text, winnerId: m.result.winnerTeamId, margin: m.result.margin, marginUnit: m.result.marginUnit,
    tossWinnerId: m.toss?.winnerTeamId ?? null, tossDecision: m.toss?.decision ?? null,
    topBatters: Object.fromEntries(teams.map((t) => [t.id, topBattersOf(stats, t.id)])),
    topBowlers: Object.fromEntries(teams.map((t) => [t.id, topBowlersOf(stats, t.id)])),
    mom: momAward ? { name: momAward.name, teamId: momAward.teamId, teamName: name(momAward.teamId), line: momLine(momStat) } : null,
  };
}

export interface NewsDraft { headline: string; excerpt: string; body: string }

/**
 * The Bengali match report. Every number and name comes from the match; nothing is invented. The text is only a first
 * draft: the administrator can edit it before it is published.
 */
export function buildNewsDraft(s: MatchSummary): NewsDraft {
  const [first, second] = s.teams;
  const winner = s.teams.find((t) => t.id === s.winnerId) ?? null;
  const loser = winner ? s.teams.find((t) => t.id !== winner.id) ?? null : null;
  const nth = ordinalBn(s.matchNumber);
  const overs = (t: ReportTeam) => toBn(oversOf(t.legalBalls));
  const tail = s.venue ? ` ম্যাচটি অনুষ্ঠিত হয় ${s.venue}-এ।` : "";

  let headline: string;
  let result: string;
  if (winner && loser && s.resultType === "win_by_runs" && s.margin !== null) {
    headline = `${loser.name}-কে ${toBn(s.margin)} রানে পরাজিত করল ${winner.name}`;
    result = `${winner.name} দল ${toBn(s.margin)} রানের ব্যবধানে জয় পায়`;
  } else if (winner && loser && s.resultType === "win_by_wickets" && s.margin !== null) {
    headline = `${loser.name}-কে ${toBn(s.margin)} উইকেটে পরাজিত করল ${winner.name}`;
    result = `${winner.name} দল ${toBn(s.margin)} উইকেটে জয় পায়`;
  } else if (winner && loser && s.resultType === "super_over") {
    headline = `সুপার ওভারের নাটকীয়তায় ${loser.name}-কে হারাল ${winner.name}`;
    result = `সুপার ওভারে ${winner.name} দল জয় পায়`;
  } else if (s.resultType === "tie") {
    headline = `${first.name} ও ${second.name}-এর ম্যাচ টাই`;
    result = "দুই দলের রান সমান হওয়ায় ম্যাচটি টাই হয়";
  } else if (s.resultType === "abandoned") {
    headline = `${first.name} ও ${second.name}-এর ম্যাচ পরিত্যক্ত`;
    result = "ম্যাচটি পরিত্যক্ত ঘোষণা করা হয়";
  } else {
    headline = `${first.name} ও ${second.name}-এর ম্যাচে ফলাফল হয়নি`;
    result = "ম্যাচটি ফলাফল ছাড়াই শেষ হয়";
  }

  const intro = `গোবিন্দপুর প্রিমিয়ার লিগের ${nth} ম্যাচে মুখোমুখি হয় ${first.name} ও ${second.name} দল।${tail}`;

  const tossPhrase = s.tossWinnerId === null ? "আগে ব্যাট করতে নেমে" : s.tossWinnerId === first.id ? "টসে জিতে আগে ব্যাট করতে নেমে" : "টসে হেরে আগে ব্যাট করতে নেমে";
  const innings1 = first.legalBalls > 0 ? `${tossPhrase} ${first.name} দল ${overs(first)} ওভারে ${toBn(first.wickets)} উইকেটে ${toBn(first.runs)} রান সংগ্রহ করে।` : "";
  let innings2 = "";
  if (second.legalBalls > 0) {
    const chase = `জবাবে ব্যাট করতে নেমে ${second.name} দল ${overs(second)} ওভারে ${toBn(second.wickets)} উইকেটে ${toBn(second.runs)} রান তুলে`;
    if (winner?.id === second.id && s.resultType === "win_by_wickets") {
      const left = Math.max(0, s.oversPerInnings * BALLS_PER_OVER - second.legalBalls);
      innings2 = `${chase} জয় নিশ্চিত করে${left > 0 ? `, হাতে ছিল ${toBn(left)} বল` : ""}।`;
    } else if (winner?.id === first.id) innings2 = `${chase} থেমে যায়। ফলে ${first.name} দল জয় পায়।`;
    else innings2 = `${chase} ইনিংস শেষ করে।`;
  }
  const resultPara = `${result}।`;

  const perf = s.teams.map((t) => {
    const b = s.topBatters[t.id]?.[0], w = s.topBowlers[t.id]?.[0];
    const bits: string[] = [];
    if (b) bits.push(`ব্যাট হাতে সর্বোচ্চ ${toBn(b.runs)} রান করেন ${b.name} (${toBn(b.balls)} বলে)`);
    if (w) bits.push(`বল হাতে ${w.name} ${toBn(w.wickets)} উইকেট নেন ${toBn(w.runs)} রান দিয়ে`);
    return bits.length ? `${t.name} দলের হয়ে ${bits.join("; ")}।` : "";
  }).filter(Boolean).join(" ");
  const mom = s.mom ? `ম্যাচসেরা নির্বাচিত হন ${s.mom.teamName} দলের ${s.mom.name}।` : "";

  const p1 = [intro, innings1, innings2].filter(Boolean).join(" ");
  const p2 = [resultPara, perf, mom].filter(Boolean).join(" ");
  const excerpt = `গোবিন্দপুর প্রিমিয়ার লিগের ${nth} ম্যাচ: ${result}।`.slice(0, 300);
  return { headline: headline.slice(0, 140), excerpt, body: `${p1}\n\n${p2}` };
}

/** One short Bengali line for the image banner, e.g. "Red Hawks ৫৪ রানে জয়ী". */
export function resultLineBn(s: MatchSummary): string {
  const w = s.teams.find((t) => t.id === s.winnerId);
  if (w && s.resultType === "win_by_runs" && s.margin !== null) return `${w.name} ${toBn(s.margin)} রানে জয়ী`;
  if (w && s.resultType === "win_by_wickets" && s.margin !== null) return `${w.name} ${toBn(s.margin)} উইকেটে জয়ী`;
  if (w && s.resultType === "super_over") return `${w.name} সুপার ওভারে জয়ী`;
  if (s.resultType === "tie") return "ম্যাচ টাই";
  if (s.resultType === "abandoned") return "ম্যাচ পরিত্যক্ত";
  return "ফলাফল হয়নি";
}
