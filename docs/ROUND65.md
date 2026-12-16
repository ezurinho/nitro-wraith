# Round 65 research — last races vs average

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Nitro Type - Enhanced Stats** (Greasy Fork 570658, 2026): per-race WPM
  graph and error counts on the scoreboard; no comparison against the player's
  own average and no export of the comparison.
- **Nitro Type - Racing Stats** (Greasy Fork 446359): average WPM, average
  accuracy, session races and season progress; averages are shown alone, with
  no recent-window delta.
- **Monkeytype** (<https://monkeytype.com/>): keeps a result history with
  personal bests and charts, and its stats page compares recent results with
  the all-time average; it also exports the account data as JSON.
- **keybr** (<https://www.keybr.com/>): tracks per-race speed and accuracy
  history and shows trends against the previous results.
- **ezurinho/nitro-wraith** (8.14.299) already charted WPM against the race
  target, showed a five-race WPM trend against the prior five and exported the
  full history as CSV/JSON, but had no single card comparing the last races
  with the player's own average across WPM, accuracy and misses.

## 2. Gap picked: last races against the earlier average

`historyVsAverage(rows, limit)` in `src/34-history-chart.js` splits the
measured races (rows with a real positive WPM) into the newest window and the
earlier baseline. The window is at most five races and never more than half
the measured history, so six races compare three against three instead of
five against one. It returns:

- baseline and recent averages for WPM, accuracy (0–100 only) and misses
  (finite values >= 0 only); missing fields stay `null` and never become zero;
- signed deltas and tones: higher WPM/accuracy is good, lower misses is good;
- flat bar geometry for the recent WPM plus the baseline average line;
- a one-line summary (`vs avg N wpm (M prior) · ...`).

`compareExport(rows, at, limit)` wraps the same numbers in a JSON payload
(`schema: nitro-wraith-compare`, version 1) with baseline, recent, delta and
the recent race rows. The LOG card paints the bars, the dashed average line,
three metric rows and an `export` button; fewer than two measured races hides
the card and disables the button.

## 3. Limits

All values come from the saved race rows (`wpm`, `acc`, `errors`); nothing is
inferred from the target or invented for old rows without accuracy/misses.
The comparison is tested with seeded history in the headless harness, not a
live Nitro Type race.
