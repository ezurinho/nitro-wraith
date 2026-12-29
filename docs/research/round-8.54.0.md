# Round 8.54.0 - team league tracker and friends race error cards

## What the niche offers (checked 2026-12-29)

- **Nitro Type Leagues** (https://www.nitrotype.com/leagues,
  https://nitro.fandom.com/wiki/Leagues): the weekly league page has a
  Players / Teams switch. Both tables use the same tier rules and the same
  weekly reset. The live site bundle calls
  `/api/v2/leagues/user/activity` for the player table and
  `/api/v2/leagues/team/activity` for the team table. Team rows carry `tag`,
  `name`, `tagColor`, `members`, `played`, `experience`, `score` and
  `seconds`; the site marks your team with `row.tag === user.tag`.
- **NitroTyper** (https://nitrotyper.org/): auto typer with WPM, accuracy,
  nitro and race mode settings. No league or team tracker.
- **Nitro Type Enhanced Stats**
  (https://greasyfork.org/en/scripts/570658-nitro-type-enhanced-stats) and
  **NitroType More Detailed Stats**
  (https://greasyfork.org/en/scripts/516294-nitrotype-more-detailed-stats/code):
  profile and race log stats, not live league standings.
- **Nitro Type Toolkit** and **Race Options**
  (https://greasyfork.org/en/scripts/570637-nitro-type-toolkit,
  https://greasyfork.org/en/scripts/567849-nitro-type-race-options): quality
  of life, shop leaks and overlays; no team league read.
- **nitrotype.js** (https://github.com/ifvictr/nitrotype.js/): API wrapper
  for profile and race data; no league tracker.
- **Nitro Type updates and news** (https://www.nitrotype.com/updates,
  https://www.nitrotype.com/news): no change to the league API or the weekly
  rules in this round.

nitro-wraith has shown the solo weekly league in the League card since 8.33.0,
but the team table was never read. A player in a team had to open `/leagues`
and switch to the Teams tab to see the team place.

## Bugs found in 8.54.0

1. **Team league was missing.** The script only called
   `/api/v2/leagues/user/activity`. The team table has the same shape and the
   same tier rules, so the card could show both places with one more read.
2. **Two friends race error cards were unknown.** The live race bundle paints
   "Race Host Left" (the host left before the start) and "Invite-Only Race"
   (the host set the friends race to invite only). Both cards have a
   "Go To Your Garage" button and a reload button. `raceErrorKind` returned an
   empty string for both, so the race frame and the queue waited for the
   watchdog instead of taking the garage exit.

## What changed

- `leagueSnapshotFromActivity` in `src/80b3-panel-league.js` now reads team
  rows (`tag`, `name`, `members`) and finds your team by tag (case does not
  matter). A team snapshot carries `team: true`, `tag`, `teamName` and
  `members`; the place, zone, gap and races-to-promote math is the same as
  the solo league.
- New `leagueTeamText` and `leagueTeamTitle` build the row value
  (`[TAG] #12 of 30 · safe`) and the tooltip (team name, member count, zone
  and XP gap).
- New `leagueSelfTag` reads the account team tag from `siteUser()`.
  `leagueRefresh` reads the player and team tables in one pass when the
  account has a team. `leagueApplyTeamActivity` saves the team snapshot in
  its own `autoTyperLeagueTeam` key (`KEYS.leagueTeam`), so the two snapshots
  never overwrite each other. `leagueMaybeRefresh` also refreshes when the
  team snapshot is missing or old.
- The Weekly league card has a new `team` row (`leagueTeamRow` /
  `leagueTeam`) that stays hidden when the account has no team. The garage
  `league` row tooltip names the team place too.
- `raceErrorKind` in `src/20-utils.js` names "Race Host Left" and
  "Invite-Only Race" as `join`, so both the race frame and the queue press
  "Go To Your Garage" and leave the dead race.
- Tests: `tests/unit/league-team.test.js` (5 checks) covers the team snapshot,
  tag match and ties, missing and junk reads, the separate storage key and
  end time carry-over, and the shipped wiring. `tests/unit/live-edge.test.js`
  adds the two friends race error cards.

## Verification

- `node tests/unit/league-team.test.js` and `node tests/unit/live-edge.test.js`
  pass.
- `npm run build` regenerates `nitro-wraith.user.js`, `nitro-wraith.meta.js`
  and `SHA256SUMS.txt` at 8.54.0.
- Full `npm test` runs the build check, English check, lint, panel map,
  archive check and every unit test.
