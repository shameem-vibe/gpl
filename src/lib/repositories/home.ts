import type { AuctionSummary } from "@/types/domain";
import { getCurrentPublicAuctionId, getPublicAuction } from "@/lib/repositories/auction-views";
import type { PlayerPublicProfile, PublicTeam } from "@/types/league";
import * as dev from "@/data/dev-data";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { SEASON_STATUS_LABELS } from "@/lib/constants/league";
import { getPublicNewsList, getPublicSponsors, getPublicVideoList, type PublicNews, type PublicSponsor, type PublicVideo } from "@/lib/repositories/public-content";
import { getPublicHomeMatches, type MatchWithTeams } from "@/lib/repositories/public-matches";
import { getCurrentPublicSeason, getPublicSeasonTeams, listPublicPlayers } from "@/lib/repositories/public-league";

export interface HomeSeason { id: string | null; name: string; year: number; status: string; teams: number; players: number | null; matches: number | null }

/** Which sections still show development data. Each flips to false when its phase ships. */
export interface SampleFlags { season: boolean; teams: boolean; players: boolean; matches: boolean; auction: boolean; videos: boolean; news: boolean; sponsors: boolean }

export interface HomeData {
  sample: SampleFlags;
  /** true while any section is development data (drives the hero scoreboard badge) */
  isSample: boolean;
  season: HomeSeason | null;
  live: MatchWithTeams | null;
  upcoming: MatchWithTeams[];
  results: MatchWithTeams[];
  teams: PublicTeam[];
  players: PlayerPublicProfile[];
  auction: AuctionSummary | null;
  videos: PublicVideo[];
  news: PublicNews[];
  sponsors: PublicSponsor[];
}

const sampleTeams = (): PublicTeam[] => dev.sampleTeams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName, logoUrl: null, primaryColor: t.color, secondaryColor: "#FFFFFF", description: "", ownerName: "", status: "active" }));
const samplePlayers = (): PlayerPublicProfile[] => dev.samplePlayers.map((p) => ({ id: p.id, fullName: p.name, profileImageUrl: null, village: "Sample village", battingStyle: "right_hand", bowlingStyle: "none", playingRole: p.role, jerseyNumber: null, biography: "", previousExperience: "", status: "active" }));

/**
 * Single seam between the homepage and its data sources.
 * Phase 3: season, teams and players are real Firestore data (cached). Matches, auction, videos, news and sponsors
 * stay sample data (each flagged) until their phases ship. If Firebase Admin is not configured (local dev), everything is sample.
 */
export async function getHomeData(): Promise<HomeData> {
  const real = isAdminConfigured();
  let season: HomeSeason | null = { id: null, ...dev.sampleSeason, year: dev.sampleSeason.year };
  let teams = sampleTeams();
  let players = samplePlayers();
  if (real) {
    const current = await getCurrentPublicSeason();
    const seasonTeams = current ? await getPublicSeasonTeams(current.id) : [];
    season = current ? { id: current.id, name: current.name, year: current.year, status: SEASON_STATUS_LABELS[current.status], teams: seasonTeams.length, players: null, matches: null } : null;
    teams = seasonTeams.map((t) => t.team);
    players = (await listPublicPlayers("", "", "", 6)).players;
  }
  let matches = { live: [] as MatchWithTeams[], upcoming: [] as MatchWithTeams[], results: [] as MatchWithTeams[] };
  if (real) matches = await getPublicHomeMatches();
  let videos: PublicVideo[] = [];
  let news: PublicNews[] = [];
  let sponsors: PublicSponsor[] = [];
  if (real) [videos, news, sponsors] = await Promise.all([getPublicVideoList(3), getPublicNewsList(3), getPublicSponsors()]);
  // Phase 6: the auction banner is real when an auction is public; with no public auction it is simply hidden (never faked).
  let auction: AuctionSummary | null = real ? null : dev.sampleAuction;
  if (real) {
    const pa = await getCurrentPublicAuctionId().then((id) => (id ? getPublicAuction(id) : null)).catch(() => null);
    if (pa && pa.status !== "completed") {
      auction = { status: pa.status === "live" || pa.status === "paused" ? "live" : "upcoming", ...(pa.scheduledAt ? { startsAt: pa.scheduledAt } : {}), playersInPool: pa.stats.total - pa.stats.inactive, teams: pa.teams.length, purseBdt: pa.purseBdt };
    }
  }
  const sample: SampleFlags = { season: !real, teams: !real, players: !real, matches: false, auction: !real, videos: false, news: false, sponsors: false };
  return {
    sample, isSample: sample.season || sample.teams || sample.players || sample.auction, season,
    live: matches.live[0] ?? null, upcoming: matches.upcoming, results: matches.results,
    teams, players,
    auction, videos, news, sponsors,
  };
}
