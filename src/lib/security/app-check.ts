import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { verifyAppCheckToken } from "@/lib/firebase/admin";

export const APPCHECK_HEADER = "x-firebase-appcheck";

/**
 * Enforcement is explicit: set REGISTRATION_REQUIRE_APPCHECK=true once the reCAPTCHA v3 site key is configured and the
 * client sends tokens. Off by default so a half-configured site is not locked out; the SECURITY doc says to turn it on.
 */
export const appCheckRequired = () => process.env.REGISTRATION_REQUIRE_APPCHECK === "true";

export async function enforceAppCheck(req: Request): Promise<void> {
  if (!appCheckRequired()) return;
  const token = req.headers.get(APPCHECK_HEADER);
  if (!token) throw new HttpError(403, "We could not verify your browser. Reload the page and try again.");
  try {
    await verifyAppCheckToken(token);
  } catch {
    throw new HttpError(403, "We could not verify your browser. Reload the page and try again.");
  }
}
