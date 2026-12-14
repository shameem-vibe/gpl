import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getAppCheck } from "firebase-admin/app-check";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { normalizePrivateKey } from "@/lib/firebase/private-key";

/** Server-only Admin SDK. Credentials come from Vercel env vars and never reach the browser bundle. */
export function isAdminConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_ADMIN_PROJECT_ID && process.env.FIREBASE_ADMIN_CLIENT_EMAIL && process.env.FIREBASE_ADMIN_PRIVATE_KEY,
  );
}

function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  if (!isAdminConfigured()) throw new Error("Firebase Admin is not configured. See docs/SETUP.md.");
  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: normalizePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY),
    }),
  });
}
export const adminAuth = () => getAuth(getAdminApp());
export const adminDb = () => getFirestore(getAdminApp());
/** Trusted server clock. Use for every createdAt/updatedAt so clients can never forge timestamps. */
export const serverTimestamp = () => FieldValue.serverTimestamp();
export type ServerValue = ReturnType<typeof serverTimestamp>;

/** Verifies a Firebase App Check token from the browser. Throws when the token is missing, expired or forged. */
export async function verifyAppCheckToken(token: string): Promise<void> {
  await getAppCheck(getAdminApp()).verifyToken(token);
}

/** Types for services, which may not import firebase-admin directly (see .eslintrc.json). */
export type { CollectionReference, Transaction } from "firebase-admin/firestore";
