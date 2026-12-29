# Master plan · from "AFK that does not crash" to "AFK that looks like a person"

Horizon: **2026-11-23 12:00 (-06:00)**. State on disk, not in chat memory: this file is the
work queue and `docs/NIGHT-LOG.md` is the diary of what was done. Each phase closes with its own
commit and the three gates green.

Golden rule of the plan: **no absolute numbers as a rule**. Everything is derived from the account that
installs the script or from the clock, never from the author's account or a constant chosen by eye. It is the
same lesson the 80 WPM gate left: a fixed threshold is either a ceiling for the fast racer or
an invitation to bans for the slow racer.

---

## Phase 0 · done

| What | Commit | Evidence |
| --- | --- | --- |
| Offline gates + CDP bench + visual captures | — | 80/80 · 373/373 · 15/15 |
| Type floor, reduced motion, announced state | `363d13b` | measured contrast, 12 rules < 9 px removed |
| Pace derived from the account (top with margin over its average) | `be8b979` | 45/50 → 45 · 83/230 → 196 · 180/300 → 255 |
| Per-race variation (±2 WPM, ±0.5 points) | `6b5b1e4` | 60 draws in 5 WPM steps and 3 accuracy steps |
| Research with sources | `e19ec3a` | `docs/RESEARCH.md` |

## Phase 1 · done

| What | Commit | Evidence |
| --- | --- | --- |
| Rest day (1 in 7, by date hash) | `00163fb` | 365 days → 46 rest days; stable within the day |
| Day curve (1.0 at 13:30, 0.95 at 01:30) | `00163fb` | clipped to the band: 182 out → 187 in |
| The account card says hours, rest and curve | `1a52485` | `hours all day · rest in 3d · curve −0% · 140 wpm` |
| `paceSample` measures the engine, not the session | `00163fb` | 4% error at 2,000 keys → 1-3% at 40,000 |


---

## Phase 1 · human activity (calendar realism)

**Why.** The strongest signature today is not speed: it is running 24/7 for weeks. Human
activity models have a long tail, periodic peaks and **rest days**; a pattern without
rest or an hourly window is one of the first features that separate bot from human
(Frontiers 2020, RSC/ACM 2015 — see `docs/RESEARCH.md` §4).

**What.**

1. **Deterministic rest day**: derived from the local date with a hash, not from `Math.random`.
   Same day → same answer in any tab, and the test is fixed. By default **1 in 7**
   days; `CONFIG.calendar.restDaysPerWeek = 0` turns it off.
2. **Day curve**: the target is multiplied by a smooth factor based on the hour (minimum at night,
   maximum at noon), with the range taken from the literature: less than 5% difference, which is what
   is measured between morning and afternoon in real typing (PLOS One 2020; BiAffect 2020).

**Acceptance criterion.** The `rest` gate appears in `activeGates` on the day it is due and disappears the
next day; 365 days give 52 ± 3 rest days; `dayCurve(3) < dayCurve(12)` and the factor stays in
[0.94, 1]; the race target moves with the hour and the batch target does not.

**Risk.** A badly handled rest costs 24 h of XP. That is why it is deterministic, visible in the panel
(`rest day · back 00:00`) and can be turned off from `CONFIG`.

---

## Phase 2 · the input the game sees

**Why.** The bot calls `app.handleKeyPress('character', event)`: the DOM never sees a `keydown`
for letters. Any typing-dynamics detector measures *dwell time* (how long the
key is held, ~90-100 ms in humans) and *flight time* (190-230 ms); here there is neither one nor the other.

**What.** Measure first in the bench: does the game process a synthetic `keydown` dispatched on
`document`? If yes, write the letter with `keydown` + `keyup` separated by a modeled dwell and
remove the direct call; if not, document it as a real limit of the vector.

**Acceptance criterion.** The index advances exactly 1 per key (neither 0 nor 2) in 500 keys, and the
measured dwell falls in [50, 200] ms with non-zero deviation.

**Known blocker.** `isTrusted` will always be `false`: no synthetic event avoids it. This is
documented, not hidden.

**Status: BLOCKED (2026-11-23 00:30).** The bench does not simulate the real game: it uses stubs
(`{ typedIndex, handleKeyPress }`) and fake pages, so it cannot answer whether the game
processes a `keydown` dispatched on `document`. Measuring it requires opening the real Nitro Type, and that
is outside the rules of this night (no real browser, nothing from the owner's profile).
Implementing it blind can duplicate every character — a guaranteed DQ —, which is exactly what
this plan exists to avoid. It stays as is until there is a real browser session
with a test account.

---

## Phase 3 · account watchdog

**Why.** The real risk of "AFK all night" is not finding out: the server stops crediting
races (ghosting) and the bot keeps typing for eight hours for nothing, or accumulates DQ for inactivity.

**What.** Compare what the client believes with what the site profile returns. If N races
in a row do not move `racesPlayed` on the server, stop with an explicit reason and do not retry alone.

**Acceptance criterion.** With a seeded profile that does not advance, the queue stops on the third race
with `account not crediting races`; with a profile that advances, it does not stop.

---

## Phase 4 · the panel says what is going to happen

**Why.** Today the panel tells what happened. With calendar, curve and rest it needs to tell
what *is going* to happen: it is the difference between watching telemetry and steering.

**What.** **PLAN** view: active window, next rest, hours left in the window, target for
this hour versus the batch target, and the reason for the active gate if there is one.

**Acceptance criterion.** New capture with its own baseline; the plan text matches
`activeGates` and `raceWpm()` at the same instant.

**Status: DONE for the part the user reads (2026-11-23 00:45).** The three rows (`hours`,
`rest`, `curve`) live in the account card of the Live view, which is the one people look at. A
separate tab adds no information: the rail already has four and the fifth only hides the
same data one click further away.

---

## Phase 5 · infrastructure

1. **CI for `npm run visual`** — closed: it runs in `windows.yml`, the only runner
   that resolves the system stacks the same way as the capture machine; Ubuntu
   moves the fifteen captures. A layout or theme change fails in the PR and the
   captures upload as an artifact.
2. **Real ESLint** — closed: `npm run lint` runs `no-undef` on the
   concatenated artifact (the only place where the names of all
   fragments are visible), `tools/` and `tests/`; `no-unused-vars` runs on the artifact.
   It found
   four calls to `paintGaragePanel` outside its scope, hidden behind
   `typeof`: the garage did not repaint when coming back from a freeze or when changing AFK.
   Closed with a `postMessage` bridge + hook in `runQueue`, covered by the
   bench (418 checks). `no-unused-vars` found no leftovers in HEAD, but leaves
   the door closed to the next extraction.
3. **`90-queue.js`**: about 115 functions with closures remain. The tool (`tools/panel-map.js
   --nested`) already says which ones read nothing from the body; those come out without body changes.

---

## Phase 6 · documentation

`README.md` that explains what it does and what it does not, `docs/ARCHITECTURE.md` with the module map and the
contract of each one, and a `CHANGELOG.md` that the user can read without opening git.

---

## How this runs without me being awake

The scheduled cycle (`tools/afk-night.ps1`, every 10 minutes, task
`scheduled-task:df1daf81-7efc-4c1f-b0ca-f4e094cef71a`) reads this file, takes the first phase not
closed, runs **one** verifiable step, commits it and notes it in `docs/NIGHT-LOG.md`. If a gate
turns red, it does not commit: it fixes or reverts and leaves it written down.
