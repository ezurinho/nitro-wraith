# NITRO WRAITH design system — Pit Wall

This is the locked system for every visual surface: the race panel, the garage
panel, the themes and the README captures. Every design change reads this file
first. A theme or landing-page recipe from outside this project does not
replace what is written here.

The product is a Tampermonkey userscript and a shadow-DOM overlay inside a game
page. It is not a website and not a marketing page.

## What it is

| Surface | Role |
| --- | --- |
| Race panel | 356 px wide overlay, bottom-right, glanceable in under a second while typing |
| Garage panel | Same skin; shows the queue, limits and the next race |
| Mini-HUD | Compact strip: WPM, accuracy, state |
| Seven themes | Carbon (default), Aurora, Sunset, Ice, Violet, RGB, Paper; one `data-theme` swap |
| README / releases | Screenshots from the harness, not mockups |

Pit Wall is a race-control board, not a generic dark dashboard. It borrows the
language of a pit wall timing screen: deep ink navy, warm chalk ink, signal
orange, a slanted number plate, a horizontal tab bar, a timing-board hero with
an accuracy ring, chamfered controls and a small checkered strip. Everything is
flat: solid fills, one-pixel rules, no gradient, no glow and no shadow.

Constraints that outrank taste:

- One userscript, no runtime dependencies, no webfonts (system stacks only).
- 60 fps budget during a race: repaint 4×/s, transforms and opacity only.
- Readable at 8–13 px on a dark overlay; the player looks at it mid-race.
- Every value shown is real account or race data. Never invent a metric, a
  streak, a rank or a testimonial.
- Nothing personal is hardcoded: no author name, handle, account id, path or
  token in the UI. Public repository URLs and package metadata are
  distribution identity, not product copy.

## Tokens

Tokens are declared in exactly two places: the `.panel` block of
`src/79-panel-css.js` (race panel) and the `.p` block of the garage sheet
inside `src/89-queue-garage-html.js`. The garage lives in its own shadow root,
so it repeats the same names and values instead of inheriting them; both
blocks are audited, and `tests/unit/palette.test.js` fails the build when a
themed palette drifts between the two sheets. The repo agent's `theme_tokens`
check runs the same comparison and `sync_theme_tokens` copies the panel tokens
into the garage. Carbon is the one hand-kept divergence: the garage carries it
in its base block with `--dim` raised for legibility over the race page, and
skips the tokens it never draws (`--card`, `--card-rule`, `--ink-on-acc`,
`--ink-warn-hi`, `--medal-1`/`2`/`3`).

Base palette (Carbon, the default):

- `--acc: #ff6b35` signal orange; `--acc-2: #ffc266` warm amber.
- `--ink: #f4efe2` chalk; `--ink-2: #d7d2c4`; `--dim: #9aa7b1`; `--dim-2: #8c99a3`.
- `--warn: #ffd166`; `--bad: #ff5470`; `--info: #56d9e8`.
- Panel background `#07121b`; timing-board cells `#0a1722`; `--bg-hi` deep
  ink navy, `--bg-lo` near-black blue.
- `--ink-on-acc: #12100c` dark ink on orange fills; Paper uses white on burnt
  orange.
- State inks are `color-mix()` over `--ink`, so each theme tints them. Theme
  blocks override accents and background only. Rules use `var(--…)` or an
  inline `color-mix()`; they do not write a font stack or a hex colour. Scrim
  whites and blacks (`rgba(255,255,255,…)`, `rgba(0,0,0,…)`) are depth layers
  over a themed background and are the accepted exception.

Paper is the opt-in light pit board: warm sand surfaces, dark ink `#1d1f1c`
and burnt orange `#b4400f`. The garage paper header stays `#f4f2eb` and the
paper tokens keep `--ink: #1d1f1c` and `--bg-hi: #fbfaf6`.

## Local API

`window.NitroWraith` is a frozen, read-only integration surface: `apiVersion`,
`version`, `getState()`, `getPrefs()` and `subscribe(fn)`. Snapshots are built
from live state and non-secret preferences; they never expose `player_token`,
passwords or account identifiers. The top-level facade is installed once and
delegates to the newest race-frame instance, so subscriptions survive frame
reloads. `subscribe()` emits the current snapshot immediately and then only on
a changed signature; the equivalent top-level event is `nitro-wraith:state`.
No setter, remote loader or external code execution is part of this contract.

## Type

Type uses one family, no webfonts: `Bahnschrift, DIN Alternate, Aptos Display, Segoe UI
Variable Display, Segoe UI, system-ui, sans-serif`. Labels are uppercase
condensed caps with 0.04–0.19 em tracking; body copy stays in sentence case.
`--font-mono` points at `var(--font-ui)` so the sheet keeps the one-family
design floor. Every changing figure uses `font-variant-numeric: tabular-nums`
so digits never reflow while updating.

## Layout and components

- **Header**: slanted orange number plate with a dark W, uppercase wordmark
  `NITRO WRAITH`, version in mono, race badge with an orange left rule, Simple
  / Advanced chip and collapse button.
- **Horizontal tab bar**: the rail is a row under the chips. Each tab shows
  its icon and its label (`Live`, `Tune`, `Log`, `Info`) and an orange
  underline glides between them. Simple mode hides the bar and shows Live.
- **Timing-board hero**: the live WPM is the big mono number on a bordered
  cell with an orange left rule. Average, target, band and accuracy sit in a
  2×2 grid; the accuracy cell carries an SVG ring (`pathLength="100"`) painted
  from the live accuracy value.
- **Warm-up and sectors**: while the session ramp is active, a flat
  `warm-up` line shows the step and the real ramp target; the progress bar
  has four 1 px ticks that split it into five sectors. Short viewports hide
  the ramp line so the actions stay on screen, and mobile heights use
  `100dvh` with the `100vh` fallback.
- **Presets**: five one-click buttons (`Warm-up`, `Daily`, `Ranked`,
  `Marathon`, `Low-end`) live under the chips, at the top of Tune and in the
  garage. The active preset is solid orange with dark ink; every button is a
  small chamfered plate (`clip-path` polygon) and saves every setting at once.
- **Cards and controls**: square 2 px corners, thick section rules, chamfered
  primary Pause button, angular secondary buttons and switches. No gradients,
  no shadows, no glass blur.
- **Footer**: neutral `NITRO WRAITH · MIT` with a checkered strip, the status
  line, the repo agent line and the compact HUD facts. The short viewport
  hides the brand line and keeps the agent line on one row.
- **Garage**: same plate, palette, horizontal preset strip, timing-board
  hero cells and neutral footer. The sheet scrolls inside itself on short
  windows with a sticky header.
- **First run**: the waiting banner reads `Sign in to Nitro Type, pick a
  preset, press Start.` and Info opens with a four-step first-run card.

## Motion

- Three levels on the panel root (`data-motion`), picked in TUNE and stored with
  the other visual prefs: **calm** keeps only colour transitions, **standard**
  adds the short entrances and hover feedback, **full** (default) also runs the
  ambient loops while a race is live.
- Entrances and feedback: durations ≤ 250 ms; `transform`/`opacity` only.
- The accuracy ring changes its `stroke-dasharray` with a short transition;
  no layout property animates.
- Ambient loops (header scan, status ring, mark glow, progress sheen) run only
  with `data-state="running"` and `data-motion="full"`, never on an idle panel.
- Never `transition: all`, never animate `width`, `height`, `top` or `left`
  (progress bars use `scaleX`).
- Every animation has a `prefers-reduced-motion: reduce` kill switch that wins
  over all three levels; content is visible with animation off.
- Motion explains state (a value changed, a card arrived); it never decorates an
  idle panel. Idle ticks perform zero DOM writes.

## Accessibility floor

- Small text ≥ 4.5:1 against its own background in all seven themes
  (`tests/live/live.test.js` probes the computed colours of the race panel and
  the garage sheet, composes the real surfaces and pins RGB to its worst hue).
- `:focus-visible` is instant and visible on every control; no focus traps.
- State is never colour-only: the dot/chip carries a label and the health card
  spells state out in text. The active preset carries `aria-pressed`.
- Reduced motion, keyboard shortcuts and the diagnostic report stay available.
- Controls keep at least a 34 px touch height in the tab bar and the preset
  buttons keep readable labels down to 300 px.
- Touch controls use `touch-action: manipulation` and a transparent tap
  highlight: pan and pinch zoom stay, double-tap zoom and its click delay go.
  The micro break state names itself in the context banner.

## Design checks

The design floor is enforced by the project's own tests. These are the rules
that matter for a shadow-DOM overlay; landing-page rules do not apply.

| Rule | Status |
| --- | --- |
| Tokens for colours and fonts | Enforced: one UI stack and one mono stack in the sheet, both tokens; `live.test.js` scans the built CSS |
| No `transition: all`, no width/height/top/left animation | Enforced: bars use `scaleX`; `live.test.js` scans the CSS |
| No gradients or shadows | Enforced: `tests/unit/flat-panel.test.js` scans every source fragment and the built userscript |
| `:focus-visible` everywhere | Enforced: every control styles an instant outline, `live.test.js` checks the sheet carries it, and the browser suite keeps keyboard focus after a control action |
| Reduced-motion fallback | Enforced: media query at the top of the panel sheet |
| No invented metrics | Enforced by product rule: all values come from the session |
| Pit Wall identity | Enforced: `tests/unit/pit-wall.test.js` pins the palette, plate, tab bar, accuracy ring, chamfered presets and neutral footer |
| Repo for everyone | Enforced: `tests/unit/repo-for-everyone.test.js` bans personal branding and checks first-run copy |
| Render audit | The browser suite plays this role: Chrome checks, visual baselines and the Firefox/WebKit smoke |

### Waivers on the record

1. **Tracked capitals.** Card heads, chips, tab labels, preset names and the
   wordmark use uppercase + 0.06–0.19 em tracking. This is the Pit Wall
   telemetry convention and is limited to labels, never body copy.
2. **Middle-dot meta.** Dense readouts such as `107.0 · 98.7%` and
   `avg · target · top` join numbers with a middle dot. These are fixed-order
   telemetry fields with title text, not marketing meta lines.
3. **Status dot.** The dot is not decorative: it encodes running / paused /
   break and every state also carries a label or a health line.
4. **`100vw`.** The panel uses `max-width: calc(100vw - 32px)` (and wider
   insets on phones) so the overlay fits small screens.
5. **RGB theme hue cycle.** The RGB theme is a live hue rotation on the accent
   and title, implemented with an animated custom property and a flat border,
   not a gradient. It is the one theme the player picks to see hue cycling;
   the default Carbon is calm and orange.
6. **Colour literals.** The CSS audit counts the `.panel` token declarations,
   the six theme accent overrides, the Paper light block and the `rgba` scrims
   as literals. Those are the declaration sites; rules outside the token and
   theme blocks use `var(--…)` or `color-mix()`.
7. **CSS stamp.** The sheet lives inside the userscript and is injected into a
   shadow root; there is no exported page to stamp.
8. **Chamfered clip-path.** Presets and the primary Pause button use
   `clip-path: polygon()` for the Pit Wall plate shape. The focus ring is drawn
   outside the clip on the button's outline, so keyboard focus stays visible.

New waivers go here, one line of reason each. A gate is never waived silently.
