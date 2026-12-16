# Round 67 research — compare window, CSV export and race goal

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Monkeytype** (<https://monkeytype.com/> and <https://dev.monkeytype.com/>):
  result history with WPM, raw WPM, accuracy and consistency, a results graph
  and an account export (CSV/JSON) from the stats page.
- **GuerillaType** (<https://guerillatype.com/guide/stats>): history rows with
  filters, a speed histogram, CSV export of matching rows, and a latest-run
  comparison against the average of up to three earlier runs.
- **Nitro Type native stats / Race Logs**
  (<https://nitro.fandom.com/wiki/Stats>): last 24 hours / season averages and
  three line graphs, with a 90-day table; no per-window comparison, no CSV
  export of the comparison and no personal WPM goal.
- **ezurinho/nitro-wraith 8.14.300**: compared the newest five measured races
  against the earlier baseline and exported JSON, but the window was fixed at
  five, there was no CSV export of that comparison, and no saved WPM goal.

## 2. Features picked

- **Compare window**: `compareWindowValue` accepts only 3, 5 or 10 and falls
  back to 5. The buttons in the card set `autoTyperCompareWindow`; the painter
  and both exports read the saved value. `historyVsAverage` still caps the
  recent window at half the measured history.
- **CSV comparison export**: `compareCsv(payload)` writes a 21-column header
  (`generated_at,window,measured_races,baseline_*,recent_*,delta_*,race_at,wpm,
  acc,misses,race_delta_*`) and one row per recent race, quoting text cells
  that need it and leaving missing metrics empty instead of zero.
- **Race goal**: `historyGoal(rows, rawGoal)` reads a saved WPM target clamped
  to 1..300, counts hits over measured races only, names the best and latest
  race and marks the line good/bad. `setRaceGoal` stores or clears
  `autoTyperRaceGoal`; `paintRaceGoal` paints the row and stays active with no
  saved races.

## 3. Wiring and limits

The window selector, `json`/`csv` buttons and goal input live in the LOG card
markup, refs and click/change actions. All numbers come from saved race rows;
a race without a real WPM is excluded. The CSV repeats the comparison context
on each row so a spreadsheet can read one file. Nothing was verified against a
live Nitro Type race in this round: the evidence is the unit suite, the live
headless harness and the renders.
