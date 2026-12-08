import "server-only";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb } from "@/lib/firebase/admin";
import { findMatchesBatch } from "@/lib/repositories/player-matching";
import { validatePlayerRow, type PlayerField, type PlayerImportRow } from "@/lib/import/players";
import { createPlayer } from "@/lib/services/players";
import { actorOf, auditIn } from "@/lib/services/shared";

/** Rows per request. Each created player is its own transaction, so this keeps one request well inside the serverless time limit. */
export const IMPORT_BATCH_SIZE = 25;

export type ImportRowStatus = "ready" | "created" | "invalid" | "duplicate" | "failed";
export interface ImportRowResult {
  line: number; name: string; status: ImportRowStatus;
  errors: string[]; warnings: string[];
  /** The existing player this row duplicates, or a player sharing the mobile number. */
  matchedPlayer?: { playerId: string; name: string; village: string };
  playerId?: string;
}
export interface ImportSummary { rows: ImportRowResult[]; counts: Record<ImportRowStatus, number>; dryRun: boolean }

const digits = (v: string | undefined) => (v ?? "").replace(/[\s()-]/g, "");

/**
 * Validates every row again on the server (the browser's preview is never trusted), looks for people who already exist or
 * appear twice in the file, and (unless `dryRun`) creates the new players one by one through the same `createPlayer` service as the
 * "Add player" form, so each gets the same audit entry and private-profile split. A failure on one row never stops the others.
 */
export async function importPlayers(actor: AdminUser, rows: PlayerImportRow[], opts: { dryRun: boolean }): Promise<ImportSummary> {
  if (rows.length === 0) throw new HttpError(400, "There are no rows to import.");
  if (rows.length > IMPORT_BATCH_SIZE) throw new HttpError(400, `Send at most ${IMPORT_BATCH_SIZE} rows at a time.`);

  const results: ImportRowResult[] = rows.map((r) => ({ line: r.line, name: r.values.fullName ?? "", status: "ready", errors: [], warnings: [] }));
  const checks = rows.map((r) => validatePlayerRow(r.values));
  const valid: number[] = [];
  checks.forEach((c, i) => { const res = results[i]!; if (c.ok) { res.warnings.push(...c.warnings); valid.push(i); } else { res.status = "invalid"; res.errors.push(...c.errors); } });

  // People who already exist (same rules as approving a registration: name + date of birth, or phone + date of birth).
  const found = await findMatchesBatch(valid.map((i) => { const d = (checks[i] as { ok: true; data: { fullName: string; dateOfBirth: string; phoneNumber: string } }).data; return { fullName: d.fullName, dateOfBirth: d.dateOfBirth, phoneNumber: d.phoneNumber }; }));
  valid.forEach((i, k) => {
    const res = results[i]!, m = found[k]!;
    // Same name AND same mobile number is also treated as the same person (a typo in the date of birth must not create a twin).
    const same = m.matches.find((x) => x.strength === "strong") ?? m.matches.find((x) => x.reasons.includes("Same name") && x.reasons.includes("Same mobile number"));
    if (same) { res.status = "duplicate"; res.matchedPlayer = { playerId: same.playerId, name: same.fullName, village: same.village }; res.errors.push(`Already in the player list as ${same.fullName} (${same.village}). Skipped.`); return; }
    const phone = m.matches.find((x) => x.reasons.includes("Same mobile number"));
    if (phone) { res.matchedPlayer = { playerId: phone.playerId, name: phone.fullName, village: phone.village }; res.warnings.push(`Shares a mobile number with ${phone.fullName} (${phone.village}). Imported anyway.`); }
  });

  // The same person twice in one file.
  const seen = new Map<string, number>();
  valid.forEach((i) => {
    const res = results[i]!;
    if (res.status !== "ready") return;
    const d = (checks[i] as { ok: true; data: { fullName: string; dateOfBirth: string; phoneNumber: string } }).data;
    const key = `${d.fullName.toLowerCase()}|${d.dateOfBirth}`, phoneKey = `p|${digits(d.phoneNumber)}|${d.fullName.toLowerCase()}`;
    const first = seen.get(key) ?? seen.get(phoneKey);
    if (first !== undefined) { res.status = "duplicate"; res.errors.push(`Appears twice in this file (also on row ${rows[first]!.line}). Skipped.`); return; }
    seen.set(key, i); seen.set(phoneKey, i);
  });

  if (!opts.dryRun) {
    for (const i of valid) {
      const res = results[i]!;
      if (res.status !== "ready") continue;
      try { res.playerId = (await createPlayer(actor, (checks[i] as { ok: true; data: Parameters<typeof createPlayer>[1] }).data)).id; res.status = "created"; }
      catch (e) { res.status = "failed"; res.errors.push(e instanceof HttpError ? e.message : "Could not be saved. Try this row again."); }
    }
    const created = results.filter((r) => r.status === "created").length;
    if (created) {
      await adminDb().runTransaction(async (tx) => {
        auditIn(tx, { actor: actorOf(actor), action: "player.import", targetType: "player", targetId: results.find((r) => r.playerId)?.playerId ?? "import", summary: `Imported ${created} player(s) from a file (rows ${rows[0]!.line} to ${rows[rows.length - 1]!.line})` });
      });
    }
  }
  const counts: Record<ImportRowStatus, number> = { ready: 0, created: 0, invalid: 0, duplicate: 0, failed: 0 };
  for (const r of results) counts[r.status]++;
  return { rows: results, counts, dryRun: opts.dryRun };
}

export type { PlayerField };
