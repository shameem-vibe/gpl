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
