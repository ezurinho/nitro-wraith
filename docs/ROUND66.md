# Round 66 research — goal streak and capped-stop alerts

Date: 2026-12-16. Sources read before the code changed.

## 1. What the niche offers

- **Nitro Type - Enhanced Stats** (Greasy Fork 570658, 2026): win streak and
  day streak next to the Overview heading, plus errors and time columns; it
  counts racing days, not days that met a self-chosen daily goal.
- **Nitro Type - Racing Stats** (Greasy Fork 446359): average WPM, average
  accuracy, season progress and daily challenges; no goal history and no
  streak against a goal.
- **NitroTyper** (<https://nitrotyper.org/>): a CLI auto-typer with per-run
  speed and accuracy settings, no daily budget and no history at all.
- **Auto Typer for Nitro Type** (Greasy Fork 536103): auto and manual modes,
  no limits and no stats.
- **ezurinho/nitro-wraith** (8.14.300) already had a daily race goal, a daily
  budget (races, XP, minutes), stop at goal, desktop alerts for DQ, site
  blocks and the AFK guard, and a configurable `release.yml` that still
  answered 422 on `gh workflow run release.yml -f version=...` because the
  input was never declared.

## 2. Gap picked: a goal streak read from the day counts

`goalStreakFor(map, goal, now)` in `src/20-utils.js` walks the stored
races-per-day map (kept for a year by `pruneDailyRaces`) against the saved
daily goal:

- current run: consecutive days at or over the goal, ending today when today
  already met it and ending yesterday while today is still in progress, so a
  day in progress never breaks the streak;
- best run and days met in the saved year, with consecutive-day checks across
  month and year boundaries (UTC day math on the YYYY-MM-DD keys);
- junk keys and junk counts are skipped, a goal of 0 is off and prints
  nothing.

The TUNE Daily budget card gains a `goal streak` row (`data-field="goalStreak"`)
painted from the same `readDailyRaces()` snapshot as the other day counters,
with the current run, the best and the days met in its tooltip.

## 3. Gap picked: desktop alert on a capped stop

`stopAlertFor(reason, manual)` in `src/20-utils.js` classifies `panic()`
reasons: a reason carrying a limit or the daily goal (the strings `capReason()`
writes) produces `{ title, body, tag: 'limit' }`, manual stops and the other
failure paths stay quiet because they already notify (DQ, site block, AFK
guard) or happen while the user is at the keyboard. `panic()` calls
`notifyUser` with it, so the existing Desktop alerts switch, permission and
dedupe cover limit stops too.

## 4. Release fix: `version` input

`release.yml` now declares `workflow_dispatch.inputs.version` (optional,
string) and passes it to `tools/release.js prepare` as `RELEASE_VERSION`.
`requestedVersion()` accepts `X.Y.Z` or `vX.Y.Z`, refuses anything else, and
when it is ahead of the source it bumps the version markers (source header,
`VERSION` constant, package files, README links, changelog, release notes) to
it; the tag, release title and notes all come from that value. A value behind
the source or one whose tag already exists fails the step before any tag is
created. The input defaults to the version in the source when omitted.

## 5. Limits

All values come from saved local counts; nothing is inferred from the account
or invented for days with no row. Tests run against the pure helpers and the
shipped wiring, not a live Nitro Type session.
