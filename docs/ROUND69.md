# Round 69 research — accuracy trend, best hour/day and row arrows

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Monkeytype** (<https://monkeytype.com/about>, <https://monkeytype.com/>): results
  define consistency from the coefficient of variation of raw WPM, and account
  settings show the average speed/accuracy over the last 10 tests. Settings
  include import/export as JSON.
- **Monkeytype Stats explorer** (<https://typing.kovacsgellert.dev/>): a third-party
  explorer of saved Monkeytype tests shows a time-of-day panel ("you peak around
  10:00"), a weekday panel and a warm-up panel; hours or weekdays with fewer than
  20/30 tests are left out so the peak is not a single lucky run.
- **GuerillaType stats guide** (<https://guerillatype.com/guide/stats/>): speed and
  accuracy charts by day with gaps where nothing was typed, a comparison against
  the previous window and a streak.
- **TypeRacer** (<https://typeracer.com/>): saved race history and WPM-over-time
  chart; race data can be downloaded.
- **Nitro Type native Race Logs**: WPM/accuracy graphs and 24h/season averages in
  the profile, with no per-row keyboard navigation and no client-side accuracy
  trend or best-hour summary in the wrapper panel.
- **ezurinho/nitro-wraith 8.14.303**: LOG already had the WPM chart, target hit
  rate, consistency line, compare window with CSV/JSON export, race goal and a
  filter/sort table with a per-race detail sheet. It had no accuracy-only trend
  with an average line, no local hour/weekday breakdown and no keyboard move
  between rows.

## 2. Features picked

1. **Accuracy trend sparkline** (`historyAccuracyTrend` in
   `src/34-history-chart.js`): last ten measured races with real accuracy (1-100),
   three race minimum, average of the same sample, dashed average line, range
   footer and latest-vs-average delta with good/bad/even tone. Painted by
   `paintHistoryAccuracyTrend` with an SVG line and `<line>` average.
2. **Best hour and weekday** (`historyTimeBreakdown`): groups measured races by
   local `Date#getHours()` and `Date#getDay()` from the saved timestamp; a bucket
   needs three races minimum, ties prefer the larger sample and then the earlier
   hour/weekday; a short history has no line.
3. **Arrow-key row navigation**: delegated keydown on the history box moves
   focus and opens the existing race detail when a `.hist-row` is focused.

## 3. Limits

- Accuracy values must already be saved on the row; old rows without `acc` stay
  out and cannot be reconstructed.
- The hour/day view is local time from the race timestamp, not the server's
  timezone; a race right at midnight counts in the local day.
- The trend is descriptive, not a forecast.
