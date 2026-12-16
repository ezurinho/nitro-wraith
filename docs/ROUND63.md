# Round 70 research — per-race stats, longer history and JSON export

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Nitro Type - Enhanced Stats** (Greasy Fork 570658, 2026): adds season points,
  skipped characters and error counts to each post-race scoreboard row, plus a
  post-race WPM graph and accuracy tracking; it does not keep a local history
  export.
- **Nitro Type - Racing Stats** (Greasy Fork 446359): shows average WPM, average
  accuracy, session races, daily challenges and season progress under the race
  track; no per-race row details and no export.
- **NitroType native race logs** (Nitro Type review, Dec 2026): the game lists
  past races with speed and accuracy history, but the site does not expose a
  per-race duration or misses in one flat local file.
- **UltraTypeBot** and **NitroTyper**: customizable WPM/accuracy and DQ
  recovery, not stats review.

## 2. Gap picked

Nitro Wraith already kept ten races with WPM, accuracy, place, XP and cash and a
CSV export. It did not keep the race duration or mistake count, showed accuracy
only in the row tooltip, kept just ten races, and had no JSON export. This round
adds measured duration, errors and typed characters from the session counters
(never invented when old rows lack them), a visible accuracy column, a
last-race report line, a 50-race store, and a JSON export beside the CSV.

## 3. Limits

Old saved rows have no `ms`/`errors`/`typedChars`; their report line simply omits
those fields. All tests run against the headless harness and seeded history, not
a live Nitro Type race.
