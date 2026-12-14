# Round 59 research

Date: 2026-12-14. Sources were read before the code changed.

## 1. The run now, beside the share of the week

Source: microcharts.dev, "StreakSpark"
<https://microcharts.dev/docs/charts/streak-spark>. It turns a pass/fail
history into runs, keeps the current run last and marks the record, so "are we
near our best" reads without counting. The panel has the share of a week and
the best of a day; it does not say whether the plan holds right now.

Source: Data Viz Today, episode 23
<https://dataviztoday.com/shownotes/23>. A streak view earns its place when it
answers a question the plain series does not. Here the question is "is the run
alive?" and the answer is one number.

Decision: add a flat **target run** line. The number is the races in a row that
met their own target, ending at the latest counted race of the last seven local
days. The note is `in a row · best N`, so a run of zero still reports the best
of the week. A race below its target breaks the run. A race without a target is
not a break and not a pass: it is not counted.

## 2. One scale and direct labels

Source: Office for National Statistics, "Overall considerations: principles"
<https://service-manual.ons.gov.uk/data-visualisation/guidance/principles>.
Pick the one comparison the reader needs and put the label next to the value.

Decision: the new line uses the same 15 px tabular number as the other two,
one pixel of rule and the same muted label. The words name the comparison; the
number does not rely on colour.

## 3. The doctor must be true before the first race

Source: W3C WAI, "Understanding Success Criterion 4.1.3: Status messages"
<https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html>. A status
that changes is text, not a colour or a shape alone.

Decision: the setup **history** row used today's best as proof of history. On a
new day, with a week of saved races and no race yet, it said
`no saved races yet` and dropped the score by one. The row now counts the saved
rows, says `none today` while the day has no race, and adds `run N`.

## Layout

The block keeps two columns. A third line takes the full row when the number of
visible lines is odd, so no empty cell sits beside it at the 356 px panel width.

## What this round does not change

- No new network call. The line reads the saved race rows.
- No change to the pacer, the target, the cap or any race input.
- The folded 360 px header still hides the body lines with the rest of the card.
