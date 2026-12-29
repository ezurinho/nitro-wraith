# Research: what makes the bot credible and what the panel still lacks

Working document. Each finding carries its source and the effect it had on the
code (or the gap it leaves open). What could not be measured is stated.

> Update 2026-11-25: the tables in sections 3 and 4 were checked
> against HEAD. The three realism gaps left by the first pass are
> closed; the accessibility item listed as pending is closed too. What is still
> open is modularity, not the model.

## 1. The site policy, in the site's own words

- Nitro Type **explicitly** bans botting and punishes it with a permanent
  ban, with no warning: «botting is not allowed and will result in an immediate
  lifetime ban» (`nitrotype.com/news/read/265`, 24/05/2024). The support page
  adds that the anti-cheat system «detects all cheaters and bans their
  accounts automatically» (`nitrotype.com/support`).
- The pattern that gives it away, according to community guides: **speed that is too
  consistent** and **accuracy that never fluctuates**. «If your typing speed is too
  consistent or your accuracy never fluctuates, the system flags the account for
  immediate review» (`mechanicaplay.blog/can-you-get-banned-from-nitro-type`).
  The other symptom is *ghosting*: you keep racing but disappear from the ranking.
- Conclusion for the design: the risk is not going fast — it is going **flat**. A
  fixed target with 10 samples of ±6 WPM and accuracy stuck at 97% is a
  signature, not a person.

## 2. What is «realistic» with numbers

| Fact | Value | Source |
| --- | --- | --- |
| Average typing speed | 51.6 WPM (sd 20.2) | keydrills.com/typing-statistics |
| Top 10% of typists | above 78 WPM | keydrills.com/typing-statistics |
| Above 100 WPM | ~1.3% of users | typelit.io/state-of-typing |
| Above 150 WPM | treated as an *outlier* in aggregates | typelit.io/state-of-typing |
| Uncorrected error | 1.17% of characters | keydrills.com/typing-statistics |
| Distribution | log-normal with a long right tail | typelit.io/state-of-typing |

Consequence: **230 WPM average is not a human number** for an account, no
matter how much its top is (a top can be a short, lucky race). That is
why the script aims not at the top but at 85% (`topShare`), and the ceiling at 97%
(`ceilingTopShare`): both are data **from the account itself**, not from the script, so
the same rule works for an account of 45 and for one of 230.

## 3. What the code already covers and what it does not

| Human trait | Status | Implementation |
| --- | --- | --- |
| Log-logistic per-key cadence (right tail) | done | `logLogistic` (Gonzalez et al. 2021) |
| Digraphs, word shape, punctuation pauses | done | `digraphFactor`, `wordShapeFactor` |
| Fatigue (+2%/h, cap 6%) | done | `fatigueFactor` |
| Errors on adjacent key, 1 error / N correct | done | `KEY_NEIGHBORS` |
| Short and long breaks between races | done | `CONFIG.breaks` |
| Ramp-up (25% per calibration) | done | `maxStepRatio` |
| Race-to-race accuracy drift | **done** | `rollRaceDrift()`: ±0.5 pts per race |
| Pace variation **within** the session | **done** | `rollRaceDrift()`: ±2 WPM per race, clipped to the band |
| Time of day / days without racing | **done** | `dayCurveAt()` and `35-calendar.js` (`restDaysPerWeek = 1`) |

The three gaps left by the first pass are closed. The race is no longer
the same picture: the batch target stays, but each race moves ±2
WPM and ±0.5 points of accuracy, and the calendar turns the bot off one day per week
by default. That breaks the flat signature without moving the calibrated average.

## 4. The panel against WCAG 2.2

Applicable to a game overlay with small text and dense controls:

- **2.5.8 Target Size (minimum)**: 24×24 CSS px per target, or enough
  spacing (`w3.org/WAI/WCAG22/Understanding/target-size-minimum`).
- **2.4.11 Focus Not Obscured** and **2.4.13 Focus Appearance**: focus cannot
  be covered by its own content or disappear (`w3.org/TR/WCAG22`).
- **2.3.3 / prefers-reduced-motion**: non-essential animation must be able to
  be turned off (`123designstudio.com/craft/wcag-accessibility-checklist`).
- **aria-live**: numbers that change by themselves (WPM, accuracy) have to
  be announced politely, not on every frame.

### Audit measured in this repo

Contrast calculated over the effective background `#0c110e` (contrast script, not
an impression):

| Token | Color | Contrast | AA normal text (4.5:1) |
| --- | --- | --- | --- |
| `--ink` | `#e9f7ef` | 17.25:1 | passes |
| `--ink-2` | `#cfe9db` | 14.82:1 | passes |
| `--dim` | `#7d9188` | 5.70:1 | passes |
| `--dim-2` | `#7f9389` | 5.84:1 | passes |
| `--acc` | `#35ea86` | 12.04:1 | passes |
| `--warn` | `#ffb340` | 10.68:1 | passes |
| `--bad` | `#ff6f6f` | 7.04:1 | passes |
| `--info` | `#63c8ff` | 10.19:1 | passes |

Closing that list against HEAD (2026-11-25):

| Measure | Current status |
| --- | --- |
| Minimum font size | 7.5 px is the system floor in `DESIGN.md`; there is no text below that. It is not raised to 9/10 px because the panel lives in 322 px and the change was already evaluated with the 24 captures. |
| `.gear` | 32 px wide; the 24×24 target of 2.5.8 is met. |
| `.sw` (switch knob) | The whole row is clickable; the 13 px knob is not the only target. It is documented, not a bug. |
| `prefers-reduced-motion` | Media query present in `79-panel-css.js` and in the garage; turns off non-essential animations. |
| `aria-live` on WPM/accuracy | Present in the LIVE region and in the panel state; numbers are announced in batches. |
| Visible focus | Instant `:focus-visible` rules on all controls; the bench keeps focus after an action. |

## 5. Derived backlog, in order of return

1. **Split `80-panel.js` and `90-queue.js`** (modularity): it is the debt that
   remains; `tools/panel-map.js --nested` already marks the functions without closures that
   can be extracted without touching their body.
2. **Read-only `ntcfg` manifest** (integration): Mod Menu 570117 already
   publishes `ntcfg:manifest:{id}` and propagates changes through `ntcfg:change`. Wraith
   has `window.NitroWraith`, but not that declarative contract. It is an ecosystem
   advantage, not a typing improvement.
3. **Native input** (out of scope): it would require a closed binary or
   `chrome.debugger`; it is not pursued. It is documented as a limit, not as a promise.
4. **Adoption and feedback** (product): 1 star/0 forks against 5,143
   installs of 536103. It is not fixed with code; it asks for current captures,
   a clear listing and a visible issues channel.
