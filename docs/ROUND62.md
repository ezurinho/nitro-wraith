# Round 62 research

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **NitroTyper** (<https://nitrotyper.org/>): race counts, delays between races,
  WPM/accuracy ranges, DQ recovery and reusable `ntconfig.json` profiles; the
  session is counted in races, not minutes of racing.
- **NitroTyper v5.5 mode notes** (<https://www.madcaped.com/2024/09/details-for-modes-nitrotype-autotyper.html>):
  single/multi/advance modes set a race count (1 to 2500), a delay range and a
  WPM/accuracy window; no per-day wall-clock budget.
- **Nitro Type auto typer** (Greasy Fork 552185): human pauses, day/night speed
  variation and Play Again; no time budget or daily summary.
- **turntype** (<https://github.com/danovich/turntype>): its practice goal is
  counted in **minutes of active typing today** (`2/5 min today`) with a
  setting from 3 to 30 minutes. That is the shape a time budget takes when it
  belongs to the day, not to one block.
- **ezurinho/nitro-wraith** already had a session time limit (minutes from the
  first race of the block) and daily race and XP caps, but no daily cap on
  measured race time.

## 2. Gap: a daily time budget to sit beside the race and XP caps

A day already had two stop conditions (`dailyRaceLimit`, `dailyXpLimit`) and a
goal. A user who wants "about an hour of racing a day" had to estimate the
race count or watch the session clock. Decision: add an opt-in **daily time
budget** in minutes of measured race typing, the same shape as the other two
daily caps.

- Shared key `autoTyperDailyMinuteLimit` (0 = free; steps 30, 60, 90, 120).
- Each measured race contributes its typing duration to the day summary as
  `raceMs`; `raceTimeMs(start, end)` clamps junk and samples over 30 min to 0
  or to the 30 min cap, the same rule the pace log uses.
- `dailyCapsFor` gains `timeCap`, `raceMs`, `timeHit`, and the 80% warning
  includes the time share. `dailyLimitReached()` and `limitReached()` close the
  day when the cap is hit, `capReason()` names `daily time limit Nm`, Resume
  waits for tomorrow, the garage budget row lists the minutes left.
- TUNE Daily budget gets a `min/day` row and slider, synced across windows like
  the race and XP rows. The race row keeps its own `raceMs` too, useful for
  history and future export columns.

## 3. Export/import completeness and strict numeric reads

`configSnapshot()` carried the day's active hours and session limits, but not
the daily race/XP caps, the daily goal or stop at goal introduced in earlier
rounds. Importing a profile moved the schedule and lost the day budget. Now
the snapshot includes `dailyRaceLimit`, `dailyXpLimit`, `dailyMinuteLimit`,
`dailyGoal` and `goalStop`, and the import applies all five.

The import also read numeric limits with `Number.isFinite(Number(value))`:
`null` and `''` became `0`, so a partial config silently reset a cap to free.
`configInt(value, min, max)` returns null for missing, blank, boolean and
non-finite values, and rounds/clamps a real number.

## 4. Diagnostics

The diagnostic report gains a `daily` block (races, XP, race minutes, the three
caps, hits, goal, goal races/done, stop at goal) beside `schedule`, so "why did
the queue stop today" is answerable from the report alone.

## What this round does not change

- No new network calls and no change to the pacer, target, cap or race input.
- The daily minute budget is off by default; a saved zero stays free.
- The visual baselines for the TUNE view are refreshed by the runner because the
  Daily budget card has two new controls.
