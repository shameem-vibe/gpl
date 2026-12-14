import { cleanParams, isEventName, type EventName } from "@/lib/analytics/events";

declare global {
  interface Window { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[] }
}

/**
 * Sends one Google Analytics event. Does nothing (and never throws) when analytics is not configured, is switched off for
 * the admin panel, the visitor has "Do Not Track" enabled, or the name is not in the allow-list.
 */
export function trackEvent(name: EventName, params?: Record<string, unknown>): void {
  try {
    if (typeof window === "undefined" || typeof window.gtag !== "function" || !isEventName(name)) return;
    if (typeof navigator !== "undefined" && (navigator.doNotTrack === "1" || (window as unknown as { doNotTrack?: string }).doNotTrack === "1")) return;
    window.gtag("event", name, cleanParams(params));
  } catch { /* analytics must never break the page */ }
}
