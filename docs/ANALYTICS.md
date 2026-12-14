# Google Analytics (GA4)

Analytics is **optional** and **public-site only**. The admin panel never loads it and never reports to it.

## Turn it on
1. In Google Analytics create a GA4 property and a Web data stream. Copy the Measurement ID (looks like `G-ABC123XYZ`).
2. In Vercel add the environment variable `NEXT_PUBLIC_GA_ID` with that value, then redeploy.
3. Leave it empty (or unset) to keep analytics off. With no ID the page loads nothing and the Content-Security-Policy stays strict (it is only widened for Google when the ID is set).

## What is tracked
| Event | When |
| --- | --- |
| `page_view` | every public page change (with `page_type`, `page_title`) |
| `view_home`, `view_fixtures`, `view_match`, `view_live`, `view_teams`, `view_team`, `view_players`, `view_player`, `view_stats`, `view_auction`, `view_news`, `view_news_article`, `view_videos`, `view_registration`, `view_track_application`, `view_seasons`, `view_tournament` | a dedicated event for each kind of page (ids such as `match_id` are public ids) |
| `button_click` | any button (not form submit buttons, not tabs); `label` = the button text |
| `cta_click` | the main call-to-action links (hero, header, home banner) |
| `nav_click`, `footer_click`, `outbound_click` | header links, footer links, links to other sites |
| `registration_start`, `registration_submit`, `registration_success`, `registration_error` | player registration form (error has `reason`: validation, server or network) |
| `track_application` | application status lookup (`result` only, never the reference or phone) |
| `video_play` | a video opened in the modal |
| `match_tab` | tab changed on the match page |
| `filter_apply`, `stats_filter` | Fixtures filter submitted (names of the filters used, not their values); Stats season or tournament chosen |

Add a new tracked button or link without code: `data-track="cta_click" data-track-label="my_label"`. The event name must be in the allow-list in `src/lib/analytics/events.ts`. Add `data-no-track` to opt an element out.

## Privacy
- Form values, names, phone numbers and emails are never sent. Parameter values that look like a phone number or an email are removed before sending, and text is cut to 100 characters.
- IP addresses are anonymised (`anonymize_ip`), and visitors with the browser "Do Not Track" setting are not tracked.
- Navigating from the public site to the admin panel switches tracking off again.
- If you want a cookie consent banner (for visitors from the EU, for example), it should call `gtag('consent', ...)` before the first event; it is not included because the site is a local Bangladesh league.

## Checking it works
Open the site, then in Google Analytics open Reports > Realtime (or Admin > DebugView). You should see `page_view` and the `view_*` events as you browse. Ad blockers hide analytics from the person using them, so test in a clean browser profile.
