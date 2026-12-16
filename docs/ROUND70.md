# Round 70 research — points goal and points/XP what-if in LOG

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Nitro Type points formula** (<https://www.computerhope.com/jargon/n/nitro-type.htm>):
  points per race are `(100 + (wpm / 2)) * accuracy`, with accuracy as a
  decimal. The published examples give 60 wpm at 95% = 123 points and 90 wpm at
  95% = 137 points, so the displayed result is truncated to whole points.
- **Nitro Wiki racing rewards** (<https://nitro.fandom.com/wiki/Racing_rewards>):
  speed pays 2 XP per WPM; accuracy pays 15 / 25 / 50 / 75 / 100 XP at
  96 / 97 / 98 / 99 / 100%. The existing panel XP breakdown already uses these
  tables for place, speed and accuracy.
- **Nitro Type Enhanced Stats** (<https://greasyfork.org/en/scripts/570658-nitro-type-enhanced-stats>)
  and **TypeRacer** (<https://typeracer.com/>) focus on browsing race history
  and charts. **Monkeytype** (<https://monkeytype.com/settings>) treats goals
  and consistency as training feedback rather than a saved per-race target.
- **ezurinho/nitro-wraith 8.14.304**: LOG already had a WPM goal, accuracy
  trend, best hour/day, filter/sort and race detail. It had no derived points
  metric, no points goal, no way to compare WPM against accuracy in points, and
  no XP what-if before a race.

## 2. Features picked

1. **Points goal** (`racePointsFor` and `historyPointsGoal` in
   `src/34-history-chart.js`): derives points from saved WPM and accuracy with
   the published formula and truncation. A saved goal from 1 to 500 counts
   hits, names the best and latest, and hides rows without both fields.
2. **Points what-if** (`scoreWhatIf`): uses the current race plan (session
   target WPM and accuracy goal) or saved custom WPM/accuracy inputs, and
   returns the projected points, the `+1 acc` and `+1 wpm` point gains, how
   many WPM one accuracy point is worth, and the place-1 XP split (base + 2 x
   WPM + accuracy tier; session bonuses stay out because they are unknown).
3. **Race detail points**: the existing detail sheet adds the derived points
   cell when both values are real.

## 3. Limits

- Points are derived from the saved WPM and accuracy values; older rows that
  lack either stay out instead of becoming zero.
- XP shows the place-1 base plus speed and accuracy tiers; session, bonus and
  event XP are not predicted.
- The formula uses the current public tables; a game patch can change them.
