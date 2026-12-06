import type { AuctionCategory, AuctionRunStatus, BidStatus, LotStatus } from "@/types/auction";

export const AUCTION_RUN_LABELS: Record<AuctionRunStatus, string> = {
  draft: "Draft", scheduled: "Scheduled", ready: "Ready", live: "Live", paused: "Paused", completed: "Completed", cancelled: "Cancelled",
};
export const LOT_STATUS_LABELS: Record<LotStatus, string> = {
  pending: "Pending", on_auction: "On auction", sold: "Sold", unsold: "Unsold", withdrawn: "Withdrawn", unavailable: "Unavailable",
};
export const CATEGORY_LABELS: Record<AuctionCategory, string> = {
  batsman: "Batsman", bowler: "Bowler", all_rounder: "All-rounder", wicketkeeper: "Wicketkeeper", special: "Special",
};
export const BID_STATUS_LABELS: Record<BidStatus, string> = { accepted: "Leading", outbid: "Outbid", won: "Won", void: "Voided" };
