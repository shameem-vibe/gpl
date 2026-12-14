/**
 * Google Analytics 4 event rules. Pure and framework-free so they can be tested.
 *
 * Privacy: events carry labels and ids of public things only (page type, button label, match id). Anything that looks like a
 * phone number or an email address is removed before sending, and form field values are never sent.
 */
export const GA_ID_PATTERN = /^G-[A-Z0-9]{4,14}$/;
export const isValidGaId = (v: string | undefined | null): v is string => typeof v === "string" && GA_ID_PATTERN.test(v);

/** Only these event names can ever be sent. A typo or an attribute edited in the browser cannot create new ones. */
export const EVENT_NAMES = [
  "page_view",
  "view_home", "view_fixtures", "view_match", "view_live", "view_teams", "view_team", "view_players", "view_player", "view_stats",
  "view_auction", "view_news", "view_news_article", "view_videos", "view_registration", "view_track_application", "view_seasons", "view_tournament",
  "button_click", "nav_click", "footer_click", "outbound_click", "cta_click",
  "registration_start", "registration_submit", "registration_success", "registration_error",
  "track_application", "video_play", "filter_apply", "match_tab", "stats_filter",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];
const NAMES = new Set<string>(EVENT_NAMES);
export const isEventName = (v: unknown): v is EventName => typeof v === "string" && NAMES.has(v);

export type EventParams = Record<string, string | number | boolean>;

const PARAM_KEY = /^[a-z][a-z0-9_]{0,39}$/;
const LOOKS_PRIVATE = /(\+?\d[\d\s-]{8,}\d)|([^\s@]+@[^\s@]+\.[^\s@]+)/;

/** Keeps short, simple values; drops invalid keys, long text, phone-number-like and email-like values. */
export function cleanParams(p: Record<string, unknown> | undefined): EventParams {
  const out: EventParams = {};
  if (!p) return out;
  for (const [k, v] of Object.entries(p)) {
    if (!PARAM_KEY.test(k) || Object.keys(out).length >= 15) continue;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "string") {
      const t = v.replace(/\s+/g, " ").trim().slice(0, 100);
      if (t && !LOOKS_PRIVATE.test(t)) out[k] = t;
    }
  }
  return out;
}

export interface PageInfo { pageType: string; event: EventName | null; params: EventParams }

/** What kind of public page a path is, and which dedicated "view" event it should also send. Admin paths are never tracked. */
export function pageInfoOf(pathname: string): PageInfo | null {
  const path = pathname.split("?")[0]!.replace(/\/+$/, "") || "/";
  if (path === "/admin" || path.startsWith("/admin/")) return null;
  const seg = path.split("/").filter(Boolean);
  const id = seg[1] ?? "";
  const one = (pageType: string, event: EventName | null, params: EventParams = {}): PageInfo => ({ pageType, event, params });
  switch (seg[0]) {
    case undefined: return one("home", "view_home");
    case "matches": return id ? one("match", "view_match", { match_id: id }) : one("fixtures", "view_fixtures");
    case "live": return one("live", "view_live");
    case "teams": return id ? one("team", "view_team", { team_id: id }) : one("teams", "view_teams");
    case "players": return id ? one("player", "view_player", { player_id: id }) : one("players", "view_players");
    case "stats": return one("stats", "view_stats");
    case "auction": return one("auction", "view_auction");
    case "news": return id ? one("news_article", "view_news_article", { news_id: id }) : one("news", "view_news");
    case "videos": return one(id ? "video" : "videos", "view_videos");
    case "register-player": return one("registration", "view_registration");
    case "track-application": return one("track_application", "view_track_application");
    case "seasons": return one("season", "view_seasons");
    case "tournaments": return one("tournament", "view_tournament", id ? { tournament_id: id } : {});
    default: return one(seg[0] ?? "other", null);
  }
}
