/**
 * TEMPORARY DEVELOPMENT DATA. NOT REAL GPL INFORMATION.
 * Every section that renders this must show the "Sample data" badge.
 * Matches, news, videos and sponsors are real as of Phase 5; only the auction summary remains sample (Phase 6).
 */
import type { AuctionSummary, TeamSummary } from "@/types/domain";

export interface SamplePlayer { id: string; name: string; role: "batsman" | "bowler" | "all_rounder" | "wicketkeeper"; teamId: string }

export const sampleTeams: TeamSummary[] = [
  { id: "t1", name: "Sample Team A", shortName: "STA", color: "#D4A93C" },
  { id: "t2", name: "Sample Team B", shortName: "STB", color: "#E5484D" },
  { id: "t3", name: "Sample Team C", shortName: "STC", color: "#4DA3FF" },
  { id: "t4", name: "Sample Team D", shortName: "STD", color: "#3DDC84" },
];

export const sampleSeason = {
  name: "GPL Season 1", year: 2026, status: "Registration open",
  teams: 4, matches: 12, players: 48,
};



export const samplePlayers: SamplePlayer[] = [
  { id: "p1", name: "Sample Player One", role: "batsman", teamId: "t1" },
  { id: "p2", name: "Sample Player Two", role: "bowler", teamId: "t2" },
  { id: "p3", name: "Sample Player Three", role: "all_rounder", teamId: "t3" },
  { id: "p4", name: "Sample Player Four", role: "wicketkeeper", teamId: "t4" },
];

export const sampleAuction: AuctionSummary = { status: "upcoming", startsAt: "2026-11-30T19:00:00+06:00", playersInPool: 48, teams: 4, purseBdt: 100000 };



