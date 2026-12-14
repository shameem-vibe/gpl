import Script from "next/script";
import { AnalyticsTracker } from "@/components/analytics/analytics-tracker";
import { isValidGaId } from "@/lib/analytics/events";

/**
 * Loads Google Analytics 4 when NEXT_PUBLIC_GA_ID is set (for example G-ABC123XYZ). Without it nothing is loaded. It is
 * rendered by the public layout only, so the admin panel never loads or reports to analytics. Page views are sent by
 * AnalyticsTracker (so `send_page_view` is off here), and IP addresses are anonymised.
 */
export function GoogleAnalytics() {
  const id = process.env.NEXT_PUBLIC_GA_ID?.trim(); // a stray space pasted into the dashboard must not silently switch analytics off
  if (!isValidGaId(id)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      <Script id="ga-init" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${id}',{send_page_view:false,anonymize_ip:true});`}</Script>
      <AnalyticsTracker gaId={id} />
    </>
  );
}
