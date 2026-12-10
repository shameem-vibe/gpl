import type { AuctionCategory } from "@/types/auction";
export interface AddPlayersInput { playerIds: string[]; category?: AuctionCategory | undefined; priceCategoryId?: string | undefined; basePrice?: number | undefined }
