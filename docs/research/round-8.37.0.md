# Round 112 (8.37.0) - achievements full auto respects claim backoffs

## What the niche offers (checked 2026-12-22)

- **NitroTyper** (https://nitrotyper.org/): Nitro Type auto typer with a
  Tampermonkey userscript plus native builds, human-like keystrokes, WPM and
  accuracy ranges, nitro use, five race modes (test, single, multi, advanced,
  pick-up), disqualification recovery and a reusable session config. Its
  feature list stops at racing and session control; it does not claim
  achievement rewards.
- **AutoTyper** Chrome extension
  (https://chromewebstore.google.com/detail/autotyper/opnknikopecmeofkhnclnodmlboapepn,
  ~20,000 users; review summary on
  https://chrome-stats.com/d/opnknikopecmeofkhnclnodmlboapepn): auto-racing,
  WPM ranges, accuracy range, live race view, reloads around the captcha after
  about 45 races. It has tier-locked speed presets and paid keys; the common
  complaints in its reviews are confusing tiers, paid features and race counts
  that drift.
- **NitroType Hacker** extension
  (https://chromewebstore.google.com/detail/nitrotype-hacker/bcdkobpkapodelknpbkgppibedhdecci):
  small auto-typing helper with speed, accuracy and delay settings and a
  popup; no reward or page automation.
- **Nitro Type Toolkit** and **Race Options** by Captain.Loveridge
  (https://greasyfork.org/en/scripts/570637-nitro-type-toolkit,
  https://greasyfork.org/en/scripts/567849-nitro-type-race-options): quality
  of life, shop leaks, shortcuts, overlays and stats; they read daily
  challenge progress but do not claim rewards.
- **Nitro Type Mod Suite**
  (https://chromewebstore.google.com/detail/nitro-type-mod-suite/dffhnncbpjpagpoljfianioidpajldni):
  race layouts, garage tools, expanded stats and StarTrack sync; it lists
  earned and unclaimed awards, but claiming stays manual on the site.
- **Nitro Type /achievements** (https://www.nitrotype.com/achievements): the
  list is split into category tabs (Summary, Gold Savings & Earnings, ...);
  every earned reward keeps its own Claim button until pressed.

No tool found in this search claims achievement rewards automatically, and
none of the auto typers leaves the race loop to collect them. nitro-wraith has
done that since 8.14.306 (one claim at a time through the site's own button,
human gap, API fallback), visits `/achievements` by itself between races since
8.29.0 and sweeps the category tabs since 8.30.0.

## Bugs found in 8.37.0

An HTTP 429 is the standard "too many requests" answer and clients are expected
to wait before retrying (RFC 6585 section 4, MDN
https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429).
nitro-wraith already stores a pause for that (`rateLimitMs`: 15 min) and for a
refused claim (`retryAfterMs`: 30 min), and the claim loop honours them while
it stays on the page (`achRemainingMs`). Full auto bypassed both:

1. **Return step overwrote the pause.** After a look, the return branch wrote
   `ACH_NEXT = now + autoReturnDelayMs + autoEveryMs`, about 10 minutes, on
   top of the stored 15-minute 429 pause or 30-minute refusal. The claim loop
   still refused to claim early because it falls back to `retryAt`, but the
   panel and `achAutoTick` schedule read only `ACH_NEXT`, so full auto went
   back to `/achievements` every 10 minutes during a 15- or 30-minute pause,
   and the full-auto row named the wrong "next check".
2. **The category sweep erased the pause.** When a claim was rate-limited on
   one category tab, `view.state` was `limited` with `left: 0`, so the planner
   said "return"; the sweep branch then opened the next category after setting
   `ACH_NEXT = 0` and rewriting the view as `waiting` with `retryAt: 0`. On
   the next tab `achRemainingMs()` saw no pause and sent another claim, which
   could draw another 429 on every remaining tab (up to `autoSweepMax`, 12).

## What shipped

- `achAutoNextLook(now, delayMs, everyMs, savedNextAt)` in
  `src/37-achievements.js`: the routine next look is `now + delay + every`
  (delay floored at 600 ms, default every 10 min); a saved backoff later than
  that is kept; a stale value, a smaller value or a value more than a day out
  is ignored.
- `src/90-queue.js`: the return branch passes `max(ACH_NEXT, retryAt)` to that
  helper instead of overwriting the timer. The sweep branch checks
  `view.state === 'limited' || view.state === 'error'`: in those states it
  keeps the saved `ACH_NEXT` and the `limited`/`error` view untouched, so the
  next category tab is read without sending a claim before the pause passes.
  An ordinary empty page still clears the timer and shows `waiting`.
- `tests/unit/ach-backoff.test.js` (5 checks) plus suite pin bumps to 8.37.0.

## Not verified

- No signed-in Nitro Type session was driven from this machine. The 429 path
  and the category sweep are covered by unit checks against the pure helpers
  and the shipped wiring, not by a live HTTP 429 from the site. The live claim
  route shape remains as documented in Round 76.
