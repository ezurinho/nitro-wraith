# Round 8.55.0 - league page fallback and achievement card state

## Sources checked (2026-12-29)

- The live Nitro Type bundle chunks cached from the site on 2026-12-28 were
  read again for this round: `nt-le-chunk.js` (the `/leagues` page),
  `nt-ac-chunk.js` (the `/achievements` page) and `nt-boot.js` (the league
  tiers and the achievement list). The daily web search limit was reached, so
  no new external page was fetched this round.
- `nt-le-chunk.js`: both standings tables render `tr.table-row` rows. Player
  rows have `.leagues--standings--place`, `--racer`, `--speed`, `--played` and
  `--experience`; team rows have `--place`, `--team`, `--members`, `--played`
  and `--experience`. The team cell holds two lines, `[TAG]` and the team
  name. The row of the signed-in racer or team has `is-self`. The Personal /
  Team switch swaps the table in place. The header prints the league name
  (`Rookie League`, or `Legend League` with a round name for the tournament
  tiers).
- `nt-ac-chunk.js`: every achievement card has
  `achievement achievement--<site>`, plus `is-claimable` (ready),
  `is-complete` (claimed), `achievement--gold` and `is-claimable-noGold`
  (claimable but Gold is required). A ready card shows the
  `★Claim Prize Now!` button; a claimed card shows `Completed ...`.
- `nt-boot.js`: achievement 2007 (Xmaxx 2026 Gold seasonal) has the
  description `Checked twice and still on top.`. No other achievement
  description contains `still`, `progress` or `locked`.
- The niche notes from round 8.54.0 still apply: Nitro Type Leagues runs the
  weekly tier table, and the site calls `/api/v2/leagues/user/activity` and
  `/api/v2/leagues/team/activity` for the two tables.

## Bugs found in 8.55.0

1. **The `/leagues` fallback only read the Players table.** `leagueParsePage`
   looked for the speed cell and ignored every row without it, so the Teams
   table on the same page returned nothing. The fallback could not help when
   the team API failed.
2. **The `/leagues` fallback ran once at boot and stopped.** The page starts
   on the Personal table, so `leagueCapturePage` saved the player snapshot and
   stopped watching. Switching to the Teams tab did nothing. A visit to
   `/leagues` from the site menu also skipped the capture, because
   `leagueBoot` only ran once at load.
3. **A saved team snapshot could belong to an old team tag.** The League card
   and the garage tooltip showed the saved team row whenever the account had a
   tag, even after a team change. The fresh check only looked at the snapshot
   age, not the tag.
4. **The team "not joined" text was wrong.** A team with no place on the board
   yet said "race once this week to join a team league", and the card said
   "not joined", as if the account had no team.
5. **Achievement state read the description as a state.**
   `achievementStateFromText` treated bare `still` and bare `progress` as
   locked. The Gold seasonal card with "Checked twice and still on top."
   could therefore be marked locked even when it had a Claim button. The live
   `is-claimable` class was also ignored, so the class could not correct the
   text read.

## What changed

- `leagueParsePage` in `src/80b3-panel-league.js` now checks each row for a
  team cell. When team rows are on the page it reads `tag`, `name`, `members`,
  `played`, `experience` and `self` from them and returns
  `{ team: true, tier, endStamp: 0, standings }`; otherwise it reads the
  player rows as before. Team cells with `[TAG] Name` or `[TAG]Name` are
  parsed with a small regex; a cell without a tag keeps the whole text as the
  name.
- New `leagueTierFromLabel` and `leagueTierFromPage` read the tier from the
  page header (`.leagues--overview--name` / `.leagues--overview--round-name`,
  or the tournament header). The team table has its own tier, so the header
  wins over the personal tier when it names a known league; otherwise the
  passed tier is kept.
- New `leagueApplyPageActivity` routes team activities to
  `leagueApplyTeamActivity` and player activities to `leagueApplyActivity`.
  It returns null when the tier is 0, so a page read without a tier never
  overwrites a saved snapshot.
- `leagueCapturePage` now watches the page once a second while `/leagues` is
  open. It compares a signature of the kind, tier and rows, so the same table
  is not written again, and it captures the Teams table when the switch swaps
  the table. `leagueStopCapture` clears the timer when the route leaves.
  `leagueOnRoute` runs from `leagueBoot` and from the queue `onNavigate` hook
  in `src/90-queue.js`.
- New `leagueTeamMatches` checks the saved tag against the current tag without
  case. `leagueMaybeRefresh`, `paintLeague` and the garage `league` row in
  `src/90-queue.js` only use a team snapshot when the tag matches. The team
  card value for `joined: false` is `unranked`, and `leagueTeamTitle` now says
  "Team league: your team is not on the board yet this week. Race once to put
  it there."
- New `achievementsClassState` in `src/37-achievements.js` reads the live
  classes first: `is-claimable-noGold` -> locked (and Gold locked),
  `is-complete` / `is-claimed` -> claimed, `is-claimable` -> ready.
  `achievementsFromDocument` uses it before the text read.
  `achievementStateFromText` no longer treats bare `still` or `progress` as
  locked; it still reads `Locked`, `not earned` and `in progress`.
- Tests: `tests/unit/league-page.test.js` (9 checks) covers the team table
  parse, the team cell text, the player table, the header tier, the tag match,
  page routing to the two keys, the route watcher, the card tag match and the
  shipped wiring. `tests/unit/league-team.test.js` updates the team wording and
  the garage tag match. `tests/unit/achievements-live.test.js` adds the
  description and class state checks.
- Version markers are 8.55.0 in `src/00-header.js`, `src/10-config.js`,
  `package.json`, `package-lock.json`, the built userscript and the README
  release block.

## Verification

- `node tests/unit/league-page.test.js`,
  `node tests/unit/league-team.test.js`, `node tests/unit/league.test.js`,
  `node tests/unit/achievements-live.test.js`,
  `node tests/unit/achievements.test.js` and
  `node tests/unit/ach-full-auto.test.js` pass.
- `node tools/build.js` regenerates `nitro-wraith.user.js`,
  `nitro-wraith.meta.js` and `SHA256SUMS.txt` at 8.55.0.
- `node tools/check-english.js`, `node tools/readme.js check` and
  `node tools/release.js check` pass.
- Full `npm test` passes.
