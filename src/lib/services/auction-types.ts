import type { AuctionCategory } from "@/types/auction";
export interface AddPlayersInput { playerIds: string[]; category?: AuctionCategory | undefined; basePrice?: number | undefined }
