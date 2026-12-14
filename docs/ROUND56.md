# Round 56 research

Date: 2026-12-14. Sources read before the code changed.

## Sources

1. Plotly, "5 dashboard design mistakes that mislead users".
   <https://plotly.com/blog/dashboard-design-mistakes>
   A number without a named comparison invites a wrong reading. The label
   must say what the number is compared with.
2. UGA DASH, "Data visualizations".
   <https://dash.uga.edu/create-accessible-content/data-visualizations>
   Put the name and the value next to the marks. A direct label is better
   than a legend, and colour is never the only signal.
3. Office for National Statistics, "Overall considerations: principles".
   <https://service-manual.ons.gov.uk/data-visualisation/guidance/principles>
   Pick the one comparison the reader needs and show it in the chart text,
   not in a second screen.
4. W3C WAI, "Understanding Success Criterion 4.1.3: Status messages".
   <https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html>
   A value that changes without focus must reach assistive technology as
   text.

## Three ideas

### 1. Best today (shipped)

The race panel says how many races ran today and how the goal moves. It does
not say what the best race of the day was. Add one flat line under the goal:
`best today`, the best measured WPM and the gap to the target of that race,
in words (`+8 vs target`, `-4 vs target`, `on target`). A day without a race
hides the line. The value comes from the saved race rows, so a disqualification
is not a best and a race from yesterday is not today. The gap names its
comparison, as the Plotly guidance asks.

### 2. Target hit rate today (not shipped)

A second line could say `4 of 7 within 2 wpm`. It is useful, but the goal bar
and the form strip already answer "how close am I". A third number under the
counts would crowd the first screen at 360 px, so it stays out.

### 3. Seven-day form comparison (not shipped)

A `+3 wpm vs last 7 days` line would compare today with the week. It needs a
second average over the saved rows and a rule for a thin sample. The best
line gives the day one clear number first; the week comparison is a later
round.

## What this round changed

- `bestToday` in `src/32-history.js` is the one rule for the line and the
  doctor. It keeps the best measured WPM of the local day and the target of
  that same race.
- The Live panel shows the line under the daily goal. It is text, it has an
  `aria-label` and it is hidden until the first race of the day.
- The doctor gains a `history` row: it says how many saved races exist and the
  best of today. With no saved race the row is a warning, not a pass.
- The line is flat: a one-pixel rule, tabular figures, no gradient and no
  shadow. It fits the 356 px card and the folded 360 px header keeps it out.
