"use client";
import { useEffect, useRef, useState } from "react";
import { liveFieldsFromDoc } from "@/domain/auction-public";
import { getClientFirestore, isFirebaseClientConfigured } from "@/lib/firebase/client";
import type { PublicAuction } from "@/types/auction";

export type AuctionConnection = "live" | "polling" | "ended";
const POLL_MS = 6_000;

/**
 * Keeps the public auction page current. ONE Firestore listener on the small public `auctions/{id}` document gives instant bids
 * and lot changes. The heavier lists (sold, unsold, team totals) come from the cached JSON route and are re-fetched only when the
 * sale counter or status changes, so a crowd of viewers shares CDN-cached reads instead of each reading the whole pool.
 * Falls back to polling the same route if the listener cannot start. Pauses when the tab is hidden.
 */
export function useLiveAuction(initial: PublicAuction): { data: PublicAuction; mode: AuctionConnection } {
  const [data, setData] = useState(initial);
  const [mode, setMode] = useState<AuctionConnection>(initial.status === "completed" ? "ended" : isFirebaseClientConfigured ? "live" : "polling");
  const known = useRef({ soldSeq: initial.soldSeq, sold: initial.stats.sold, unsold: initial.stats.unsold, status: initial.status });
  const listening = useRef(false);
  const id = initial.id;

  useEffect(() => {
    if (known.current.status === "completed") return;
    let stopped = false, unsub: (() => void) | null = null, timer: ReturnType<typeof setInterval> | null = null, fetching = false;
    const stopAll = () => { unsub?.(); unsub = null; listening.current = false; if (timer) { clearInterval(timer); timer = null; } };

    const pull = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const res = await fetch(`/api/public/auctions/${id}`, { cache: "no-store" });
        if (!res.ok) return;
        const j = (await res.json()) as PublicAuction;
        known.current = { soldSeq: j.soldSeq, sold: j.stats.sold, unsold: j.stats.unsold, status: j.status };
        // While the listener is active it owns the live fields (a cached response can be a few seconds behind).
        setData((d) => (listening.current && d.eventSeq > j.eventSeq ? { ...j, current: d.current, status: d.status, stats: d.stats, eventSeq: d.eventSeq } : j));
        if (j.status === "completed") { setMode("ended"); stopAll(); }
      } catch { /* keep the last good data */ } finally { fetching = false; }
    };
    const startPolling = () => { setMode("polling"); void pull(); timer = setInterval(() => void pull(), POLL_MS); };
    const startListening = async () => {
      if (!isFirebaseClientConfigured) return startPolling();
      try {
        const { doc, onSnapshot } = await import("firebase/firestore");
        if (stopped) return;
        setMode("live");
        listening.current = true;
        unsub = onSnapshot(doc(getClientFirestore(), "auctions", id), (s) => {
          const f = liveFieldsFromDoc(s.data());
          if (!f) return;
          setData((d) => ({ ...d, ...f }));
          const changed = f.soldSeq !== known.current.soldSeq || f.stats.sold !== known.current.sold || f.stats.unsold !== known.current.unsold || f.status !== known.current.status;
          if (changed) { known.current = { soldSeq: f.soldSeq, sold: f.stats.sold, unsold: f.stats.unsold, status: f.status }; void pull(); }
          if (f.status === "completed") { setMode("ended"); setTimeout(stopAll, 2000); }
        }, () => { if (!stopped) { stopAll(); startPolling(); } });
      } catch { startPolling(); }
    };
    const onVisibility = () => { if (document.hidden) stopAll(); else { stopAll(); void pull(); void startListening(); } };
    void startListening();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { stopped = true; stopAll(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [id]);

  return { data, mode };
}
