"use client";
import { motion, useReducedMotion } from "framer-motion";
import { LiveBadge } from "@/components/ui/badge";
import { oversText } from "@/domain/scoring/stats";
import { formatDate, formatTime } from "@/lib/utils/format";
import type { Match } from "@/types/match";

/** The hero's signature element: a village-ground scoreboard. Digits settle in once on load. Shows real data only. */
export function Scoreboard({ match }: { match: Match }) {
  const reduce = useReducedMotion();
  const live = match.status === "live" || match.status === "innings_break";
  const inn = match.live?.innings[match.live.innings.length - 1];
  const digits = live && inn ? [String(inn.runs), String(inn.wickets), oversText(inn.legalBalls)] : ["–", "–", "–"];
  const labels = ["Runs", "Wickets", "Overs"];
  return (
    <div className="rounded-lg border border-gold/30 bg-pitch-950 p-5 shadow-[0_0_0_6px_rgb(212_169_60/0.06)]" role="group" aria-label="Scoreboard">
      <div className="mb-4 flex items-center justify-between">
        {live ? <LiveBadge /> : <span className="text-sm text-chalk-mute">Next match · {formatDate(match.startsAt)}, {formatTime(match.startsAt)}</span>}
      </div>
      <p className="text-lg text-chalk-dim"><span className="font-semibold text-chalk">{match.teamNames[match.teamAId]}</span> v {match.teamNames[match.teamBId]}</p>
      {live && inn ? <p className="text-sm text-chalk-mute">{match.teamNames[inn.teamId]} batting</p> : null}
      <div className="mt-4 grid grid-cols-3 gap-3">
        {digits.map((d, i) => (
          <div key={labels[i]} className="text-center">
            <motion.div initial={reduce ? false : { rotateX: -90, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} transition={{ delay: 0.25 + i * 0.18, duration: 0.5, ease: "easeOut" }}
              className="scoreboard-digit text-5xl sm:text-6xl" style={{ transformPerspective: 400 }}>{d}</motion.div>
            <div className="mt-1.5 text-xs text-chalk-mute">{labels[i]}</div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-chalk-mute">{match.title}{match.stage ? ` · ${match.stage}` : ""} · {match.venue}</p>
    </div>
  );
}
