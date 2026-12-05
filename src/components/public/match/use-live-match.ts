"use client";
import { useEffect, useRef, useState } from "react";
import { buildFeed } from "@/domain/scoring/feed";
import { liveFieldsFromDoc, type LiveFields } from "@/domain/scoring/public-view";
import type { ScoreState } from "@/domain/scoring/types";
import { getClientFirestore, isFirebaseClientConfigured } from "@/lib/firebase/client";
import type { CommentaryItem } from "@/types/match";

export interface LiveData { fields: LiveFields; state: ScoreState | null; feed: CommentaryItem[] }
export type LiveMode = "live" | "polling" | "ended";

const POLL_MS = 15_000;
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Keeps a match page up to date. Prefers Firestore listeners (instant) and falls back to polling the cached JSON route.
 * Cost control: it listens to ONE small match document, ONE scorecard document and the latest 60 balls; it stops when the match
 * is finalized or the tab is hidden, and resumes (with a fresh read) when the tab returns.
 */
export function useLiveMatch(matchId: string, initial: LiveData): { data: LiveData; mode: LiveMode } {
  const [data, setData] = useState<LiveData>(initial);
  const [mode, setMode] = useState<LiveMode>(initial.fields.finalized ? "ended" : isFirebaseClientConfigured ? "live" : "polling");
  const balls = useRef<CommentaryItem[]>(initial.feed.filter((f) => f.kind === "ball"));
  const manual = useRef<CommentaryItem[]>(initial.feed.filter((f) => f.kind === "manual"));
  const finalized = useRef(initial.fields.finalized);

  useEffect(() => {
    if (finalized.current) return;
    let stopped = false;
    let unsubs: (() => void)[] = [];
    let timer: ReturnType<typeof setInterval> | null = null;

    const push = (patch: Partial<LiveData>) => setData((d) => ({ ...d, ...patch, feed: buildFeed([...balls.current, ...manual.current]) }));
    const stopAll = () => { unsubs.forEach((u) => u()); unsubs = []; if (timer) { clearInterval(timer); timer = null; } };

    const poll = async () => {
      try {
        const res = await fetch(`/api/public/matches/${matchId}/live`, { cache: "no-store" });
        if (!res.ok) return;
        const j = (await res.json()) as { match: LiveFields; state: ScoreState | null; feed: CommentaryItem[] };
        balls.current = j.feed.filter((f) => f.kind === "ball"); manual.current = j.feed.filter((f) => f.kind === "manual");
        setData({ fields: j.match, state: j.state, feed: j.feed });
        if (j.match.finalized) { finalized.current = true; setMode("ended"); stopAll(); }
      } catch { /* keep the last good data; the next tick tries again */ }
    };
    const startPolling = () => { setMode("polling"); void poll(); timer = setInterval(() => void poll(), POLL_MS); };

    const startListening = async () => {
      if (!isFirebaseClientConfigured) return startPolling();
      try {
        const { doc, collection, onSnapshot, orderBy, limit, query } = await import("firebase/firestore");
        if (stopped) return;
        const db = getClientFirestore();
        const fail = () => { if (!stopped) { stopAll(); startPolling(); } };
        setMode("live");
        unsubs.push(onSnapshot(doc(db, "matches", matchId), (s) => {
          const f = liveFieldsFromDoc(s.data());
          if (!f) return;
          push({ fields: f });
          if (f.finalized) { finalized.current = true; setMode("ended"); setTimeout(stopAll, 1500); }
        }, fail));
        unsubs.push(onSnapshot(doc(db, "matches", matchId, "snapshots", "scorecard"), (s) => { if (s.exists()) push({ state: s.data() as ScoreState }); }, fail));
        unsubs.push(onSnapshot(query(collection(db, "matches", matchId, "balls"), orderBy("seq", "desc"), limit(60)), (s) => {
          balls.current = s.docs.map((d) => {
            const x = d.data();
            return { id: d.id, kind: "ball" as const, seq: num(x.seq), innings: num(x.innings), overLabel: str(x.overLabel), text: str(x.commentary), label: typeof x.label === "string" ? x.label : null, voids: typeof x.voids === "number" ? x.voids : null, createdAt: null };
          });
          push({});
        }, fail));
        unsubs.push(onSnapshot(query(collection(db, "matches", matchId, "commentary"), orderBy("createdAt", "desc"), limit(20)), (s) => {
          manual.current = s.docs.map((d) => { const x = d.data(); return { id: d.id, kind: "manual" as const, seq: num(x.afterSeq) + 0.5, innings: num(x.innings), overLabel: str(x.overLabel), text: str(x.text), label: null, voids: null, createdAt: null }; });
          push({});
        }, fail));
      } catch { startPolling(); }
    };

    const onVisibility = () => {
      if (finalized.current) return;
      if (document.hidden) stopAll(); else { stopAll(); void startListening(); }
    };
    void startListening();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { stopped = true; stopAll(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [matchId]);

  return { data, mode };
}
