import { z } from "zod";

/**
 * Images are referenced by URL (no file uploads: the project has no Firebase Storage). This module is the single place
 * that decides whether a URL is acceptable. It is pure, so the browser form and the server run the exact same checks.
 *
 * Accepted: https only, at most 500 characters, a real host name (contains a dot), no user:password, default port.
 * Refused: http, data:, javascript:, blob:, file:, localhost, IP addresses (so a link cannot make an administrator's
 * browser probe an internal address), *.local / *.internal, and, when NEXT_PUBLIC_IMAGE_HOSTS is set, any other host.
 *
 * What it can NOT do: check that the URL really is an image, or that it will not change later. The picture stays on
 * somebody else's server, and the owner of that server decides what it shows (see docs/SECURITY.md).
 */
export const IMAGE_URL_MAX = 500;

/** NEXT_PUBLIC_IMAGE_HOSTS="res.cloudinary.com,i.imgur.com" -> ["res.cloudinary.com","i.imgur.com"]; empty -> null (any https host). */
export function imageHostAllowlist(raw: string | undefined = process.env.NEXT_PUBLIC_IMAGE_HOSTS): string[] | null {
  const list = (raw ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  return list.length ? list : null;
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Returns a user-facing problem, or null when the URL is acceptable. */
export function imageUrlProblem(raw: string, allowed: string[] | null = imageHostAllowlist()): string | null {
  const value = raw.trim();
  if (value.length > IMAGE_URL_MAX) return `The image link is too long (at most ${IMAGE_URL_MAX} characters).`;
  let url: URL;
  try { url = new URL(value); } catch { return "Enter a full image link starting with https://"; }
  if (url.protocol !== "https:") return "The image link must start with https://";
  if (url.username || url.password) return "The image link must not contain a user name or password.";
  if (url.port) return "The image link must use the standard secure port.";
  const host = url.hostname.toLowerCase();
  if (host.includes(":") || host.startsWith("[") || IPV4.test(host)) return "Use a web address with a domain name, not an IP address.";
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return "That image address is not allowed.";
  if (allowed && !allowed.some((h) => host === h || host.endsWith(`.${h}`))) return `Images can only come from: ${allowed.join(", ")}.`;
  return null;
}

export const isSafeImageUrl = (u: string | null | undefined): u is string => typeof u === "string" && u !== "" && imageUrlProblem(u) === null;

/** Optional image URL for forms and APIs: "" and missing both mean "no image" (null). */
export const optionalImageUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.string({ invalid_type_error: "Enter an image link." }).trim().nullable().superRefine((v, ctx) => {
    if (v === null) return;
    const problem = imageUrlProblem(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
);
