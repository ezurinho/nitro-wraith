# Round 61 research

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **NitroTyper** (<https://nitrotyper.org/>): configurable race counts, delays,
  DQ recovery, WPM and accuracy; no daily race goal and no stop-at-goal option.
- **AutoTyper extension** (Chrome Web Store,
  `opnknikopecmeofkhnclnodmlboapepn`): live race preview, tier WPM range,
  accuracy range, race counter and session persistence; no daily target
  automation.
- **Nitro Type auto typer** (Greasy Fork 552185): human pauses, day/night speed
  variation and Play Again; no session or daily goal control.
- **Nitro Type Auto Typer 2026** (Gumroad, paid): high speeds, WPM and accuracy
  presets, DQ recovery; no daily goal, schedule or stop-at-goal switch.
- **ezurinho/nitro-wraith** itself already has session limits (races, time, XP),
  daily race and XP budgets, active days/hours and a daily race goal with a
  forecast.

## 2. Gap: a daily goal that actually stops the queue

The daily goal existed as a progress bar and forecast only. Users who set a
daily target had to watch it and press Stop themselves, while the daily budgets
already stop the queue and resume tomorrow. Decision: add an opt-in **stop at
goal** switch in TUNE -> Daily budget. With it on, reaching today's measured
races closes the day exactly like a daily budget hit: `limitReached()` and
`dailyLimitReached()` return true, the context banner shows `Session complete`
with `daily goal N races` as the reason, Resume/Alt+A waits for tomorrow, and
the close log names the reason. With it off nothing changes.

- Shared saved flag `ntQueue:goalStop` (`1`/`0`) in `85-queue-helpers.js`.
- Pure decision `goalStopHit(day, goalRaces, stopOn)` in `36-queue-policy.js`.
- Race panel switch `data-field="goalStop"`, garage row Shift+click toggles the
  same flag and shows `· stop` while it is on.
- Live harness: the switch saves on/off and the panel context turns into
  `Session complete` / `daily goal 5 races` at 7 races with a goal of 5.
- No new network calls, no change to the pacer, target, cap or race input.

## 3. RGB proof after restart

`npm run rgb:proof` reloads the panel between `t1` and `t2` and checks the
saved rgb skin keeps its hue moving after restart. `tools/rgb-proof.js` decodes
the PNGs and requires changed pixels in both pairs. Evidence in
`docs/RGB-EVIDENCE.md`.
