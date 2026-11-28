# Firestore schema (v2, Phase 3)

Dates are Firestore Timestamps in the database and ISO strings at the app boundary. Money is integer BDT.

| Path | Key fields | Public read |
|---|---|---|
| `users/{uid}` | email, displayName, role, active, createdAt, createdBy, updatedAt, updatedBy, lastLoginAt. Staff only; the doc id equals the Firebase Auth uid. | own doc only (writes: server only) |
| `seasons/{sid}` | see **League model** below | yes |
| `seasons/{sid}/matches/{mid}` | stage, venue, startsAt, teamAId, teamBId, status, tossWinnerId, `liveState{innings,runs,wickets,legalBalls,strikerId,bowlerId,target}`, result | yes |
| `.../matches/{mid}/balls/{ballId}` | innings, seq, over, ball, batterId, bowlerId, runsOffBat, extras{type,runs}, wicket{type,playerOutId}, commentary, idempotencyKey. Append-only. | yes |
| `.../matches/{mid}/private/state` | scorer working state | no |
| `seasons/{sid}/registrations/{rid}` | player details incl. phone, status, reviewedBy | no (server only) |
| `seasons/{sid}/auctions/{aid}` | status, startsAt, basePrice, purse, squadMax, currentLotId | yes |
| `.../auctions/{aid}/lots/{lotId}` | playerId, basePrice, currentBid, leadingTeamId, status (open/sold/unsold), version | yes |
| `.../lots/{lotId}/bids/{bidId}` | teamId, amount, createdAt, by. Immutable. | yes |
| `.../auctions/{aid}/purses/{teamId}` | total, spent, remaining. Transaction-only writes. | yes |
| `teams/{tid}` | permanent team identity, see below | yes |
| `players/{pid}` | public-safe profile fields only, see below | active and retired only |
| `players/{pid}/private/profile` | phoneNumber, email, address, dateOfBirth | no (server only) |
| `tournaments/{tid}` | see below | not drafts |
| `seasonTeams/{sid_tid}` | season participation of a team | yes |
| `seasonPlayers/{sid_pid}` (+ `history/{id}`) | season participation of a player, squad movement log | no (server only) |
| `settings/currentSeason` | `{seasonId}` lock document for set-current transactions | no |
| `news`, `videos`, `pages` | title, body/youtubeId, status draft/published, publishedAt | published only |
| `sponsors` | name, tier, logo, url, order | yes |
| `streams/{id}` | youtubeId, matchId, isLive | yes |
| `settings/public`, `settings/private` | split so private values cannot leak | public only |
| `auditLogs/{id}` | actorUid, actorEmail, actorRole, action, targetType, targetId, summary, changes{field:{from,to}}, createdAt (server timestamp). Append-only. | super admin |

## Indexes
See `firebase/firestore.indexes.json` (status+startsAt for fixtures, status+publishedAt for news/videos, innings+seq for balls, actorUid+createdAt for audit logs filtered by administrator, and for players: status+nameLower, playingRole+nameLower, status+playingRole+nameLower for the filtered, name-prefix-searchable, paginated player lists). Every other league query is equality-only or on a bounded collection and needs no composite index. After deploying, wait for the indexes to finish building (Firebase console -> Firestore -> Indexes) before using filtered player lists.

## Migrations
Add a `schemaVersion` field to documents whose shape changes; migrate with a one-off Admin SDK script and document it here.

## Auth identity (not in Firestore)
Firebase Auth holds credentials (hashed by Firebase; no password is ever stored by this app). The role is a signed **custom claim** `{ role }` on the Auth user, mirrored in `users/{uid}.role`. Login succeeds only when the claim and the Firestore record agree and `active` is true. The `disabled` flag on the Auth user mirrors `active == false`.

## Audit actions
`season.create/update/activate/complete/archive/set_current`, `tournament.create/update/status_change/teams_update`, `team.create/update/status_change/season_register/season_update/season_withdraw`, `player.create/update/status_change/season_enroll/season_update`, `squad.add/remove/transfer/captain_change`, `image.upload/remove` (Phase 3). Phase 2: `auth.login`, `auth.login_denied`, `auth.logout`, `user.create`, `user.update`, `user.role_change`, `user.deactivate`, `user.reactivate`, `user.reset_link_issued`. `changes` never contains passwords, tokens or links.

## Migration note
Phase 1 documented the audit timestamp as `at`; Phase 2 uses `createdAt`. No audit data existed before Phase 2, so no migration is needed.

## League model (Phase 3)

**Principle: permanent identity is separate from season participation.** `teams` and `players` never contain season-specific facts. Everything that can differ per season lives in `seasonTeams` / `seasonPlayers`, whose document ids are deterministic (`{seasonId}_{teamId}`, `{seasonId}_{playerId}`). Registering the same team or player twice in a season therefore hits the same document and is rejected, and the same team or player can take part in any number of seasons with different owners, captains, squads and jerseys.

Conventions:
- The Firestore document id is the spec's `seasonId` / `tournamentId` / `teamId` / `playerId`. It is a URL slug (e.g. `gpl-season-1`, `red-hawks`; players get a random suffix because names collide) and is immutable. Field names drop the redundant entity prefix (`name`, not `seasonName`; `year`, not `seasonYear`).
- Calendar dates (season dates, registration dates, date of birth) are `YYYY-MM-DD` strings in Bangladesh time. They sort correctly as text and have no timezone ambiguity. `createdAt`/`updatedAt` are server Timestamps.
- Nothing in this model is ever deleted by the application. Teams and players are deactivated, seasons are archived, teams withdraw, players withdraw.
- Every document carries `schemaVersion: 1`, `createdBy`/`updatedBy` (admin uid, no email) and server timestamps. `*Path` fields (`logoPath`, `bannerPath`, `profileImagePath`) hold the Storage object path so replaced images can be deleted; they are never returned to the public site.

### `seasons/{sid}`
`name`, `year`, `description`, `logoUrl`, `logoPath`, `bannerUrl`, `bannerPath`, `startDate`, `endDate`, `registrationStartDate`, `registrationEndDate`, `status` (`upcoming` | `active` | `completed` | `archived`), `isCurrent`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`.
- Lifecycle is forward-only: upcoming -> active -> completed -> archived.
- Exactly one `isCurrent: true`. Setting a new current season clears the old flag in the same transaction. `settings/currentSeason` is read and written by that transaction so two simultaneous requests conflict even when no season is current yet. An archived season cannot be current; archiving the current season releases the flag.
- Completed and archived seasons are locked: no team registration, squad, captain, player-participation or tournament changes. Descriptive details (name, description, images, dates) stay editable until archived.

### `tournaments/{tid}`
`seasonId`, `name`, `description`, `logoUrl`, `logoPath`, `format` (`round_robin` | `knockout` | `group_knockout` | `custom`), `formatConfig{groups, advancePerGroup, thirdPlacePlayoff, legs, customNotes}` (only the settings relevant to the format are kept), `numberOfTeams` (2 to 32), `oversPerInnings`, `playersPerSide`, `maxOversPerBowler`, `pointsForWin/Tie/NoResult/Loss`, `rules`, `venues[{name,address}]`, `participatingTeamIds[]`, `status` (`draft` | `upcoming` | `ongoing` | `completed` | `cancelled`), timestamps.
- `participatingTeamIds` must all be `registered` `seasonTeams` of the tournament's season (checked in a transaction).
- A tournament leaves `draft` only with 2 to `numberOfTeams` teams. It can change season only while a draft with no teams. Completed or cancelled tournaments are read-only.

### `teams/{tid}` (permanent identity)
`name`, `shortName`, `logoUrl`, `logoPath`, `primaryColor`, `secondaryColor`, `description`, `ownerName` (default owner), `status` (`active` | `inactive`), timestamps.
Captain and vice-captain are deliberately NOT stored here: they differ per season (the spec lists them on the team, but that would make historical captains unrecoverable). They live on `seasonTeams`.

### `seasonTeams/{sid}_{tid}`
`seasonId`, `teamId`, `ownerName` (that season's owner), `captainPlayerId`, `viceCaptainPlayerId`, `squadSize` (maintained inside the squad transaction), `status` (`registered` | `withdrawn`), timestamps. Withdrawal needs an empty squad and no tournament membership; the record is kept.

### `players/{pid}` (public-safe profile)
`fullName`, `nameLower` (search/sort key), `profileImageUrl`, `profileImagePath`, `village`, `battingStyle`, `bowlingStyle`, `playingRole` (`batsman` | `bowler` | `all_rounder` | `wicketkeeper`), `jerseyNumber` (preferred), `biography`, `previousExperience`, `status` (`active` | `inactive` | `retired`), timestamps.
Visibility: active and retired are public (retired keep a history page), inactive is staff-only.

### `players/{pid}/private/profile`
`dateOfBirth`, `phoneNumber` (normalised 01XXXXXXXXX), `email`, `address`, `updatedAt`. Server-only (no rule matches this path). Read only for roles holding `players:manage`.

### `seasonPlayers/{sid}_{pid}`
`seasonId`, `playerId`, `teamId` (null until assigned; one team per player per season by construction), `jerseyNumber`, `registrationStatus` (`pending` | `approved` | `rejected`), `participationStatus` (`active` | `withdrawn`), `auctionStatus` (`not_listed` | `in_pool` | `sold` | `unsold`; owned by Phase 6), timestamps.
Eligible for a squad = `approved` and `active` and no team. Jersey numbers are unique within a team's squad. Squad size is capped at 25.

### `seasonPlayers/{sid}_{pid}/history/{id}` (append-only)
`type` (`add` | `remove` | `transfer`), `fromTeamId`, `toTeamId`, `jerseyNumber`, `by`, `at`. Written in the same transaction as every squad change, so intra-season moves are never lost even though `teamId` always shows the current team.

### Queries
| Use | Query | Index |
|---|---|---|
| Current season | `seasons where isCurrent == true limit 1` | single-field |
| Season list | `seasons orderBy startDate desc limit 200` (search and status filter in memory: tens of documents) | single-field |
| Teams of a season / seasons of a team | `seasonTeams where seasonId == X` / `where teamId == X` | single-field |
| Season player pool | `seasonPlayers where seasonId == X [and teamId == T\|null] [and registrationStatus == R]`, 25 per page by document id | equality only, none |
| Player directory | `players [where status ==] [where playingRole ==] [where nameLower >= q and <= q+\uf8ff] orderBy nameLower`, cursor pagination | the three player indexes |
| Season overview counts | `count()` aggregations on `seasonTeams`, `seasonPlayers`, `tournaments` | none |

### Squad transaction (add / remove / transfer)
One transaction reads the season, the season player, both season teams, the target squad's jersey numbers (and for transfers the season's tournaments), asks the pure rules in `src/domain/squad-rules.ts` whether the change is allowed, then writes the season player, both teams' `squadSize` and captain slots, the history entry and the audit entry. Removing or transferring a captain/vice-captain clears that slot in the same transaction. Transfers are refused once a tournament of the season is `ongoing`.

### Migration notes
- Phase 1 sketched `seasons.status = draft|registration|auction|live|completed` and `seasons/{sid}/squads/{teamId}`. Neither was ever written (Phase 1 and 2 only wrote `users` and `auditLogs`), so no data migration is needed. The unused `squads` rule was removed from `firestore.rules`.
- Phase 1 `players.role` values ("Batter"...) are replaced by `playingRole`. Same reason: no data existed.
- Auction (Phase 6) will read `seasonPlayers.auctionStatus` and write `teamId` through the same squad rules.
