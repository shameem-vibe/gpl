/** Tag for every cached public league read. Mutation routes call revalidateTag(LEAGUE_TAG). */
export const LEAGUE_TAG = "league";
export const PUBLIC_REVALIDATE_SECONDS = 60;
/** Tag for cached public editorial content (news, videos, sponsors, streams). */
export const CONTENT_TAG = "content";
