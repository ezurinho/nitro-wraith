# Round 60 research

Date: 2026-12-15. Sources were read before the code changed.

## 1. Show the race text while typing

Source: AutoTyper extension listing, Chrome Web Store
<https://chromewebstore.google.com/detail/autotyper/opnknikopecmeofkhnclnodmlboapepn>.
Reviewers describe a live race view with the race text and the next words
visible while the bot types, so the user can see what comes next without
looking at the game box.

Source: Nitro Type race options userscript, GreasyFork
<https://greasyfork.org/en/scripts/436440-nitrot-type-race-options>. It adds a
race text preview and a small standings view beside the game.

Decision: the Live card gets a flat **race strip**. It reads the site typing
component (`getContent`, `getIndex`) without writing to it, splits the current
word at the index (typed part in accent, rest in normal ink) and shows up to
seven words ahead in dim text. It only appears while a race is live and hides
itself on results or when the text is not readable. The pure helper is
`raceStripFrom` in `src/85-queue-helpers.js`.

## 2. Close the session with a recap

Source: TraderSync / TradeZella style session summaries (reviewed through
DT Terminal, "10 Best Trading Journals 2026", <https://dtterminal.com>). The
common shape is a small card with totals and one copy line after a session
ends.

Source: NitroTyper feature list, GitHub
<https://github.com/PrabhakarRai/nitro-type-autotyper-bot>. It reports races,
average WPM, accuracy and session length when a block stops.

Decision: `closeTanda` builds a recap (races, average WPM, accuracy, XP, DQ,
best race of the block, duration) and stores it under `ntQueue:lastRecap`.
The Live card shows a **last session** card with six cells and a `copy recap`
button. The Alt+H table also lists best race and duration.

## 3. Dry run before a real block

Source: NitroTyper test mode, same repository. It lets the user run the typing
model on sample text and read the result without opening a race.

Decision: TUNE gets a **Dry run** card with a `run dry test` button. It calls
`dryRunSimulate` in `src/60-pacing.js`, which runs the real `nextDelay` and
`rollError` over local sample text, then restores every session field it
touched. It never opens a race, never changes the queue and leaves the
always-AUTO state alone. The button refuses while a race is live.

## 4. Goal forecast

Source: Microsoft PC Manager and storage runway patterns: a remaining count
plus an estimate is easier to read than a bare progress bar.

Decision: `goalForecastText` turns the daily goal into `N races to go today ·
~M min at this pace`. The cycle comes from the measured average race cycle of
this session, or the configured default cycle until a session has its own. The
tooltip names which one is in use.

## What this round does not change

- No new network calls and no change to the pacer, target, cap or race input.
- The standings lanes idea from competitor scripts was not built: no stable
  selectors are known for the race rows, and scraping them would be brittle.
  The race row already shows `pos/total`.
- The folded 360 px header still hides the body lines with the rest of the
  Live card.
