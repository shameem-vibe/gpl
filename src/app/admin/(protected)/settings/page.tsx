import Link from "next/link";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { AccessDenied } from "@/components/admin/access-denied";
import { LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { SettingsForm } from "@/components/admin/settings-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePagePermission } from "@/lib/auth/guard";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/repositories/settings";
import { imageHostAllowlist } from "@/lib/validation/image-url";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

function Status({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  const Icon = ok ? CheckCircle2 : CircleDashed;
  return <li className="flex items-start gap-3"><Icon className={`mt-0.5 h-5 w-5 shrink-0 ${ok ? "text-win" : "text-chalk-mute"}`} aria-hidden /><span><span className="font-medium">{label}</span><span className="block text-sm text-chalk-mute">{detail}</span></span></li>;
}

export default async function SettingsPage() {
  const { user, allowed } = await requirePagePermission("settings:manage");
  if (!allowed) return <AccessDenied />;
  const settings = user.preview ? null : await load(() => getSiteSettings());
  const hosts = imageHostAllowlist();
  return (
    <div className="mx-auto max-w-4xl">
      <PageTitle title="Settings" description="Website details, social links, the announcement banner and a quick health check." />
      <div className="mt-6 space-y-6">
        {settings === null ? <LoadError preview={user.preview} /> : <SettingsForm initial={settings} />}
        <Card>
          <CardHeader><CardTitle>System status</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-3">
              <Status ok={isAdminConfigured()} label="Firebase (server)" detail={isAdminConfigured() ? "The server can read and write Firestore." : "Not configured: the public site shows sample data."} />
              <Status ok={Boolean(process.env.NEXT_PUBLIC_SITE_URL)} label="Site address" detail={process.env.NEXT_PUBLIC_SITE_URL ? "NEXT_PUBLIC_SITE_URL is set (used in links and the sitemap)." : "NEXT_PUBLIC_SITE_URL is not set. Set it in Vercel so shared links and the sitemap use your real address."} />
              <Status ok={hosts !== null} label="Image host allow-list" detail={hosts ? `Images may only come from: ${hosts.join(", ")}.` : "Any https image host is accepted. Set NEXT_PUBLIC_IMAGE_HOSTS to restrict it."} />
            </ul>
            <p className="mt-5 text-sm text-chalk-mute">The current season is changed on the <Link href="/admin/seasons" className="text-gold hover:underline">Seasons</Link> page. Staff accounts and roles are on the <Link href="/admin/users" className="text-gold hover:underline">Users and Roles</Link> page.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
