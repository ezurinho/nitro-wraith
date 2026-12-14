# Round 54 research

This round changes the Live first screen. The goal is a calm strip that reads at
330 px and at 300 px, with no gradient and no shadow.

## Sources

1. W3C, WCAG 2.2, Success Criterion 2.5.8 Target Size (Minimum).
   https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
   A pointer target is at least 24 by 24 CSS pixels. Use: every new control
   keeps a 24 px target. The goal bar is not a control.
2. W3C, WCAG 2.2, Success Criterion 2.4.13 Focus Appearance.
   https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html
   A focus ring is at least 2 CSS pixels and has 3:1 contrast. Use: the panel
   keeps its 2 px accent ring on every button.
3. MDN, `font-variant-numeric`.
   https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric
   `tabular-nums` gives every digit the same width. Use: the three race counts
   and the goal numbers do not move when a value changes.
4. MDN, `prefers-reduced-motion`.
   https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion
   The reduced motion setting removes non-essential motion. Use: the goal bar
   keeps its value and drops its transition.

## Three ideas

1. Replace the sentence `0 races today · 0 in the last 7 days · 0 day streak`
   with three equal cells. The numbers sit on one baseline, the labels sit
   under them, and the eye reads three counts in one look. At 300 px each cell
   is about 90 px, so the label is short: `today`, `7 days`, `streak`.
2. Put the saved daily goal under the race counts as a flat bar. The bar shows
   `races/goal`, the races left, and a reached state. It appears only when the
   garage has a goal, so the first screen stays quiet by default.
3. Treat the goal note as a status message, not as decoration. One short
   sentence says `13 to go today` or `goal reached today`, with
   `aria-live="polite"`, so a screen reader hears the change after a race.
