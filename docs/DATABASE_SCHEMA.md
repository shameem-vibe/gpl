# Firestore schema (v3, Phase 5)

Dates are Firestore Timestamps in the database and ISO strings at the app boundary. Money is integer BDT.

| Path | Key fields | Public read |
|---|---|---|
| `users/{uid}` | email, displayName, role, active, createdAt, createdBy, updatedAt, updatedBy, lastLoginAt. Staff only; the doc id equals the Firebase Auth uid. | own doc only (writes: server only) |
| `seasons/{sid}` | see **League model** below (Phase 4 adds `registrationEnabled`) | yes |
| `seasons/{sid}/matches/{mid}` | stage, venue, startsAt, teamAId, teamBId, status, tossWinnerId, `liveState{innings,runs,wickets,legalBalls,strikerId,bowlerId,target}`, result | yes |
| `.../matches/{mid}/balls/{ballId}` | innings, seq, over, ball, batterId, bowlerId, runsOffBat, extras{type,runs}, wicket{type,playerOutId}, commentary, idempotencyKey. Append-only. | yes |
| `.../matches/{mid}/private/state` | scorer working state | no |
| `seasons/{sid}/registrations/{rid}` | player details incl. phone, status, reviewedBy | no (server only) |
| `seasons/{sid}/auctions/{aid}` | status, startsAt, basePrice, purse, squadMax, currentLotId | yes |
| `.../auctions/{aid}/lots/{lotId}` | playerId, basePrice, currentBid, leadingTeamId, status (open/sold/unsold), version | yes |
| `.../lots/{lotId}/bids/{bidId}` | teamId, amount, createdAt, by. Immutable. | yes |
| `.../auctions/{aid}/purses/{teamId}` | total, spent, remaining. Transaction-only writes. | yes |
| `teams/{tid}` | permanent team identity, see below | yes |
| `playerCategories/{cid}` | price category: name, basePrice, color, order, description, status. See "Player price categories" below. | no (server only) |
| `players/{pid}` | public-safe profile fields only, see below | active and retired only |
| `players/{pid}/private/profile` | phoneNumber, email, address, dateOfBirth | no (server only) |
| `tournaments/{tid}` | see below | not drafts |
| `seasonTeams/{sid_tid}` | season participation of a team | yes |
| `registrations/{rid}` (+ `history/{id}`, `notes/{id}`), `registrationRefs/{reference}`, `registrationKeys/{hash}`, `rateLimits/{hash}` | Phase 4, see **Player registration** below | no (server only) |
| `seasonPlayers/{sid_pid}` (+ `history/{id}`) | season participation of a player, squad movement log | no (server only) |
| `settings/currentSeason` | `{seasonId}` lock document for set-current transactions | no |
| `news`, `videos`, `pages` | title, body/youtubeId, status draft/published, publishedAt | published only |
| `sponsors` | name, tier, logo, url, order | yes |
| `streams/{id}` | youtubeId, matchId, isLive | yes |
| `settings/public`, `settings/private` | split so private values cannot leak | public only |
| `auditLogs/{id}` | actorUid, actorEmail, actorRole, action, targetType, targetId, summary, changes{field:{from,to}}, createdAt (server timestamp). Append-only. | super admin |

## Indexes
See `firebase/firestore.indexes.json` (none for `matches` (Phase 5: its queries use equality filters and sort in memory, bounded to 500 matches; the old status+startsAt index for the unused nested path was removed), status+publishedAt for news/videos, innings+seq for balls, actorUid+createdAt for audit logs filtered by administrator, and for players: status+nameLower, playingRole+nameLower, status+playingRole+nameLower for the filtered, name-prefix-searchable, paginated player lists). Every other league query is equality-only or on a bounded collection and needs no composite index. After deploying, wait for the indexes to finish building (Firebase console -> Firestore -> Indexes) before using filtered player lists.

## Migrations
Add a `schemaVersion` field to documents whose shape changes; migrate with a one-off Admin SDK script and document it here.

## Auth identity (not in Firestore)
Firebase Auth holds credentials (hashed by Firebase; no password is ever stored by this app). The role is a signed **custom claim** `{ role }` on the Auth user, mirrored in `users/{uid}.role`. Login succeeds only when the claim and the Firestore record agree and `active` is true. The `disabled` flag on the Auth user mirrors `active == false`.

## Audit actions
`season.create/update/activate/complete/archive/set_current/registration_toggle`, `registration.submit/applicant_response/review/approve/reject/waitlist/request_info/reopen/note/player_created/player_linked` (Phase 4), `tournament.create/update/status_change/teams_update`, `team.create/update/status_change/season_register/season_update/season_withdraw`, `category.create/update/status_change`, `player.create/update/status_change/season_enroll/season_update`, `squad.add/remove/transfer/captain_change`, `image.upload/remove` (Phase 3). Phase 5: `content.create/update/publish/unpublish` (targets news, video, sponsor, stream), `match.create/update/reschedule/status_change/lineup/toss/start/finalize/reopen`, `score.undo`, `score.rebuild`. Individual balls are NOT audited (each ball document records the scorer and time); corrections, finalization and reopening are. Phase 2: `auth.login`, `auth.login_denied`, `auth.logout`, `user.create`, `user.update`, `user.role_change`, `user.deactivate`, `user.reactivate`, `user.reset_link_issued`. `changes` never contains passwords, tokens or links.

## Migration note
Phase 1 documented the audit timestamp as `at`; Phase 2 uses `createdAt`. No audit data existed before Phase 2, so no migration is needed.

## League model (Phase 3)

**Principle: permanent identity is separate from season participation.** `teams` and `players` never contain season-specific facts. Everything that can differ per season lives in `seasonTeams` / `seasonPlayers`, whose document ids are deterministic (`{seasonId}_{teamId}`, `{seasonId}_{playerId}`). Registering the same team or player twice in a season therefore hits the same document and is rejected, and the same team or player can take part in any number of seasons with different owners, captains, squads and jerseys.

Conventions:
- The Firestore document id is the spec's `seasonId` / `tournamentId` / `teamId` / `playerId`. It is a URL slug (e.g. `gpl-season-1`, `red-hawks`; players get a random suffix because names collide) and is immutable. Field names drop the redundant entity prefix (`name`, not `seasonName`; `year`, not `seasonYear`).
- Calendar dates (season dates, registration dates, date of birth) are `YYYY-MM-DD` strings in Bangladesh time. They sort correctly as text and have no timezone ambiguity. `createdAt`/`updatedAt` are server Timestamps.
- Nothing in this model is ever deleted by the application. Teams and players are deactivated, seasons are archived, teams withdraw, players withdraw.
- Every document carries `schemaVersion: 1`, `createdBy`/`updatedBy` (admin uid, no email) and server timestamps. **Images are plain optional links** (`logoUrl`, `bannerUrl`, `profileImageUrl`, `photoUrl`): `null` when absent, otherwise an https URL validated by `src/lib/validation/image-url.ts`. There is no Storage and there are no `*Path` fields. (Phase 3 briefly stored `logoPath`/`bannerPath`/`profileImagePath` for uploads; nothing writes them and the mappers ignore them, so documents that still carry them are harmless.)

### `seasons/{sid}`
`name`, `year`, `description`, `logoUrl`, `bannerUrl`, `startDate`, `endDate`, `registrationStartDate`, `registrationEndDate`, `registrationEnabled`, `status` (`upcoming` | `active` | `completed` | `archived`), `isCurrent`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`.
- Lifecycle is forward-only: upcoming -> active -> completed -> archived.
- Exactly one `isCurrent: true`. Setting a new current season clears the old flag in the same transaction. `settings/currentSeason` is read and written by that transaction so two simultaneous requests conflict even when no season is current yet. An archived season cannot be current; archiving the current season releases the flag.
- Completed and archived seasons are locked: no team registration, squad, captain, player-participation or tournament changes. Descriptive details (name, description, images, dates) stay editable until archived.

### `tournaments/{tid}`
`seasonId`, `name`, `description`, `logoUrl`, `format` (`round_robin` | `knockout` | `group_knockout` | `custom`), `formatConfig{groups, advancePerGroup, thirdPlacePlayoff, legs, customNotes}` (only the settings relevant to the format are kept), `numberOfTeams` (2 to 32), `oversPerInnings`, `playersPerSide`, `maxOversPerBowler`, `pointsForWin/Tie/NoResult/Loss`, `scoringRules{wideRuns, noBallRuns, freeHitOnNoBall, superOver, minOversForResult}` (Phase 5; missing = defaults 1, 1, true, false, null), `rules`, `venues[{name,address}]`, `participatingTeamIds[]`, `status` (`draft` | `upcoming` | `ongoing` | `completed` | `cancelled`), timestamps.
- `participatingTeamIds` must all be `registered` `seasonTeams` of the tournament's season (checked in a transaction).
- A tournament leaves `draft` only with 2 to `numberOfTeams` teams. It can change season only while a draft with no teams. Completed or cancelled tournaments are read-only.

### `teams/{tid}` (permanent identity)
`name`, `shortName`, `logoUrl`, `primaryColor`, `secondaryColor`, `description`, `ownerName` (default owner), `status` (`active` | `inactive`), timestamps.
Captain and vice-captain are deliberately NOT stored here: they differ per season (the spec lists them on the team, but that would make historical captains unrecoverable). They live on `seasonTeams`.

### `seasonTeams/{sid}_{tid}`
`seasonId`, `teamId`, `ownerName` (that season's owner), `captainPlayerId`, `viceCaptainPlayerId`, `squadSize` (maintained inside the squad transaction), `status` (`registered` | `withdrawn`), timestamps. Withdrawal needs an empty squad and no tournament membership; the record is kept.

### `players/{pid}` (public-safe profile)
`fullName`, `nameLower` (search/sort key), `profileImageUrl`, `village`, `battingStyle`, `bowlingStyle`, `playingRole` (`batsman` | `bowler` | `all_rounder` | `wicketkeeper`), `jerseyNumber` (preferred), `biography`, `previousExperience`, `status` (`active` | `inactive` | `retired`), timestamps.
Visibility: active and retired are public (retired keep a history page), inactive is staff-only.

### `players/{pid}/private/profile`
`dateOfBirth`, `phoneNumber` (normalised 01XXXXXXXXX), `email`, `address`, `updatedAt`. Server-only (no rule matches this path). Read only for roles holding `players:manage`.

### `seasonPlayers/{sid}_{pid}`
`seasonId`, `playerId`, `teamId` (null until assigned; one team per player per season by construction), `jerseyNumber`, `registrationStatus` (`pending` | `approved` | `rejected`), `participationStatus` (`active` | `withdrawn`), `auctionStatus` (`not_listed` | `in_pool` | `sold` | `unsold`; owned by Phase 6), `categoryId` (price category tag for this season, `playerCategories/{id}`; absent or null = untagged), timestamps.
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

## Player registration (Phase 4)

Everything below is **server-only** (no Firestore rule matches, so clients can neither read nor write). Applicants use `/api/registration*`; reviewers use `/api/admin/registrations/*`; both run on the Admin SDK.

### Schema decisions
- **One collection, no duplicated player data.** Applications live in top-level `registrations` (not under the season) so statistics and filters can span seasons with a `seasonId` field. A permanent player is created only on approval, from the existing Phase 3 schema (`buildPlayerDocs`), and the application keeps just `playerId`. The application's personal fields are the applicant's submission; they are not kept in sync with the player afterwards (corrections go through the Phase 3 player editor).
- **Document ids are random** (128-bit hex), not the reference and not sequential, so ids cannot be guessed. The human-facing reference is a separate field.
- **The spec's `phoneNumber` and `normalizedPhoneNumber` are one field.** The schema normalises to `01XXXXXXXXX` before storing, exactly like Phase 3 players, so a second normalised copy would be redundant.
- **Internal notes and status history are subcollections**, not fields: append-only, written with server timestamps (Firestore cannot put `serverTimestamp()` inside arrays), and never read by any applicant-facing code path. This is the protected-subcollection option the brief suggested; the whole collection is already server-only.
- **`photoUrl` on the application is an optional link, not a file.** It is the applicant's own text, validated like every image link, and it is not fetched, copied or stored by GPL. On approval a NEW player gets it as `profileImageUrl`; an existing player's photo is never replaced.
- **`rejectionReason` is shown to the applicant**; internal remarks go in notes. `publicMessage` is the latest text an administrator chose to show (rejection reason, information request, optional note on other actions).

### `registrations/{rid}`
`applicationReference`, `seasonId`, `status`, `playerId` (null until approved), `fullName`, `nameLower`, `dateOfBirth`, `phoneNumber`, `email`, `village`, `address`, `playingRole`, `battingStyle`, `bowlingStyle`, `previousExperience`, `previousTeam`, `preferredJerseyNumber`, `additionalInformation`, `photoUrl` (optional), `consentVersion`, `consentAcceptedAt`, `publicMessage`, `rejectionReason`, `responseCount`, `lastApplicantResponseAt`, `submittedAt`, `statusUpdatedAt`, `reviewedAt`, `reviewedBy`, `approvedAt`, `rejectedAt`, `createdAt`, `updatedAt`, `schemaVersion`.
- `status`: `submitted` | `under_review` | `approved` | `rejected` | `waitlisted` | `additional_info_requested`.
- `registrations/{rid}/history/{id}`: `type` (`submitted` | `status_change` | `applicant_response` | `player_created` | `player_linked`), `from`, `to`, `byUid`, `byEmail`, `publicMessage`, `detail` (the applicant's reply text, admin-only), `at`.
- `registrations/{rid}/notes/{id}`: `text`, `byUid`, `byEmail`, `at`.

### Helper documents (all server-only)
| Path | Purpose |
|---|---|
| `registrationRefs/{reference}` -> `{registrationId, seasonId}` | Looks an application up by reference without a query, and guarantees a reference is never issued twice (`create` fails on collision, the transaction picks another). |
| `registrationKeys/{hmac}` -> `{registrationId, seasonId}` | `HMAC(secret, seasonId|phone|dateOfBirth)`. One live application per person per season. Created at submission, deleted on rejection, re-claimed on re-open. Nothing about the person can be read from the key. |
| `rateLimits/{hmac}` -> `{scope, count, expiresAt}` | Fixed-window counters per hashed IP and scope. Enable a Firestore TTL policy on `expiresAt`. |
| `settings/registrationApproval` | Lock document read and written by every approval, so approvals run one at a time. |

### Application reference
`GPL-{seasonYear}-{8 characters}` from the alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no 0, O, 1, I). 32^8 = 2^40 possibilities from a CSPRNG. A reference alone is never enough to see anything: tracking also requires the applicant's mobile number.

### Season change
`seasons/{sid}.registrationEnabled` (boolean). Public registration needs ALL of: switch on, status `upcoming` or `active`, today inside `registrationStartDate..registrationEndDate`. A missing field (seasons created before Phase 4) counts as off. Changed by `seasons:manage` and audited as `season.registration_toggle`.

### Bowling styles
Phase 3's enum gained `right_arm_spin` and `left_arm_spin` (the options players recognise). Existing stored values stay valid; no migration.

### Indexes (added in Phase 4)
Composite on `registrations`: for each filter set in {`seasonId`}, {`status`}, {`seasonId`,`status`} and each order in {`submittedAt` desc, `submittedAt` asc, `nameLower` asc}: nine indexes. Reference lookup uses the refs document, phone search uses equality on `phoneNumber` (single-field), statistics use `count()` aggregations on equality filters (no composite). Field override: collection group `private`, field `phoneNumber`, scope COLLECTION_GROUP, used to find existing players with the same mobile number during approval.

### Approval transaction (what is written, in one transaction)
Reads: lock document, application, season, matching players (collection-group phone lookup + exact name lookup, then each candidate's public and private documents), the target season participation. Writes: (new player only) `players/{id}` and `players/{id}/private/profile`; `seasonPlayers/{sid}_{pid}` created (or an existing withdrawn/rejected one reactivated; an active approved one is left untouched); the application (`status: approved`, `playerId`, `approvedAt`, `reviewedBy`); the lock document; two history entries; two audit entries. Nothing writes a team, a squad or earlier seasons' records. The optional photograph is only a link, so nothing outside Firestore is read, copied or cleaned up: a new player receives the application's link as `profileImageUrl`, and an existing player's photo is left alone.

### Migration notes
No existing data needs migrating. Seasons created in Phase 3 have no `registrationEnabled` and therefore stay closed until opened. The old Phase 1 rule for `seasons/{sid}/registrations/{rid}` is still present (deny) but unused: applications live in the top-level collection.


## Content (Phase 5)
All four are top-level collections, written only by `/api/admin/content/[kind]`. `status` is `draft` or `published`; the public sees published only (rules and queries). `publishedAt` is stamped on first publication and kept when unpublished and republished.
- `news/{id}`: `title`, `excerpt`, `body` (plain text, never HTML), `category`, `coverImageUrl`, `status`, `publishedAt`, timestamps. No index needed (equality filter, sorted in memory).
- `videos/{id}`: `title`, `description`, `youtubeId` (11 characters, never a URL), `matchId`, `status`, `publishedAt`. Same index.
- `sponsors/{id}`: `name`, `tier` (title/gold/partner), `logoUrl`, `websiteUrl` (https only), `displayOrder`, `status`. (Phase 5 changed the rule from "everyone can read" to published-or-staff.)
- `streams/{id}`: `title`, `youtubeId`, `matchId`, `isLive` (public while true). A match page shows the stream whose `matchId` equals it and `isLive` is true.

## Matches and scoring (Phase 5)
**Reason for the model:** matches are a TOP-LEVEL collection with `seasonId` and `tournamentId` fields (like `registrations`), not `seasons/{sid}/matches`, so the live page, a team's history and standings can query across seasons. The nested path proposed in Phase 1 was never written to, so nothing migrates.

### `matches/{mid}` (public when `published`; contains no private data)
`seasonId`, `tournamentId`, `matchNumber` (unique per tournament), `title`, `stageType` (`league` | `playoff`; only league matches count for the table), `stage`, `teamAId`, `teamBId`, `teamNames{teamId:name}` (copied when created or when teams change), `startsAt` (UTC ISO string; forms use Bangladesh time, UTC+6), `venue`, `ground`, `formatLabel` (display only: T8, T10, T12, T20, ODI or "N overs"), `rules` (a COPY of the tournament rules at creation: `oversPerInnings`, `playersPerSide`, `maxOversPerBowler`, `wideRuns`, `noBallRuns`, `freeHitOnNoBall`, `superOver`, `minOversForResult`), `officials{umpire1, umpire2, thirdUmpire, referee}`, `hasScorer`, `published`, `status` (`scheduled` | `live` | `innings_break` | `completed` | `abandoned` | `postponed` | `cancelled`), `statusReason`, `lineups{teamId:{xi[{id,name}], reserves[], captainId, wicketkeeperId}}`, `toss{winnerTeamId, decision, note}`, `battingFirstTeamId`, `live` (compact scoreboard, see below), `result`, `finalized`, timestamps, `schemaVersion`.
- Status transitions: scheduled -> live | postponed | cancelled | abandoned; postponed -> scheduled (on reschedule) | cancelled; live <-> innings_break; live | innings_break -> completed (finalize) | abandoned. Completed, abandoned and cancelled are terminal (completed can only be reopened by `scoring:correct`).
- `live`: `phase`, `inningsNumber`, `battingTeamId`, `runs`, `wickets`, `legalBalls`, `target`, `strikerId`, `nonStrikerId`, `bowlerId`, `thisOver[]`, `innings[{teamId, runs, wickets, legalBalls, isSuperOver}]`, `lastSeq`, `provisionalResult`. Rewritten on every ball.
- `result`: `type` (`win_by_runs` | `win_by_wickets` | `super_over` | `tie` | `no_result` | `abandoned`), `winnerTeamId`, `margin`, `marginUnit`, `text`, `points{teamId:n}`, `stats{teamId:{runsScored, ballsFaced, runsConceded, ballsBowled}}`, `finalizedAt`, `note`. The table is rebuilt from these, so a finished season's table never changes when tournament settings are edited.

### `matches/{mid}/private/config` (server-only)
`scorerUid`, `scorerName`, `notes`. Kept out of the public document because Firestore rules are per document.

### `matches/{mid}/balls/{seq}` (public, append-only; id = zero-padded sequence, e.g. `000014`)
Two kinds:
- `kind: "event"`: `seq`, `innings`, `event` (the validated scoring event: start_innings, select_bowler, delivery{extra, runs, boundary, noBallRunsFrom, wicket{type, playerOutId, fielderId, incomingBatterId, incomingAt, crossed}}, penalty, retire, end_innings), `label` (e.g. `4`, `W`, `Wd+1`), `overLabel` (e.g. `3.4`), `commentary` (generated text), `scorerUid`, `createdAt`.
- `kind: "void"` (a correction record): `seq`, `voids` (the sequence it cancels), `commentary`, `scorerUid`, `createdAt`.
Nothing is edited or deleted. The deterministic id means two writers can never create the same sequence number.

### `matches/{mid}/snapshots/scorecard` (public, derived)
The whole `ScoreState` (innings, batters, bowlers, extras, fall of wickets, partnerships, over summaries, free-hit flag, `phase`, `lastSeq`). Always reproducible: `replay(events) == scorecard`.

### `matches/{mid}/commentary/{id}` (public)
Manual notes: `afterSeq` (the last ball scored when written), `innings`, `overLabel`, `text`, `authorUid`, `createdAt`. A separate collection so adding commentary never competes with scoring for the same document.

### `matches/{mid}/idempotency/{key}` (server-only)
`seq`, `createdAt`. A repeated request key returns the first answer and writes nothing. Keys are 16 to 64 characters of `A-Za-z0-9_-`. These documents are small; they can be cleaned up after a match season.

### Transactions
Create, edit and reschedule, lineup, toss, start, every ball, undo, finalize and reopen each run in one transaction with all reads first. A ball reads: match, private config, idempotency key, scorecard; writes: ball, scorecard, match, key. Start also moves the tournament from `upcoming` to `ongoing`.

### Required indexes (Phase 5)
None. Match queries use equality filters (`published`, `seasonId`, `tournamentId`, `status in`) and are sorted in memory, bounded to 500 matches per query (far more than a village league plays). Ball ordering uses the automatic single-field index on `seq`.

### Migration notes
- Existing tournaments have no `scoringRules`; readers fill the defaults (wide 1, no-ball 1, free hit on, no super over, no minimum), so nothing needs migrating. Saving a tournament writes the field.
- Sponsors created before Phase 5 (none exist) would need `status: "published"` to stay visible.

## Auction (Phase 6)
All money is an integer number of taka. Dates are ISO strings (Bangladesh time input, stored as given by the validated schema) or server timestamps.

| Path | Fields | Public read |
|---|---|---|
| `auctions/{id}` | name, seasonId, tournamentId, description, venue, scheduledAt, status, currency, `rules{initialPurse, minBidIncrement, quickIncrements[], minSquadSize, maxSquadSize, minBasePrice, categoryBasePrices{}, categoryLimits{}, allowedCategories[], allowUnsoldReentry}`, rulesText, eligibilityNote, publicVisible, showPublicPurses, `teams[]` (id, name, shortName, logoUrl, primaryColor snapshot), `stats{total, open, sold, unsold, inactive}`, `current` (lot on the block, see below), counters `eventSeq, lotSeq, soldSeq, bidSeq`, startedAt, completedAt, createdAt, updatedAt, schemaVersion | only if `publicVisible` and status in scheduled/ready/live/paused/completed |
| `auctionTeams/{auctionId}_{teamId}` | auctionId, seasonId, teamId, name/shortName/logoUrl/primaryColor, initialPurse, adjustment, spent, remainingPurse, squadStart, playersBought, categoryCounts{} | no (server only) |
| `auctionPlayers/{auctionId}_{playerId}` | auctionId, seasonId, playerId, name, imageUrl, village, role, battingStyle, bowlingStyle, category, priceCategoryId, priceCategoryName, basePrice, order, priority, status, round, reentries, soldToTeamId, soldPrice, soldSeq, bidCount | no (served through the sanitised public API) |
| `auctionNotes/{auctionId}_{playerId}` | notes, updatedBy | no |
| `auctions/{id}/bids/{requestKey}` | auctionPlayerId, playerId, teamId, amount, seq, round, status (accepted/outbid/won/void), bidderUid, bidderRole, createdAt. Immutable apart from status. | no |
| `auctions/{id}/events/{seq}` | seq, type, auctionPlayerId, teamId, amount, note, actorUid, actorRole, at. Append-only. | no |

`current` = { auctionPlayerId, round, phase ("ready"/"bidding"), player{playerId, name, imageUrl, village, role, category, battingStyle, bowlingStyle, basePrice}, bid, leadingTeamId, bidCount, lastBidId, recent[{teamId, amount}] (last 5) } or `null`.

**Changes to existing data.** `seasonPlayers` gains optional `auctionId` (absent = null; no migration). `seasonPlayers.auctionStatus` (already present) is now maintained: `in_pool` on add, `sold`/`unsold` on result, back to `not_listed` on removal/withdrawal/cancellation. The never-used Phase 1 rules for `seasons/{sid}/auctions` and the `lots`/`auctions` path builders were replaced by the top-level model (nothing was ever written there). A sale writes `seasonPlayers.teamId`, `seasonTeams.squadSize` and a squad-history entry (`source: "auction"`), the same fields the Squads screen writes.

**Why no `auctionResults` collection.** Results are derived from sold `auctionPlayers` (ordered by `soldSeq`) and `auctionTeams`; a second copy could drift from the money it describes. **Why bidder identity is not public.** Bids are server-only so uid and role never reach a browser.

**Indexes** (`firebase/firestore.indexes.json`; since the follow-up fix the application no longer depends on these two, they are harmless if already deployed): `auctions (publicVisible asc, scheduledAt desc)` for the public "current auction" query; `bids (auctionPlayerId asc, seq desc)` for per-player bid history. Other queries are equality-only on one or two fields (auto-indexed).

**Audit actions added:** auction.create, update, status_change, team_add, team_update, team_remove, purse_adjust, pool_add, pool_update, pool_remove, lot_select, round_cancel, sold, unsold, reopen, sale_undo (target type `auction`).

## Awards and player statistics (after Phase 6)
`matches/{id}.awards` = { manOfTheMatch: {playerId, name, teamId} | null, mvp: {...} | null, note, updatedAt } (absent until chosen; public with the match).
`matches/{id}.result.playerStats[]` = { playerId, name, teamId, bat: {runs, balls, fours, sixes, out} | null, bowl: {legalBalls, runs, wickets, maidens} | null, catches, stumpings, runOuts, points }, written when the match is finalized (empty for no-result). Absent on matches finalized earlier: readers rebuild it from the scorecard. No new collections and no new indexes. Audit actions added: `match.awards`, `player.import`.


## Player price categories

`playerCategories/{slug}`: `name` (unique, case-insensitive), `basePrice` (integer taka), `color` (`#RRGGBB`, badge), `order`, `description`, `status` (`active` | `inactive`), timestamps, `schemaVersion`. League-wide (like `teams`); never deleted, only made inactive. Server-only (rules deny all client access); managed at `/admin/categories` with the `auction:setup` permission (`auction:read` to view).

- **Tagging.** A player's category for a season is `seasonPlayers.categoryId`. It is set on the season's Players page, or while adding players to an auction pool (the chosen category is also written to the season record, so the tag stays in sync). Only an active category can be newly assigned.
- **Base price.** When a player enters an auction pool the base price is: the explicit price typed in the dialog, else the player's category price, else the role-based price in the auction rules (`rules.categoryBasePrices`), else `rules.minBasePrice`. A price below the auction's minimum is skipped with a reason.
- **Snapshot.** The price and the category name are copied onto `auctionPlayers` (`basePrice`, `priceCategoryId`, `priceCategoryName`). Editing or deactivating a category later never changes players already in a pool, so a running or finished auction cannot change under its bidders.
- **Not the same as the role group.** `auctionPlayers.category` / `rules.categoryLimits` still mean the playing-role group (batsman, bowler, ...) and are unchanged. Price categories are an independent, admin-defined tag.
- **Migration.** None needed: all new fields are optional. Existing players are untagged and keep their current base prices.


## Match reports, post-match images and site settings

- **`news/match-{matchId}`**: one news article per match, created by the "Post match news" button on the admin match page (finalized matches only). Extra optional fields on news: `matchId`, `cardImageUrl` (always `/api/match-card/{matchId}?v={version}`; any other value is ignored on read). Posting again updates the same article. Audited as `content.create/update/publish/unpublish`.
- **`matchCards/{matchId}`**: the generated 1080 x 1350 summary image: `data` (bytes, JPEG or PNG, at most 700 KB, checked by file signature on the server), `contentType`, `size`, `version`. The project has no Firebase Storage, so the image lives here and is served by `GET /api/match-card/{id}` (public, immutable cache, only for a published and finalized match). Server-only: Firestore rules deny all client access.
- **`settings/site`**: league name, tagline, contact details, social links (https only), the follow message printed on the match image, and the announcement banner. Edited at `/admin/settings` (`settings:manage`, Super Admin). Read by the public footer, the banner and the match image. Server-only; links are re-checked on read.
- The image itself is drawn in the administrator's browser (canvas) so Bengali text is shaped correctly; only the finished JPEG is uploaded. Logo files are read from `public/images/gpl-logo-hd.png` (see `public/images/README.md`).
- Auction report PDFs are also made in the browser from the same table the CSV export uses (`GET /api/admin/auctions/{id}/export?report=...&format=json`). The CSV endpoint still works without `format`.
