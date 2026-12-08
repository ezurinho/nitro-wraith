/* =============================================================================
 * 35. CALENDARIO
 *
 * An account that runs 24/7 for weeks is a stronger signature than a high WPM:
 * human activity models have a long tail and periodic peaks (docs/RESEARCH.md,
 * section 4). Only the daytime curve lives here, with no disk state: a human
 * performs worse at dawn and slightly worse at night; the range (under 5%)
 * comes from real typing literature, not a guess.
 *
 * There are no rest days: the calendar cannot stop the queue. The queue
 * decides; the calendar only adjusts the pace to the hour.
 * ========================================================================== */

// Local date as YYYY-MM-DD. Local on purpose: the pace follows the typer's
// calendar, not UTC.
function localDayKey(at = Date.now()) {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Cosine daytime curve: 1 at early midday and 0.95 at dawn. The extremes are
// at 13:30 and 01:30, where the literature places the best and worst typing
// hours.
function dayCurve(hour) {
  const hourOfDay = clamp(Number.isFinite(Number(hour)) ? Number(hour) : 12, 0, 24);
  const phase = (2 * Math.PI * (hourOfDay - 13.5)) / 24;
  const factor = 1 - ((1 - Math.cos(phase)) / 2) * 0.05;
  return Math.round(factor * 1000) / 1000;
}

function dayCurveAt(at = Date.now()) {
  const date = new Date(at);
  return dayCurve(date.getHours() + date.getMinutes() / 60);
}
