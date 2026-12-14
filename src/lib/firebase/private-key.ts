/**
 * Turns the FIREBASE_ADMIN_PRIVATE_KEY environment variable into a real PEM key. Hosting dashboards store it in different
 * ways: one line with literal "\n" escapes, real line breaks, or wrapped in quotes by mistake. All three work.
 */
export function normalizePrivateKey(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  let v = value.trim();
  if (v.length > 1 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) v = v.slice(1, -1);
  return v.replace(/\\n/g, "\n");
}
