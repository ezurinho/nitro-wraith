# Round 68 research — history filter/sort, consistency and race detail

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Monkeytype** (<https://monkeytype.com/account-settings>, <https://monkeytype.com/>):
  the results screen defines consistency from the variance of raw WPM, and
  account settings describe the average over the last 10 tests plus CSV/JSON
  history export.
- **Monkeytype settings** (<https://monkeytype.com/settings>): test history
  settings and result graphs; the public site keeps per-test rows and averages.
- **TypeRacer** (<https://typeracer.com/>, <https://blog.typeracer.com/2010/11/30/wpm-improvement-over-time/>):
  saved race history and a time chart of the full run, with averages at spaced
  intervals for long histories.
- **Nitro Type native stats** (<https://nitro.fandom.com/wiki/Stats>): Race Logs
  with 24h/season averages and WPM/accuracy graphs, plus a 90-day table; no
  client-side table filter, no per-race detail sheet and no consistency score
  in the panel.
- **Nitro Type mobile listing** (<https://play.google.com/store/apps/details?id=dev.giamma.type_racer>):
  personal records, averages, match history and WPM history are the advertised
  progress tools.
- **ezurinho/nitro-wraith 8.14.302**: chart, last-ten rows, target hit rate,
  compare window, CSV/JSON exports, race goal and daily goal streak were already
  in LOG. The table always showed the newest ten rows with no filter, sort or
  per-race detail, and there was no consistency reading.

## 2. Features picked

- **History filter and sort**: `historyFilterRows(rows, filter, sort)` in
  `src/34-history-chart.js`. Filters: `all`, `on-target` (the -5%..+2% band the
  hit rate uses), `below`, `above`, `clean` (zero recorded misses). Sorts:
  `newest`, `fastest`, `slowest`, `most-misses`. Unknown values fall back to
  `all`/`newest`; rows missing the field a filter needs stay out instead of
  matching as zero. The line above the table counts matches out of the saved
  races and shows average WPM, best WPM, accuracy and total misses over all
  matched rows; up to ten rows are painted and an empty match reads
  `no races match this filter`. Both controls persist in
  `autoTyperHistoryFilter` and `autoTyperHistorySort`.
- **Consistency line**: `historyConsistency(rows)` computes
  `100 × (1 − standard deviation ÷ mean)` over the latest 20 measured races,
  clamped to 0..100 (the coefficient-of-variation reading Monkeytype describes
  for consistency). Three measured races are the minimum; the line names the
  label (`steady`, `even`, `uneven`), mean and `±sd`.
- **Per-race detail sheet**: clicking or pressing Enter/Space on a history row
  opens a flat sheet under the table built by `historyDetail(row)`. It lists
  only the fields the saved row really carries: time, result, WPM, target and
  delta %, accuracy, misses, duration, place, XP, cash, typed characters, nitro
  words/chars and model/server WPM. `close` or Escape hides it and clears the
  row highlight.

## 3. Wiring and limits

The controls, consistency line and detail sheet live in the LOG card markup
(`src/83-panel-html.js`), refs (`src/80a0-panel-refs.js`), change/click
handlers (`src/80a0-panel-actions.js`) and painter (`src/80d-panel-history.js`).
The detail sheet is built with `createElement`/`textContent`; saved row text is
never parsed as HTML. Transitions use transform/opacity in 160-170 ms and the
global reduced-motion rule turns them off. All numbers come from saved race
rows: no live Nitro Type race was played, and the browser checks run on the
local headless fixture.
