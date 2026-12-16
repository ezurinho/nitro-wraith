# Round 64 research — 7-day recap and history import

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Nitro Type - Enhanced Stats** (Greasy Fork 570658, 2026): season points,
  skipped characters and error counts on each scoreboard row plus a post-race
  WPM graph; no week summary and no local history export.
- **Nitro Type - Racing Stats** (Greasy Fork 446359): average WPM, average
  accuracy, session races, daily challenges and season progress under the
  track; no week recap and no backup path.
- **NitroTyper** (<https://nitrotyper.org/>): reusable `ntconfig.json` profiles
  for the automation settings only; the race history is not stored or carried
  between browsers.
- **keybr-tui** (<https://github.com/y0sif/keybr-tui>) and **kanabr**
  (<https://github.com/L-M-Sherlock/kanabr>): both keep typing history in the
  browser and both ship an **import** for the data export, because clearing site
  data or switching browsers loses the progress. kanabr explicitly lists
  "Import data" next to "Export data" and "Reset data".
- **ezurinho/nitro-wraith** (8.14.298) exported sessions, days and races as CSV
  and JSON, showed the Last 7 days rows and the last session recap, and had no
  seven-day recap line and no way back in from its own JSON export.

## 2. Gap picked: a week recap you can copy, and a way to restore the export

Two pieces, both from the saved data the panel already has:

1. **Week recap line** in the LOG Last 7 days card. `weekRecap(days, rows, at)`
   in `src/34-history-chart.js` adds the day summaries (races, XP, cash,
   measured race time, boxes, DQ, best) and the race rows (average WPM,
   accuracy, target hits with the same -5% to +2% band the Last 10 card uses)
   inside the last seven local days. Days or rows outside the window stay out
   and a week with nothing measured prints no line instead of a line of zeros.
   The card gets a `copy week` button beside the line, and the diagnostic report
   gains a `history` block with the same recap plus `kept` and `limit`.
2. **History JSON import** in TUNE Config. `mergeHistoryImport(payload, current,
   limits)` in `src/33-history-csv.js` reads the file the `json` button writes:
   it checks `schema: nitro-wraith-history` and `version: 1`, drops rows that
   are not real samples, dedupes races and sessions by timestamp so the same
   file imported twice adds nothing, merges days field by field with the higher
   value (the best WPM keeps its own accuracy) and keeps the newest 50 races
   and 12 sessions. `importHistoryFile` writes the merged rows back, replaces
   the stored day parts of each imported date with one merged part so the day
   counters cannot double, and repaints the panel.

## 3. Limits

The import merges; it never deletes what is already saved. A week recap line
needs at least one race in the seven-day window. All tests run against the
headless harness and seeded history, not a live Nitro Type race.
