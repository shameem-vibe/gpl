"use client";
/** Browser helpers for the admin API. Errors are thrown as Error(message) with the server's safe message. */

/** The server answered with an error. A network failure is NOT an ApiError (fetch throws a TypeError), which lets callers tell "refused" from "unknown". */
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = "ApiError"; }
}

export async function apiRequest<T = unknown>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), ...(method === "GET" ? { cache: "no-store" as const } : {}) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status);
  return data;
}
