import { AccessDenied } from "@/components/admin/access-denied";
import { ContentFormDialog, ContentToggle, type MatchOption } from "@/components/admin/content/content-controls";
import { LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CONTENT_CONFIG } from "@/domain/content-rules";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { listContent } from "@/lib/repositories/content";
import { listMatchOptions } from "@/lib/repositories/match-admin";
import { formatDate } from "@/lib/utils/format";
import type { ContentKind, NewsArticle, SponsorEntry, StreamLink, VideoEntry } from "@/types/content";

const DESCRIPTIONS: Record<ContentKind, string> = {
  news: "Announcements for fans. Drafts are only visible to staff.",
  videos: "Highlights and replays, embedded from YouTube.",
  sponsors: "Sponsors and partners shown on the home page.",
  streams: "YouTube live-stream links. A stream shows on its match page while it is switched on.",
};

/** Shared server page for the four content kinds. Each route file is two lines around this. */
export async function ContentAdminPage({ kind }: { kind: ContentKind }) {
  const cfg = CONTENT_CONFIG[kind];
  const { user, allowed } = await requirePagePermission(cfg.permission === "content:manage" || cfg.permission === "sponsors:manage" || cfg.permission === "streams:manage" ? cfg.permission : "content:manage");
  if (!allowed) return <AccessDenied />;
  const items = user.preview ? null : await load(() => listContent(kind));
  const canWrite = can(user.role, cfg.permission);
  const matches: MatchOption[] = user.preview || (kind !== "videos" && kind !== "streams") ? [] : ((await load(() => listMatchOptions())) ?? []);
  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle title={cfg.label} description={DESCRIPTIONS[kind]} actions={canWrite && items ? <ContentFormDialog kind={kind} matches={matches} /> : null} />
      <Card className="mt-6">
        {items === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : items.length === 0 ? <p className="p-8 text-center text-chalk-mute">Nothing here yet.</p> : (
          <Table>
            <THead><tr><TH>{kind === "sponsors" ? "Sponsor" : "Title"}</TH><TH className="hidden md:table-cell">Details</TH><TH>Status</TH>{canWrite ? <TH><span className="sr-only">Actions</span></TH> : null}</tr></THead>
            <TBody>
              {items.map((i) => {
                const a = i as NewsArticle & VideoEntry & SponsorEntry & StreamLink;
                const live = kind === "streams" ? a.isLive : a.status === "published";
                const detail = kind === "news" ? `${a.category}${a.publishedAt ? ` · ${formatDate(a.publishedAt)}` : ""}` : kind === "videos" ? `youtube.com/watch?v=${a.youtubeId}` : kind === "sponsors" ? `${a.tier} · order ${a.displayOrder}` : `youtube.com/watch?v=${a.youtubeId}${a.matchId ? ` · match ${a.matchId}` : ""}`;
                return (
                  <TR key={a.id}>
                    <TD className="font-medium">{kind === "sponsors" ? a.name : a.title}</TD>
                    <TD className="hidden break-all text-chalk-mute md:table-cell">{detail}</TD>
                    <TD><Badge variant={live ? (kind === "streams" ? "live" : "win") : "neutral"}>{kind === "streams" ? (live ? "Live" : "Hidden") : live ? "Published" : "Draft"}</Badge></TD>
                    {canWrite ? <TD className="whitespace-nowrap text-right"><ContentToggle kind={kind} item={a} /><ContentFormDialog kind={kind} item={a} matches={matches} /></TD> : null}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
