"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cleanParams, isEventName, pageInfoOf } from "@/lib/analytics/events";
import { trackEvent } from "@/lib/analytics/track";

const textOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60);

/**
 * Page views and clicks for the PUBLIC site only (it is mounted by the public layout, never by the admin panel).
 * - Every page change sends `page_view` plus a dedicated event such as `view_home` or `view_match`.
 * - Clicks are caught by one delegated listener: elements with `data-track="<event>"` send that event; other buttons send
 *   `button_click`; header links `nav_click`; footer links `footer_click`; links to other sites `outbound_click`.
 * - Forms marked `data-track-form` send `filter_apply` with the NAMES of the filters used (never their values).
 * Opt an element out with `data-no-track`.
 */
export function AnalyticsTracker({ gaId }: { gaId: string }) {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  // Analytics is only active while a public page is on screen: leaving for the admin panel switches it off again.
  useEffect(() => {
    const flag = `ga-disable-${gaId}`;
    (window as unknown as Record<string, boolean>)[flag] = false;
    return () => { (window as unknown as Record<string, boolean>)[flag] = true; };
  }, [gaId]);

  useEffect(() => {
    if (last.current === pathname) return; // React strict mode runs effects twice in development
    last.current = pathname;
    const info = pageInfoOf(pathname);
    if (!info) return;
    // Wait a tick so document.title already shows the new page.
    const t = setTimeout(() => {
      trackEvent("page_view", { page_type: info.pageType, page_title: document.title });
      if (info.event) trackEvent(info.event, info.params);
    }, 0);
    return () => clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    const pageType = () => pageInfoOf(window.location.pathname)?.pageType ?? "other";
    function onClick(e: MouseEvent) {
      const target = e.target as Element | null;
      const el = target?.closest?.<HTMLElement>("[data-track], a[href], button, [role='button']");
      if (!el || el.closest("[data-no-track]") || el.closest("[role='tab']")) return;
      const named = el.getAttribute("data-track");
      if (named) { if (isEventName(named)) trackEvent(named, { label: el.getAttribute("data-track-label") ?? textOf(el), page_type: pageType() }); return; }
      if (el instanceof HTMLAnchorElement) {
        let url: URL | null = null;
        try { url = new URL(el.href, window.location.href); } catch { /* ignore */ }
        if (url && url.protocol.startsWith("http") && url.host !== window.location.host) { trackEvent("outbound_click", { link_domain: url.hostname, label: textOf(el), page_type: pageType() }); return; }
        if (el.closest("header nav") || el.closest("header")) { trackEvent("nav_click", { label: textOf(el), page_type: pageType() }); return; }
        if (el.closest("footer")) trackEvent("footer_click", { label: textOf(el), page_type: pageType() });
        return;
      }
      if (el instanceof HTMLButtonElement && el.type !== "submit") trackEvent("button_click", { label: textOf(el), page_type: pageType() });
    }
    function onSubmit(e: SubmitEvent) {
      const form = e.target instanceof HTMLFormElement ? e.target : null;
      const name = form?.getAttribute("data-track-form");
      if (!form || !name) return;
      const used = [...new FormData(form).entries()].filter(([k, v]) => k !== "tab" && typeof v === "string" && v !== "").map(([k]) => k);
      trackEvent("filter_apply", cleanParams({ form: name, filters_used: used.join(",") || "none", page_type: pageType() }));
    }
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => { document.removeEventListener("click", onClick, true); document.removeEventListener("submit", onSubmit, true); };
  }, []);

  return null;
}
