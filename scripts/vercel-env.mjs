#!/usr/bin/env node
/**
 * Prints the three FIREBASE_ADMIN_* lines for Vercel from the service-account JSON you downloaded from Firebase
 * (Project settings > Service accounts > Generate new private key):
 *
 *     npm run vercel:env -- ~/Downloads/gpl-web-b84b0-firebase-adminsdk-xxxx.json
 *
 * The private key is written on ONE line with \n escapes, which is the form Vercel (and this project) expects. The output is
 * only printed on screen: nothing is saved. Paste it into Vercel > Settings > Environment Variables, then delete the JSON file.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** @param {{ project_id?: string; client_email?: string; private_key?: string }} json */
export function formatServiceAccount(json) {
  const problems = [];
  if (!json || typeof json !== "object") throw new Error("This is not a service-account JSON file.");
  if (!json.project_id) problems.push("project_id");
  if (!json.client_email) problems.push("client_email");
  if (!json.private_key || !/BEGIN PRIVATE KEY/.test(json.private_key)) problems.push("private_key");
  if (problems.length) throw new Error(`The file is missing: ${problems.join(", ")}. Download a fresh key from Firebase > Project settings > Service accounts.`);
  const key = json.private_key.trim().replace(/\r?\n/g, "\\n");
  return [`FIREBASE_ADMIN_PROJECT_ID=${json.project_id}`, `FIREBASE_ADMIN_CLIENT_EMAIL=${json.client_email}`, `FIREBASE_ADMIN_PRIVATE_KEY=${key}`].join("\n");
}

function main() {
  const file = process.argv[2];
  if (!file) { console.error("Usage: npm run vercel:env -- path/to/service-account.json"); process.exit(1); }
  try { console.log(formatServiceAccount(JSON.parse(readFileSync(file, "utf8")))); }
  catch (e) { console.error(`Error: ${e instanceof Error ? e.message : e}`); process.exit(1); }
  console.error("\nCopy the three lines above into Vercel, then delete the JSON file from your computer. Never commit it.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
