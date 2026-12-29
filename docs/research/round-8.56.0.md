# Round 8.56.0 - live bootstrap shape for season and league

## Sources checked (2026-12-29)

- The live Nitro Type bundle chunks cached from the site on 2026-12-28 were
  read again for this round: `nt-boot.js`, `nt-app.js`, `nt-racelog.html`,
  `nt-ga.js`, `nt-ac-chunk.js`, `nt-le-chunk.js` and `nt-se-chunk.js`.
- `nt-boot.js`: `function NTBOOTSTRAP(){ var data = [[...]]; ... return data; }`
  returns a list of `[key, value]` pairs. The live keys include
  `ACTIVE_SEASONS`, `SEASON_LEVELS`, `LEAGUES`, `CARS`, `CHALLENGES` and
  `CHALLENGE_TYPES`. On 2026-12-29 the live active season is `seasonID: 75`,
  `name: "Xmaxx 2026"`, `startStamp: 1796587200`, `endStamp: 1799596800`
  (2027-01-10 16:00 UTC) and `totalRewards: 35`. `SEASON_LEVELS` is
  `{ startingLevels: 3, experiencePerStartingLevel: 10000, experiencePerAchievementLevel: 20000, experiencePerExtraLevels: 40000, extraLevelReward: 100000 }`.
  `LEAGUES` has 13 tiers that match the built-in table, plus `colors`,
  `notification`, `hidden` and `trackBadge` fields.
- `nt-racelog.html`: the page template defines `window.NTGLOBALS` and folds
  the bootstrap pairs with
  `NTBOOTSTRAP().forEach(function (item) { globals[item[0]] = item[1] })`.
  The bootstrap script tag comes before the inline script, so `NTGLOBALS`
  holds the folded keys on every page, including the race page.
- `nt-app.js`: `persist:nt` stores `user` as a JSON string
  (`JSON.parse(JSON.parse(p).user)`), which matches `siteUser` and
  `readChallengeProgress`.
- Checked and dropped: the live results "Race Again" button has `Oe.c` and
  `Oe.b` children, but `Oe.c` renders only on nitrotype and `Oe.b` only on
  nitromath, so the DOM holds only "Race Again". The Send Cash modal puts
  `modal--mysterybox` on the inner `.modal-body` while the outer `.modal`
  keeps the default theme, so `boxModal` does not pick it up.

## Bugs found in 8.56.0

1. **The live `NTBOOTSTRAP()` shape was read as an object.** On the live site
   `NTBOOTSTRAP()` returns `[key, value]` pairs. `seasonBoot()` in
   `src/80b1-panel-season.js` read `data.ACTIVE_SEASONS` and
   `data.SEASON_LEVELS`, and `leagueTierList()` in `src/80b3-panel-league.js`
   read `data.LEAGUES`. Those properties are undefined on the live site, so
   `seasonBoot()` returned `{ active: null, levels: null }` and
   `leagueTierList()` always fell back to `LEAGUE_TIERS_DEFAULT`.
   - The Season card could not get the live season name, end date, reward
     count or level thresholds from the bootstrap. The auto refresh from
     account XP (`seasonRefreshFromUser`) fell back to "Season", no end date
     and the default levels until the player opened `/season`, and
     `parseSeasonPage` used the default levels and 35 rewards instead of the
     live values.
   - The league rules happened to match today's 13 live tiers, so the bug was
     hidden. A site change to the tier table (promotion places, names or a new
     tier) would not reach the card.
2. **The live harness hid the bug.** `tests/live/run.js` mocked
   `w.NTBOOTSTRAP` as a plain object, so the season checks passed while the
   live pair-list shape was never exercised.
3. **The empty Season card had no season name.** With no XP snapshot yet, the
   card always said "Season" even when the live bootstrap already had the
   active season name.

## What changed

- New `bootstrapObject(data)` in `src/20-utils.js` turns the live `[key, value]`
  pair list into a plain object, returns a plain object as is (older shape and
  tests) and returns null for junk. New `bootstrapValue(key, win)` reads the
  folded `NTGLOBALS` object first and falls back to `NTBOOTSTRAP()` through
  `bootstrapObject`; a missing key, a null value, a missing window or a
  throwing bootstrap returns undefined.
- `seasonBoot()` in `src/80b1-panel-season.js` now reads
  `bootstrapValue('ACTIVE_SEASONS')` and `bootstrapValue('SEASON_LEVELS')`. It
  still picks the season whose start and end stamps contain today and falls
  back to the first entry.
- New `seasonLiveName()` in `src/80b1-panel-season.js` returns the active
  season name from the bootstrap. `paintSeason` uses it on the empty card
  (name instead of "Season") and includes it in the empty signature so a late
  bootstrap repaints the card.
- `leagueTierList()` in `src/80b3-panel-league.js` reads
  `bootstrapValue('LEAGUES')` and keeps `LEAGUE_TIERS_DEFAULT` as the
  fallback. `leagueRules(tier)` now defaults its tier list to
  `leagueTierList()` instead of the hardcoded table.
- `src/90-queue.js` reads the Mystery Box car name from
  `bootstrapValue('CARS')` instead of
  `window.NTGLOBALS && window.NTGLOBALS.CARS`.
- `src/77-panel-challenges.js` section comment translated to English.
- Tests: new `tests/unit/bootstrap-shape.test.js` (7 checks: pair-list fold,
  `NTGLOBALS` and pair-list reads, season bootstrap with live and old shapes,
  league tier list and fallback, shipped wiring and version). Registered in
  `test`, `test:unit` and `check`. `tests/live/run.js` now sets
  `w.NTBOOTSTRAP` to the live pair-list shape with a distinctive reward count
  (40) and `extraLevelReward` (123456), checks the page parser reads those
  live values, checks the empty card names the live season, and the "without
  opening Season" checks run on the pair-list shape.
- Version markers are 8.56.0 in `src/00-header.js`, `src/10-config.js`,
  `package.json`, `package-lock.json`, the built userscript and the README
  release block. README adds a Season tracker bullet and notes the live
  `LEAGUES` source on the Weekly league card bullet.

## Verification

- `node tests/unit/bootstrap-shape.test.js` 7/7; `league.test.js` 8/8;
  `league-page.test.js` 9/9; `league-team.test.js` 5/5;
  `season-range.test.js` 6/6; `box-reward.test.js` 8/8.
- `npm run test:unit` passes all 76 test files (exit 0). The rest of the
  `npm test` chain was run directly after a Windows shell fork error killed the
  combined run: every unit test passed, `node tests/live/live.test.js` 91/91,
  `node tests/live/trace-bank.js` exit 0 and `node tests/live/asset-bank.js`
  passed all three texts with no retry or failure.
- `node tests/live/run.js` 529/529 checks. The season checks ran on the live
  pair-list mock: the page parser read `totalRewards: 40` and
  `extraLevelReward: 123456`, the empty card named the live season, and the
  auto refresh got `endsText: "Jan 18"` from the bootstrap end stamp.
- `node tools/build.js` regenerates `nitro-wraith.user.js`,
  `nitro-wraith.meta.js` and `SHA256SUMS.txt` at 8.56.0.
- `node tools/build.js --check`, `node tools/check-english.js`,
  `npm run lint`, `node tools/panel-map.js --check`,
  `node tools/archive.js check`, `node tools/readme.js check`,
  `node tools/release.js check` and `node tools/readme-truth.js` pass.
