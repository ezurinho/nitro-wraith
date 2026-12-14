# Round 55 research

Date: 2026-12-14. This note comes before the code.

## Sources

1. Nitro Type, the race game and the guest/race pages. https://www.nitrotype.com/
   The race screen is the place where the user watches the track, the text and
   the race number. A panel must stay out of that area and stay quick to read.
2. W3C WAI, Understanding Success Criterion 4.1.3: Status Messages.
   https://www.w3.org/WAI/WCAG22/Understanding/status-messages
   A changing status is announced with a live region, not with focus theft.
3. Carbon Design System, Status indicators.
   https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators
   Status needs text or shape as well as color; the text is the source of truth.
4. U.S. Web Design System, Typography.
   https://designsystem.digital.gov/typography
   Keep running text at a comfortable size; use small type only for short
   companion text.
5. Greasy Fork, Nitro Type - Race Options.
   https://greasyfork.org/en/scripts/567849-nitro-type-race-options
   Other Nitro Type userscripts focus on the race text. A control panel should
   not compete with the race text or the car.

## Three own ideas for NITRO WRAITH

1. **Setup readiness strip.** Put one flat strip under the panel chips:
   `setup 5/6 · account`. The strip runs the same doctor as Check my setup,
   names the first failed fact and opens the show. It uses text and a small
   square, so color is not the only signal. It stays hidden when the panel is
   folded at 360 px.
2. **Health score with one next step.** The Health center gets a large
   `5 of 6` score and the first failed row above the detail rows. The existing
   rows stay. The button still runs the check; the note is a polite live
   region. A test reads the pure score, not the DOM only.
3. **Garage setup row.** The garage gets a `setup` row between state and afk.
   It is read from the same facts, names `5/6` and stays hidden when the garage
   is folded. This gives the garage a real status line without a second dialog.

## Decision

Implement idea 1 and 2, and the garage row from idea 3. Keep the flat paper
surface, the 356 px panel, 13 px row labels and no gradients or shadows. The
score is a count of the six setup facts. A failed fact is named in text; a pass
is not color-only. The strip has a button label and a title; the score has a
live region. The strip is hidden in the folded header, so the 360 px fit does
not change.

## What this round does not change

- The pace target, cap, accuracy band, sizing, order path or live trading state.
- The release tag v8.14.279 and v8.14.278.
- The panel width, fold threshold or screenshot evidence from 8.14.279.
