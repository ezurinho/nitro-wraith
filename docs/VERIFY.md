# Verify Nitro Wraith

Open `nitrotype.com` with the `.user.js` installed. The panel shows the installed version.

## One race

1. Open the garage and start one race.
2. The panel must turn light: warm paper background and dark text.
3. The big number is the realised WPM. The target must stay near 196 on a 230 WPM account.
4. After a few seconds, the race note shows `spread ±N wpm`. It comes from the recent samples, not a fixed value.
5. If the panel is black, the spread does not appear after ten seconds, or the target is far from the race result, stop and send a screenshot.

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

Pass: zero overlap at all three widths. At 1920 the panel is full. At 1366 it is full in the right rail. At 360 the garage panel is folded to a 49 px header and the race card ends above it. The race number `#129` is visible at every width.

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

The race panel carries one `data-race="1"` marker. The light skin applies in
waiting, paused, stopped and folded states. `tests/unit/race-skin.test.js` reads
the shipped CSS and fails if the light skin depends on a typing state again.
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
