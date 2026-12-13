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

Fold the panel during a race. The header must still show the same `#N` as the
Live fact. The screenshot `docs/screenshots/panel-race-number.png` shows the
number, target and state in one read.

## One claim

Run `localStorage.setItem('nta:claimTrace', '1')`, open the garage and press the
box button once. The trace must show one `click scheduled` and one `press click`.
A second tick in the same moment must log `skip: claim handler already running`.
Clear the trace with `localStorage.removeItem('nta:claimTrace')`.

## Round 53 checks

These checks ran on Linux on 2026-12-13 with the local Chromium.

- `node tools/build.js`: 43 modules, 1,337,386 bytes.
- `npm run test:unit`: passed. It includes the race skin, garage paper, form strip and setup rows.
- `npm test`: passed. It covers the build, lint, English, flat UI and contrast checks.
- `npm run test:live`: 471/471 checks passed in the local Chromium. The theme
gallery is read with the race marker cleared, because the race skin is paper in
every state by design. The garage sheet keeps all seven themes.
- `npm run test:browsers`: not run. This host has no Firefox or WebKit binary.
- `node tools/release.js check`: version 8.14.277 is consistent in every file.
- `node tests/unit/pace-fraction-e2e.test.js`: 4/4. The 135/230 reference
  account has target 196 and ceiling 199.92, not 230.
- `node tests/unit/pace-target-60s.test.js`: 234/234. The 60 s simulation
  emits 197.0 WPM on the 135/230 account, inside the 5 WPM band.
- `node tools/verify-release.js v8.14.277 .`: cap/target 199.92/196 for both
  145/230 and 135/230. A 228/230 target still gets the 230 top as its cap.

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
