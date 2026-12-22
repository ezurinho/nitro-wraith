# Verify Nitro Wraith

Open `nitrotype.com` with the `.user.js` installed. The panel shows the installed version.

## One race

1. Open the garage and start one race.
2. The panel must stay on the carbon skin: dark background and light text. A stored paper profile moves to carbon once; paper stays one click away in TUNE.
3. The big number is the realised WPM. The target must stay near 196 on a 230 WPM account.
4. After a few seconds, the race note shows `spread ±N wpm`. It comes from the recent samples, not a fixed value.
5. If the panel is light or flat, the spread does not appear after ten seconds, or the target is far from the race result, stop and send a screenshot.

The one real-account step: race once and confirm the panel is readable.

## Claim box

1. Run this in the browser console before opening the garage:

   `localStorage.setItem('nta:claimTrace', '1')`

2. Open the garage. The panel row must say `ready now` when the box is visible.
3. Press the box button in the panel. It must press `Claim Now!` once.
4. If it does not claim, send the console lines that start with `[NTA claim]`.

Clear the trace with `localStorage.removeItem('nta:claimTrace')` after the test.

## Pace trace

1. Run this before one real race:

   `localStorage.setItem('nta:paceTrace', '1')`

2. Race once. The console prints lines that start with `[nitro-pacer]`.
3. Send the full lines from that race. They show target, plan, real gap and the reason for each wait.
4. Remove the key after the race: `localStorage.removeItem('nta:paceTrace')`.

The trace is local. It does not send data anywhere.

## Collapsed panel

Fold the panel during a race. The header must stay light and readable. Unfold it with the same button.

## First screen

The first screen must show site WPM, accuracy, target, race number and state
without scrolling. The race number starts with `#`. The panel must not cover it.
The average and band move to the detail rows; they are not lost.

Three cells count races: today, the last 7 days and the day streak. Each cell
has one whole number and a short label. The numbers use tabular figures, so they
do not move when a count changes.

Fold the panel during a race. The header must still show the same `#N` as the
Live fact. The screenshot `docs/screenshots/panel-race-number.png` shows the
three cells, the daily goal, the number, target and state in one read. It was
captured from the 8.14.278 preview with a goal of 20 and 7 races today.

## Panel fit

1. Run `npm run test:fit` with Chromium. It loads the real userscript on the local race fixture at 1920x1080, 1366x768 and 360x800.
2. The test measures the panel against the race card, the race number and the Race Now button. It fails if any overlap area is more than zero, if the panel is not folded at the expected width, or if the page scrolls sideways.

Pass: zero overlap at all three widths. At 1920 the panel is full. At 1366 it is folded to its header in the right rail. At 360 the garage panel is folded to a 59 px header and the race card ends above it. The race number `#129` is visible at every width.

Run on 8.14.282: `1920x1080 ok`, `1366x768 ok`, `360x800 ok`; `hitGame`, `hitNumber` and `hitStart` are 0; `scrollWidth` is 1920, 1366 and 360. The fitted panel is 356 px wide at 1920 and 1366, and 328 px at 360.

Not tested: `nitrotype.com` itself. Cloudflare returned the challenge page to an automated Chromium load. The fixture uses the same panel and a plain race card, not the live site. A signed-in race was not run.

The captures are `docs/screenshots/site-1920x1080.png`, `site-1366x768.png` and `site-360x800.png`.

## Daily goal

1. Open the garage. Click the `today` goal row until it says `20`.
2. Return to Live. The strip under the counts says `7/20 races` and
   `13 to go today`; the bar is 35% full.
3. Change the goal to `5`. The strip says `7/5 races` and `goal reached today`;
   the bar is full.
4. Turn the goal off. The strip is hidden.

Pass: the number matches the garage goal and the measured races of today. A
disqualification does not change the count. The bar keeps its width at 300 px.

## One claim

Run `localStorage.setItem('nta:claimTrace', '1')`, open the garage and press the
box button once. The trace must show one `click scheduled` and one `press click`.
A second tick in the same moment must log `skip: claim handler already running`.
Clear the trace with `localStorage.removeItem('nta:claimTrace')`.

## Round 54 checks

These checks ran on Linux on 2026-12-14 with the local Chromium, Firefox and
WebKit.

- `node tools/build.js`: 43 modules, 1,341,547 bytes.
- `npm test`: passed. The pure goal rule returns a whole percent, and its test
  covers 0, 33, 60 and 100.
- `npm run check`: passed. It covers the build, lint, English, release metadata,
  the unit suite and 473/473 live browser checks in the local Chromium.
- `npm run test:browsers`: 10/10 checks in Firefox and 10/10 in WebKit; all
  engines passed.
- `node tools/release.js check`: version 8.14.278 is consistent in every file.
- `node tools/verify-release.js v8.14.278 .`: cap/target 199.92/196 for both
  145/230 and 135/230. A 228/230 target still gets the 230 top as its cap.
- `node tests/unit/queue-goal.test.js`: 7/7.
- The new live checks set a goal of 20 with 7 races today and read
  `7/20 races`, `13 to go today`, `scaleX(0.35)` and the aria label. A second
  check sets a goal of 5 and reads the reached state and `scaleX(1)`.

The race panel carries one `data-race="1"` marker. The race panel keeps the
theme the user picked (carbon by default) in waiting, paused, stopped and
folded states; the marker only stops the ambient filters and gradients.
`tests/unit/race-skin.test.js` reads the shipped CSS and fails if the marker
declares a light palette, a theme token override or a typing-state colour.
The same test reads the garage fragment and fails if paper ink or fill is dark.

`tests/unit/form-strip.test.js` reads real saved rows. It checks one bar per
race, a gap for a missing WPM, the on, above and below states, and the ten-race
cap. `tests/unit/setup-check.test.js` now checks the panel and claim rows.

The screenshot pin uses the same 199.92 ceiling. A 228 target on a 228/230
account paints at 199.92, because the ceiling is hard and never follows the top.

Not tested here:

- A real Nitro Type account race. The unit simulation still plans 196 WPM on a
  230 WPM account and keeps the 199.92 ceiling. A real race is manual.
- A real Mystery Box claim. The observer, the one-press stamp and the retry
  window are unit-tested; the live site button is not.
- The Windows visual baselines. The Linux checks do not replace the Windows job.
- The pixel comparison (`npm run visual`) on Linux. The baselines are Windows
  captures. The documentation screenshot is not a baseline.

## Setup score (round 55)

1. Open the race panel. The setup strip under the chips shows `setup N/6` and
the first failed fact in text, or `all clear`.
2. Press the strip. The strip, the Tune > Health score and the garage setup
row update from the same six facts. The Health center still has its own
Check my setup button.
3. The first failed fact is named in text: `account`, `update`, `afk`,
`storage`, `panel` or `claim`. A pass is not color-only.
4. Fold the panel at 360 px. The strip is hidden; the header keeps the race
number and stays 93 px. The 1920 garage row is visible; the 1366 and 360
garage rows are hidden with the rest of the rows.
5. The score reads local state only. It does not call the network.

Pass: the score is the same in the strip, the Health center and the garage.
The first failed fact is in the title and the strip note. At 360 the strip is
not in the folded header.

## Round 55 checks

These checks ran on Linux on 2026-12-14 with the local Chromium.

- `node tools/build.js`: 43 modules, 1,356,616 bytes.
- `npm test`: passed. The setup check test is 5/5; the flat-panel guard still
  finds no gradients or shadows; the live suite inside `npm test` is 91/91.
- `npm run test:fit`: 1920, 1366 and 360 pass. At 1920 the open garage is
  356x761 with the setup row; the race card, race number and start button have
  zero overlap. At 1366 and 360 the garage is folded and the page does not
  scroll sideways.
- `npm run test:live`: 473/473. The first screen mounts only the live view
  (356 nodes, 63 storage reads). The new strip is in the panel; the folded
  header still shows the race number.
- `node tools/panel-map.js --check` and `node tools/archive.js check`: passed.

Not tested in round 55:

- A real Nitro Type account race and a real Mystery Box claim. They stay manual.
- The Windows visual baselines. The new strip is a UI change, so the Windows
  visual job needs new baselines before its gate can pass. The Linux checks do
  not replace it.
- A real-site `node tests/live/real-site-capture.js` rerun. The 8.14.279 real
  captures are still in `docs/screenshots`; the strip was tested on the local
  race fixture and the live harness.
- A live GitHub Actions run for this tag. The repository showed no workflow
  runs for the 8.14.279 push; wait for the owner's release check.

## Best today (8.14.281)

1. Run one race today. The Live view shows one flat line under the daily goal:
   `best today`, the best WPM of the day and `+N vs target`, `-N vs target` or
   `on target`.
2. The gap uses the target of the race that set the best, not the current
   target.
3. A day without a race hides the line. A disqualification does not set it.
4. Press the setup strip. The Health center names seven facts, including
   `history 12 saved · best 204 wpm`. With no saved race the row says
   `no saved races yet` and the score drops by one.
5. The line is flat: a one-pixel top rule, tabular figures, no gradient and no
   shadow. It is inside the 356 px card; the folded 360 px header hides it.

The pure rule is `bestToday` and `bestGapText` in `src/32-history.js`. The test
`tests/unit/setup-check.test.js` checks a row from another day, a row without a
WPM, the empty day, the gap words, the seven-fact doctor and the shipped
markup.

## Panel fit result (round 56)

`npm run test:fit` ran with Chromium at 1920x1080, 1366x768 and 360x800 on
2026-12-14:

- 1920: `ok`, panel 356 px at the right rail, zero overlap.
- 1366: `ok`, panel folded to 59 px, zero overlap.
- 360: `ok`, panel folded to 59 px, page `scrollWidth` 360, zero overlap.
- Result line: `site fit: 1920, 1366 and 360 pass`.

The captures are `docs/screenshots/site-1920x1080.png`,
`site-1366x768.png` and `site-360x800.png`. The test uses the local fixture;
a signed-in race on `nitrotype.com` was not run.

## On target, 7 days (8.14.282)

1. Race at least once with a saved target.
2. The Live card shows **on target · 7 days** beside **best today**.
3. The big number is the share of the last seven local days' races at or above their own target; the note says `N of M races`.
4. A race without a target is not counted. A week without a counted race hides the line.
5. The setup **history** row ends with the same percentage in words.
6. `npm run test:fit` must pass at 1920, 1366 and 360. The line stays inside the card, and the folded 360 px header hides it.

## Target run (8.14.283)

1. Save at least one race today with a target. The Live card shows a third
   flat line under **best today** and **on target · 7 days**: a large number
   and `in a row · best N` beside it.
2. The number is the measured races in a row that met their own target,
   ending at the latest counted race of the last seven local days. The note
   names the longest run in the same window.
3. A race below its own target breaks the run and the number reads `0`. A race
   without a target is not counted and does not break the run. A week without
   an on-target race hides the line.
4. When the block has an odd number of visible lines, the third line takes the
   full row (`data-span="1"`), so no empty cell sits beside it at the 356 px
   panel width.
5. Open **Check my setup**. The `history` row counts every saved race, says
   `none today` while the day has no race yet, and ends with `run N`. With a
   week of saved races and no race today it no longer says
   `no saved races yet` and the score no longer drops by one.
6. `npm run test:fit` must pass at 1920, 1366 and 360. The line is flat: a
   one-pixel top rule, tabular figures, no gradient and no shadow. The folded
   360 px header hides it with the rest of the body.
7. Captures: `docs/screenshots/panel-target-run-1440x900.png` and
   `docs/screenshots/panel-target-run-360x720.png` are whole windows at those
   viewports (`node tools/panel-shot.js 1440 900` and `360 720`), with
   `scrollWidth` equal to the viewport and no cut cell. The saved race rows in
   the photo are seeded to show `6 in a row · best 6`.

The pure rule is `targetRun` and `historyRowText` in `src/32-history.js`. The
test `tests/unit/setup-check.test.js` covers a run from the latest race, a
miss, an out-of-order list, an old row, a missing target, a week without a hit
and the row words. The live harness checks the shipped markup, the span and
the doctor text.

## Round 65 (8.14.293)

1. Start a race. While it is live the Live card shows one line: the current
   word with the typed letters in accent colour and up to seven words ahead in
   dim text. On the results screen the line hides.
2. Stop the bot or let a session limit close it. The Live card shows **last
   session** with races, avg wpm, accuracy, xp, best race and time, plus the
   close reason. `copy recap` copies `session recap: ...` to the clipboard and
   writes `Copied: ...` to the log.
3. Open Alt+H in the console. Closed sessions now list `best` and `time`.
4. Save a daily goal and start a session. The goal note reads `N races to go
   today · ~M min at this pace`; after one race the estimate uses the
   measured cycle, before that the default cycle (the tooltip says which).
5. Go to TUNE and press `run dry test` between races. The row shows
   `target X wpm · got Y wpm · Z% acc · N chars in S s` and the log gets one
   `Dry run:` line. The session counters, limits and mode do not change.
   During a race the row says `wait for the race to end`.
6. The unit test `tests/unit/session-extras.test.js` covers the strip split,
   the recap line, the goal forecast and the dry run against the real pacer.

## Round 68 (8.14.296)

1. Open TUNE -> Daily budget. Set a daily goal (for example 5 races) and turn on the `stop at goal` switch. The switch saves `ntQueue:goalStop=1`; Shift+click the garage goal row toggles the same flag and appends `· stop` while it is on.
2. With today's measured races at or above the goal, the context banner reads `Session complete` with `daily goal N races` as the reason; Resume/Alt+A stays closed until tomorrow. With the switch off the same day keeps the queue ready and the goal stays a target.
3. `npm run rgb:proof` runs headless Chrome only: two captures 3.2 s apart on the rgb skin, a page reload, and two more captures 3.2 s apart. It fails on a frozen hue, a lost rgb skin, a transparent title or duplicate PNGs, and checks changed pixels in both pairs.
4. Evidence: `docs/renders/rgb-proof-t0.png`, `rgb-proof-t1.png`, `rgb-proof-t2-after-restart.png` and `rgb-proof-t3-after-restart.png`; readings and hashes in `docs/RGB-EVIDENCE.md`.
5. `node tests/unit/goal-stop.test.js` covers the opt-in decision, the saved bit, the limit reasons and the shipped wiring; `npm test`, `npm run test:live` and `npm run visual` are green.

## Round 69 (8.14.297)

1. Open TUNE -> Daily budget. The card adds a `min/day` row and slider (`autoTyperDailyMinuteLimit`; free, 30m, 1h, 1h 30m, 2h). Clicking the row cycles to the next step, the slider sets it directly and the value saves across reloads and windows.
2. Race with the cap at 30m. The raced minutes appear in the `min/day` row and in `left`; after 30 measured minutes the queue stops with `Session complete` and `daily time limit 30m`, Resume/Alt+A waits for tomorrow, and the garage `day left` row lists the minutes left.
3. `copy` in TUNE -> Config now writes `dailyRaceLimit`, `dailyXpLimit`, `dailyMinuteLimit`, `dailyGoal` and `goalStop`; `apply` restores them. A pasted config with `"raceLimit": null` leaves the current limit alone instead of clearing it.
4. `report` includes a `daily` block with the three caps, today's races, XP and race minutes, the goal and stop at goal.
5. `node tests/unit/daily-time.test.js` covers `raceTimeMs`, the cap threshold and 80% warning, the day summary merge and parse, `configInt`, the limits reader and the shipped wiring.

## Round 70 (8.14.300)

1. Open LOG with at least two measured races. The Last 10 races card shows `last races vs average`: flat WPM bars for the newest window (up to five races, never more than half the saved history), a dashed line at the average of the earlier races, and rows for `wpm`, `acc` and `misses` with `recent / prior` and the signed gap. Fewer misses than the average is green; more is amber.
2. The summary line reads `vs avg N wpm (M prior) · +X wpm · +Y% acc · -Z misses`. Rows without accuracy or misses are omitted instead of showing zeros; fewer than two measured races hides the block and disables `export`.
3. Press `export` in the block. The browser downloads `nitrotype-compare-YYYYMMDD.json` with `schema: nitro-wraith-compare`, version 1, baseline and recent averages, deltas and the recent race rows; the config note reads `Exported compare JSON: last N races vs M prior.`
4. `node tests/unit/history-vs-average.test.js` covers the averages, tones, missing fields, invalid rows, flat history, window split, export payload and shipped wiring. The live harness seeds five slower prior races and five faster recent races, reads the painted bars/rows/summary, captures the JSON download and checks the empty state.

## Round 71 (8.14.301)

1. Open TUNE -> Daily budget with a daily race goal set (for example 5). The card shows a `goal streak` row with the consecutive days that met the goal, the best run and the days met in the saved year; today in progress does not break the streak, and a goal of off shows `—`.
2. Turn Desktop alerts on. When a session closes on a limit (session limit, daily races/XP/time budget, stop at goal) the browser notification names the cap; a manual stop does not notify.
3. `gh workflow run release.yml -f version=X.Y.Z` now answers 202 instead of 422; the tag, the release title and the notes use the requested version, and a version behind the source fails the prepare step.
4. `node tests/unit/goal-streak.test.js` covers the streak math, the wording, the junk rows, the alert classifier and the shipped wiring; `node tests/unit/release-workflow.test.js` covers the version input and `requestedVersion`.

## Round 72 (8.14.302)

1. Open LOG with at least two measured races. The `last races vs average` header has `3`, `5` and `10` buttons; `5` is active by default. Clicking `3` repaints three bars and the summary names the nine earlier races; clicking `10` uses up to ten recent races (never more than half of the saved history). Reload: the saved window stays selected (`autoTyperCompareWindow`).
2. Press `csv` in the same block. The browser downloads `nitrotype-compare-YYYYMMDD.csv` with the 21-column header and one row per recent race; the config note reads `Exported compare CSV: last N races vs M prior.` Press `json` for the existing JSON export; both follow the saved window.
3. Type a WPM goal in `race goal` (1-300) and press Enter or leave the field. The line reads `goal 109 wpm · 6/12 hit · best 111 · last met`; a goal nobody reached turns amber and says `last 111`. Clear the field: `set a wpm goal (1-300)` and `autoTyperRaceGoal` is removed. Reload keeps a saved goal.
4. `node tests/unit/history-goals.test.js` covers the window validation, goal math/tones/invalid input, CSV header/quoting/empty payload and shipped wiring. `node tests/live/run.js` drives the window buttons, CSV blob download and goal input in the headless harness.

## Round 73 (8.14.303)

1. Open LOG with at least three measured races. Under the target hit-rate line the card shows `consistency N% · steady/even/uneven · R races · avg X wpm · ±S`; fewer than three measured races hides it instead of printing 0%.
2. Use `show` above the table: `all races`, `on target`, `below target`, `above target`, `no misses`. The row count and the summary line (`N of M races match · avg ... · best ... · ...% acc · ... misses`) follow the filter, and `no races match this filter` appears when nothing fits. Reload keeps the chosen filter (`autoTyperHistoryFilter`).
3. Use `sort`: `newest`, `fastest`, `slowest`, `most misses`. The table repaints and the choice survives reload (`autoTyperHistorySort`).
4. Click a race row or press Enter/Space on it. The `race detail` sheet shows the saved fields (time, result when present, wpm, target/delta, accuracy, misses, duration, place, xp, cash, typed, nitro, model/server wpm); missing fields stay out. Press `close` or Escape to hide it and clear the highlight.
5. `node tests/unit/history-filter.test.js` covers filter bands, sort orders and ties, summary math, consistency, detail fields and shipped wiring. `node tests/live/run.js` drives the real panel in headless Chrome: filter/sort changes, persisted keys, detail sheet click/keyboard/close and the empty match.

## Round 74 (8.14.304)

1. Open LOG with at least three measured races that carry accuracy. Under the consistency line the card shows `accuracy trend · N races`, `avg X% · last Y% · ±Z`, a flat accuracy line and a dashed average line, with `range A%–B% · dashed line is avg X%` below. Fewer than three measured accuracy rows hide the block instead of printing zero.
2. With at least three measured races in one local hour or weekday, the line under the trend reads `best hour HH:00 · X wpm · N races · best day Ddd · Y wpm · M races` (only the buckets that meet the sample are named). Ties prefer the larger sample, then the earlier hour or weekday; a thin history hides the line.
3. Focus any race row and press ArrowDown or ArrowUp. Focus and the `race detail` sheet move to the next or previous row; at the first or last row the view stays put. Escape or `close` still clears the detail.
4. `node tests/unit/history-trend.test.js` covers the accuracy math, minimum sample, tie rules and shipped wiring; `node tests/live/run.js` drives the real panel in headless Chrome for the sparkline, average line, best hour/day, arrow keys and the short-history empty state.

## Round 75 (8.14.305)

1. Open LOG with at least one saved race that has WPM and accuracy. The `points goal` row accepts a whole number from 1 to 500; with two races at 100 wpm / 98% and 110 wpm / 99% a goal of 150 reads `points goal 150 · 1/2 hit · best 153 · last met`, and an empty field returns `set a points goal (1-500)`.
2. In `points what-if`, leave both inputs empty to use the current race plan, or enter a custom WPM and accuracy. `100` and `98` show `147` with `custom · 100 wpm · 98%`, `+1 acc +1.5 pts · +1 wpm +0.5 pts · 1 acc ≈ 3.1 wpm` and `xp #1 730 = 480 base + 200 speed + 50 acc`; invalid or empty inputs fall back to the plan. Saved keys are `autoTyperScoreGoal`, `autoTyperScoreWpm` and `autoTyperScoreAcc`.
3. Click a race row: the detail sheet lists `points` beside `accuracy` when the row carries both.
4. `node tests/unit/score-whatif.test.js` covers the formula, goal math, what-if sensitivity, fallbacks, detail points and shipped wiring; `node tests/live/run.js` drives the goal input, plan/custom what-if, XP line and detail cell in headless Chrome. Renders at 1920, 1440 and 390 are `docs/renders/log-1920x1080-carbon.png`, `docs/renders/log-1440x900-carbon.png` and `docs/renders/log-390x844-carbon.png`.

## Round 76 (8.14.306)

1. Open Nitro Type signed in and go to `/achievements` with at least one earned reward still unclaimed. LOG shows the `Achievements rewards` card with the unclaimed count, the claimed count and a status line (`ready`, `no unclaimed rewards`, `waiting for sign in`, `rate-limited, retry in 15m`).
2. With `Claim earned rewards` on, the script presses the first Claim button one time, waits 2.5-6.5 s, then the next; the card's `last` row shows the time and `#id`. `claim now` runs one look without waiting for the next scheduled look; it still respects the pause after a claim.
3. Turn the switch off: the status reads `off`, nothing is claimed and the choice survives a reload (`autoTyperPrefs`).
4. `node tests/unit/achievements.test.js` covers the summary, state text, accepted bodies, URL order, gap floor, headers and status text.

## Round 112 (8.37.0)

1. Turn `Full auto collect` on, arm the queue and let a claim draw an HTTP 429: the panel row reads `rate-limited, retry in 15m` and the full-auto row names the same next check; the bot leaves `/achievements` and does not come back before that pause ends.
2. Let a claim be refused (non-429 error): the card reads `last claim failed`, the pause is 30 minutes, and a category sweep still walks the remaining tabs without sending another claim during the pause.
3. `node tests/unit/ach-backoff.test.js` covers the next-look helper, stale and absurd saved values and the shipped wiring.
