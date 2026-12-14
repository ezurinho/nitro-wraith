# Round 57 research

Date: 2026-12-14. Sources were read before the code changed.

## 1. A week target share, not another best

Source: TypeFit, "The New TypeFit: A calmer typing surface and metrics that
coach you" <https://type.fit/blog/the-new-typefit-interface-and-metrics>.
It puts accuracy before speed and says a single best number does not show
whether the typing was steady. A share of races that met their own target
answers that question without a new chart.

Source: Nitro Wiki, "Stats" <https://nitro.fandom.com/wiki/Stats>. The game
already reports races, average speed and accuracy for the last 24 hours and
the season. A seven-day share adds the one fact the game omits: did the plan
hold, race after race?

Decision: add a flat **on target · 7 days** line next to **best today**. The
big number is the percentage. The note names `5 of 8 races`, so the reader can
check the maths. A race without a target is not a pass or a fail; it is not
counted.

## 2. One block, two facts

Source: Ryoku typing stats page
<https://github.com/Ryoku-dev/ryoku/blob/main/ryoku/shell/quickshell/keys/typing/TypingStatsPage.qml>.
It groups average, best, accuracy and time in one four-cell grid, with the
label above the number and one type scale.

Source: rickstaa, "Nitro Type - Race Info Footer"
<https://github.com/rickstaa/nitro-type-race-info-footer>. It puts the daily
challenges and the race stats in one compact footer instead of many floating
boxes.

Decision: the two lines share one two-column block. The percentage and the
best WPM use the same 15 px tabular number. The block stays two columns at the
race panel width, and a single visible line fills the full row.

## 3. The doctor must name the same fact

Source: W3C WAI, "Understanding Success Criterion 1.4.1: Use of Color"
<https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html>. A state must
not depend on colour alone; the words carry it.

Decision: the setup **history** row ends with the same share in words
(`63% on target`). A week without counted races leaves the old text alone. The
line has an `aria-label` with the raw count, and the percentage is not the only
signal.

## What this round does not change

- No new network call. The line reads the saved race rows.
- No change to the pacer, the target, the cap or any race input.
- The 360 px folded header still hides the line with the rest of the body.
