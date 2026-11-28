import "server-only";
import type { DocumentReference, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";

export const iso = (t: unknown): string | null =>
  t && typeof (t as Timestamp).toDate === "function" ? (t as Timestamp).toDate().toISOString() : null;

export const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
export const strOrNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
export const intOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
export const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/** Firestore getAll accepts many refs, but keep requests small. Order of results matches `refs`. */
export async function getAllChunked(refs: DocumentReference[], chunk = 100) {
  const out: Awaited<ReturnType<ReturnType<typeof adminDb>["getAll"]>> = [];
  for (let i = 0; i < refs.length; i += chunk) out.push(...(await adminDb().getAll(...refs.slice(i, i + chunk))));
  return out;
}
