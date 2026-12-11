"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/client/match-card";
import { renderTablePdf } from "@/lib/client/table-pdf";

interface ExportJson { ok?: boolean; data?: { title: string; auctionName: string; filename: string; table: (string | number | null)[][] }; error?: string }

/** Downloads one auction report as a PDF. The table comes from the same server function as the old CSV, so the numbers are identical. */
export function PdfReportButton({ auctionId, kind, label }: { auctionId: string; kind: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function download() {
    setBusy(true); setErr(null);
    try {
      const res = await fetch(`/api/admin/auctions/${encodeURIComponent(auctionId)}/export?report=${encodeURIComponent(kind)}&format=json`, { credentials: "same-origin", cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as ExportJson;
      if (!res.ok || !json.data) throw new Error(json.error ?? "Could not load the report.");
      const [header = [], ...rows] = json.data.table.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c))));
      const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date());
      const blob = await renderTablePdf({ title: json.data.title, subtitle: `${json.data.auctionName}  ·  Generated ${when}`, header, rows });
      downloadBlob(blob, json.data.filename.replace(/\.csv$/, ".pdf"));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button type="button" variant="outline" size="sm" onClick={download} disabled={busy}><Download className="h-4 w-4" aria-hidden />{busy ? "Preparing PDF…" : label}</Button>
      {err ? <span role="alert" className="text-xs text-live">{err}</span> : null}
    </span>
  );
}
