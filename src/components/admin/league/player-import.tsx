"use client";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/client/api";
import { parseCsv } from "@/lib/import/csv";
import { FIELD_LABELS, mapTable, PLAYER_TEMPLATE_CSV, REQUIRED_COLUMNS, type MappedTable, type PlayerImportRow } from "@/lib/import/players";
import { IMPORT_LIMITS, ImportFileError, type Table } from "@/lib/import/table";
import { parseXlsx } from "@/lib/import/xlsx";
import type { ImportRowResult, ImportSummary } from "@/lib/services/player-import";

const BATCH = 25;
type Stage = "pick" | "checking" | "preview" | "importing" | "done";

async function readFile(file: File): Promise<Table> {
  if (file.size > IMPORT_LIMITS.maxFileBytes) throw new ImportFileError("The file is larger than 5 MB.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) return parseXlsx(new Uint8Array(await file.arrayBuffer()));
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.type === "text/csv") return parseCsv(await file.text());
  if (name.endsWith(".xls")) throw new ImportFileError("Old .xls files are not supported. In Excel choose File → Save As → Excel Workbook (.xlsx) or CSV.");
  throw new ImportFileError("Choose a .csv or .xlsx file.");
}
const errorsCsv = (rows: ImportRowResult[]) => ["Row,Name,Status,Problem", ...rows.filter((r) => r.status !== "created" && r.status !== "ready").map((r) => [r.line, r.name, r.status, r.errors.join(" ")].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))].join("\r\n");
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Upload a CSV or Excel list of players: check it, review the result, then import. Everything is re-checked on the server. */
export function PlayerImportDialog() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("pick");
  const [fileName, setFileName] = useState("");
  const [mapped, setMapped] = useState<MappedTable | null>(null);
  const [results, setResults] = useState<ImportRowResult[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setStage("pick"); setFileName(""); setMapped(null); setResults([]); setProgress(0); setError(null); if (input.current) input.current.value = ""; };

  async function run(rows: PlayerImportRow[], dryRun: boolean): Promise<ImportRowResult[]> {
    const out: ImportRowResult[] = [];
    for (let i = 0; i < rows.length; i += BATCH) {
      const res = await apiRequest<ImportSummary>("POST", "/api/admin/players/import", { dryRun, rows: rows.slice(i, i + BATCH) });
      out.push(...res.rows); setProgress(Math.min(100, Math.round(((i + BATCH) / rows.length) * 100)));
    }
    return out;
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    reset(); setFileName(file.name); setStage("checking");
    try {
      const m = mapTable(await readFile(file));
      setMapped(m);
      if (m.missingRequired.length) { setStage("pick"); setError(`The file is missing these columns: ${m.missingRequired.map((f) => FIELD_LABELS[f]).join(", ")}.`); return; }
      if (!m.rows.length) { setStage("pick"); setError("The file has a header but no players."); return; }
      setResults(await run(m.rows, true)); setStage("preview");
    } catch (e) { setStage("pick"); setError(e instanceof Error ? e.message : "The file could not be read."); }
  }

  async function doImport() {
    if (!mapped) return;
    setStage("importing"); setProgress(0); setError(null);
    const ready = new Set(results.filter((r) => r.status === "ready").map((r) => r.line));
    try {
      const created = await run(mapped.rows.filter((r) => ready.has(r.line)), false);
      const byLine = new Map(created.map((r) => [r.line, r]));
      setResults((prev) => prev.map((r) => byLine.get(r.line) ?? r)); setStage("done"); router.refresh();
    } catch (e) { setError(e instanceof Error ? `${e.message} Rows already imported stay imported; run the file again to add the rest (duplicates are skipped).` : "The import stopped."); setStage("preview"); router.refresh(); }
  }

  const count = (s: ImportRowResult["status"]) => results.filter((r) => r.status === s).length;
  const ready = count("ready"), created = count("created");
  const problems = results.filter((r) => r.status === "invalid" || r.status === "duplicate" || r.status === "failed");
  const badge = (s: ImportRowResult["status"]) => <Badge variant={s === "created" ? "win" : s === "ready" ? "gold" : s === "duplicate" ? "neutral" : "live"}>{s === "ready" ? "Ready" : s === "created" ? "Imported" : s === "invalid" ? "Needs fixing" : s === "duplicate" ? "Duplicate" : "Failed"}</Badge>;

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) reset(); }}>
      <DialogTrigger asChild><Button variant="outline"><Upload className="h-4 w-4" aria-hidden />Import players</Button></DialogTrigger>
      <DialogContent title="Import players from a file" description="Upload a CSV or Excel (.xlsx) list. Nothing is saved until you review the check and confirm." className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <div className="space-y-4">
          {stage === "pick" || stage === "checking" ? (
            <>
              <div className="rounded-md border border-dashed border-chalk/25 p-5 text-center">
                <FileSpreadsheet className="mx-auto h-8 w-8 text-gold" aria-hidden />
                <label htmlFor="player-file" className="mt-2 block text-sm font-medium">Choose a .csv or .xlsx file</label>
                <input id="player-file" ref={input} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="mt-2 block w-full text-sm text-chalk-dim file:mr-3 file:rounded-md file:border-0 file:bg-gold file:px-4 file:py-2 file:font-medium file:text-pitch-950" disabled={stage === "checking"} onChange={(e) => void onFile(e.target.files?.[0])} />
                {stage === "checking" ? <p className="mt-3 text-sm text-chalk-mute" role="status">Checking {fileName}… {progress ? `${progress}%` : ""}</p> : null}
              </div>
              <div className="rounded-md bg-pitch-800/50 p-4 text-sm text-chalk-dim">
                <p className="font-medium text-chalk">Columns</p>
                <p className="mt-1">Required: <strong>{REQUIRED_COLUMNS.map((f) => FIELD_LABELS[f]).join(", ")}</strong>. Optional: Email, Address, Batting style, Bowling style, Jersey number, Biography, Previous experience, Photo link.</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-chalk-mute">
                  <li>Row 1 is the header. Column names are matched loosely (Name, Phone, DOB, Role and similar also work).</li>
                  <li>Dates are read as <strong>DD/MM/YYYY</strong> (or YYYY-MM-DD). Mobile numbers: 01XXXXXXXXX.</li>
                  <li>Left blank: Address becomes the village, Batting style becomes right-hand, Bowling style becomes none.</li>
                  <li>People already in the player list (same name and date of birth) are skipped, never overwritten. Up to {IMPORT_LIMITS.maxRows} players per file.</li>
                </ul>
                <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => download("gpl-players-template.csv", PLAYER_TEMPLATE_CSV)}><Download className="h-4 w-4" aria-hidden />Download a template</Button>
              </div>
            </>
          ) : null}

          {error ? <Alert variant="error">{error}</Alert> : null}

          {stage === "preview" || stage === "importing" || stage === "done" ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
                <span className="text-chalk-mute">{fileName}</span>
                {stage === "done" ? <Badge variant="win">{created} imported</Badge> : <Badge variant="gold">{ready} ready</Badge>}
                {count("duplicate") ? <Badge>{count("duplicate")} duplicate</Badge> : null}
                {count("invalid") ? <Badge variant="live">{count("invalid")} need fixing</Badge> : null}
                {count("failed") ? <Badge variant="live">{count("failed")} failed</Badge> : null}
              </div>
              {mapped?.ignored.length ? <p className="text-xs text-chalk-mute">Ignored columns: {mapped.ignored.join(", ")}.</p> : null}
              {stage === "importing" ? <div className="h-2 overflow-hidden rounded-full bg-pitch-700" role="progressbar" aria-label="Import progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-gold transition-all" style={{ width: `${progress}%` }} /></div> : null}
              <div className="max-h-72 overflow-y-auto rounded-md border border-chalk/10">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-pitch-900 text-left text-chalk-mute"><tr><th className="px-3 py-2 font-medium">Row</th><th className="px-3 py-2 font-medium">Player</th><th className="px-3 py-2 font-medium">Result</th></tr></thead>
                  <tbody className="divide-y divide-chalk/10">
                    {results.map((r) => (
                      <tr key={r.line}><td className="px-3 py-2 tabular-nums text-chalk-mute">{r.line}</td><td className="px-3 py-2">{r.name || "(no name)"}</td>
                        <td className="px-3 py-2">{badge(r.status)}{[...r.errors, ...r.warnings].map((m, i) => <span key={i} className={`block text-xs ${r.errors.includes(m) ? "text-live" : "text-chalk-mute"}`}>{m}</span>)}</td></tr>))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" onClick={reset} disabled={stage === "importing"}>Choose another file</Button>
                  {problems.length ? <Button type="button" variant="ghost" onClick={() => download("gpl-import-problems.csv", errorsCsv(results))}><Download className="h-4 w-4" aria-hidden />Problems (CSV)</Button> : null}
                </div>
                {stage === "done" ? <Button onClick={() => setOpen(false)}>Done</Button> : <Button onClick={() => void doImport()} disabled={stage === "importing" || ready === 0}>{stage === "importing" ? `Importing… ${progress}%` : ready ? `Import ${ready} player${ready === 1 ? "" : "s"}` : "Nothing to import"}</Button>}
              </div>
              {ready > 0 && problems.length > 0 && stage === "preview" ? <p className="text-xs text-chalk-mute">Rows that need fixing are left out. Fix them in your file and import it again: players who were imported are recognised and skipped.</p> : null}
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
