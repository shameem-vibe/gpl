"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SoldPosterData } from "@/domain/sold-poster";
import { downloadSoldPoster } from "@/lib/client/sold-poster";

/**
 * Downloads the "sold" poster for one player. The poster is drawn in the browser from data the page already has (nothing is
 * sent to the server), so it works for anyone who can view the auction.
 */
export function SoldPosterButton({ data, followLines, label = "Poster", className }: { data: SoldPosterData; followLines: string[]; label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true); setErr(null);
    try { await downloadSoldPoster(data, followLines); }
    catch (e) { setErr((e as Error).message || "Could not create the poster."); }
    finally { setBusy(false); }
  }
  return (
    <span className={`inline-flex flex-col items-start gap-1 ${className ?? ""}`}>
      <Button type="button" size="sm" variant="outline" onClick={go} disabled={busy} title={`Download the sold poster for ${data.playerName}`}>
        <Download className="h-4 w-4" aria-hidden />{busy ? "Preparing…" : label}<span className="sr-only"> for {data.playerName}</span>
      </Button>
      {err ? <span role="alert" className="text-xs text-live">{err}</span> : null}
    </span>
  );
}
