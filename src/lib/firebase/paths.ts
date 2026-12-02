/** Central Firestore path builders. Repositories use these so collection names are never hardcoded twice. */
export const paths = {
  users: "users",
  seasons: "seasons",
  season: (sid: string) => `seasons/${sid}`,
  matches: (sid: string) => `seasons/${sid}/matches`,
  match: (sid: string, mid: string) => `seasons/${sid}/matches/${mid}`,
  balls: (sid: string, mid: string) => `seasons/${sid}/matches/${mid}/balls`,
  auctions: (sid: string) => `seasons/${sid}/auctions`,
  lots: (sid: string, aid: string) => `seasons/${sid}/auctions/${aid}/lots`,
  tournaments: "tournaments",
  teams: "teams",
  players: "players",
  /** players/{pid}/private/profile: phone, email, address, date of birth. Server-only. */
  playerPrivate: (pid: string) => `players/${pid}/private`,
  /** Season participation. Document ids are `${seasonId}_${teamId}` / `${seasonId}_${playerId}`. */
  /** Phase 4. All server-only. Ids are random (never guessable). */
  registrations: "registrations",
  registrationHistory: (id: string) => `registrations/${id}/history`,
  registrationNotes: (id: string) => `registrations/${id}/notes`,
  /** `{reference}` -> registration id. Doubles as the uniqueness guarantee for references. */
  registrationRefs: "registrationRefs",
  /** HMAC(season|phone|dob) -> registration id. One live application per person per season. */
  registrationKeys: "registrationKeys",
  /** Durable fixed-window rate-limit counters (enable a Firestore TTL policy on `expiresAt`). */
  rateLimits: "rateLimits",
  seasonTeams: "seasonTeams",
  seasonPlayers: "seasonPlayers",
  /** Append-only squad movement log for one season participation. */
  seasonPlayerHistory: (id: string) => `seasonPlayers/${id}/history`,
  news: "news",
  videos: "videos",
  sponsors: "sponsors",
  streams: "streams",
  pages: "pages",
  settings: "settings",
  auditLogs: "auditLogs",
} as const;
