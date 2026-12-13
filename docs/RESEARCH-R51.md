# Round 51 research

Date: 2026-12-13. These sources were read before the code changed.

## 1. Make the first screen a five-fact read

Source: Microsoft Learn, "Tips for designing a great Power BI dashboard"
https://learn.microsoft.com/en-us/power-bi/create-reports/service-dashboards-design-tips

Source: Office for National Statistics, "Dashboards"
https://service-manual.ons.gov.uk/data-visualisation/guidance/dashboards

What to borrow: put the few numbers that answer the first question in one view,
make the most important number larger than its label, and keep the rest in
detail views. The panel already has the values; the bug was that the race
number and state sat in a block with `display:none`. The fix shows site WPM,
accuracy, target, race number and state in one block. Average and band stay
available in the detail rows, not on the first screen.

Why it fits: a race overlay is read in under a second, so a missing race number
is not a small omission. It is the number that tells the player which race the
panel is describing.

## 2. One claim, even when two ticks arrive together

Source: Stripe, "Idempotent requests"
https://docs.stripe.com/api/idempotent_requests

Source: MDN, "Web Locks API"
https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API

What to borrow: repeated attempts must not repeat the side effect. A request
gets one key or one owner, and a second caller waits or returns the first
result. The queue has a tab lease for cross-tab work, but the claim box had no
in-process single-flight gate before the click timer existed. The fix adds one
owner flag and turns a second call into a no-op. The trace records the skip.

Why it fits: the box is a one-shot daily reward. A double click costs the
player a failed claim and hides the real cause in a wall of retries.

## 3. Keep the live readout quiet and accessible

Source: web.dev, "Optimize Interaction to Next Paint"
https://web.dev/articles/optimize-inp

Source: W3C WAI, "Understanding Success Criterion 4.1.3: Status Messages"
https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html

Source: W3C WAI, "Understanding Success Criterion 2.4.7: Focus Visible"
https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html

What to borrow: avoid large rendering work in a 4 Hz loop, change only the
nodes that carry new data, and expose state changes through a status region
without moving focus. The five-fact block uses the same values the loop already
paints, so it adds no second read. The setup button returns focus to itself and
reports its result in the existing health note.

Why it fits: the overlay runs beside a timed race. A clear first screen cannot
cost extra layout work or steal the keyboard from the game.
