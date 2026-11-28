import type { AuctionSummary, MatchSummary, NewsItem, Sponsor, VideoItem } from "@/types/domain";
import type { PlayerPublicProfile, PublicTeam } from "@/types/league";
import * as dev from "@/data/dev-data";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { SEASON_STATUS_LABELS } from "@/lib/constants/league";
import { getCurrentPublicSeason, getPublicSeasonTeams, listPublicPlayers } from "@/lib/repositories/public-league";

export interface HomeSeason { id: string | null; name: string; year: number; status: string; teams: number; players: number | null; matches: number | null }

/** Which sections still show development data. Each flips to false when its phase ships. */
export interface SampleFlags { season: boolean; teams: boolean; players: boolean; matches: boolean; auction: boolean; videos: boolean; news: boolean; sponsors: boolean }

export interface HomeData {
  sample: SampleFlags;
  /** true while any section is development data (drives the hero scoreboard badge) */
  isSample: boolean;
  season: HomeSeason | null;
  live: MatchSummary | null;
  upcoming: MatchSummary[];
  results: MatchSummary[];
  teams: PublicTeam[];
  players: PlayerPublicProfile[];
  auction: AuctionSummary | null;
  videos: VideoItem[];
  news: NewsItem[];
  sponsors: Sponsor[];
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
  const sample: SampleFlags = { season: !real, teams: !real, players: !real, matches: true, auction: true, videos: true, news: true, sponsors: true };
  return {
    sample, isSample: true, season,
    live: dev.sampleLiveMatch, upcoming: dev.sampleUpcoming, results: dev.sampleResults,
    teams, players,
    auction: dev.sampleAuction, videos: dev.sampleVideos, news: dev.sampleNews, sponsors: dev.sampleSponsors,
  };
}
