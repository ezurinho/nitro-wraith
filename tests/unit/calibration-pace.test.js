'use strict';

/*
 * The calibration rules are pure functions in `src/24-pace.js`. This bank
 * proves them without a browser. The target comes from the account average and
 * top only: no floor, no saved band and no constant can stand in for a read.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

function build(overrides = {}) {
  const CONFIG = {
    wpm: { hardCap: 300, ...(overrides.wpm || {}) },
    calibration: {
      minWpm: 15,
      halfWidth: 6,
      rampRaces: 5,
      maxStepRatio: 1.25,
      recoveryTopMin: 80,
      recoveryTopRatio: 0.48,
      recoveryTopCap: 110,
      recoveryTopJumpRatio: 1.25,
      ...(overrides.calibration || {}),
    },
  };
  const utils = loadFragment('20-utils.js', ['clamp', 'wpmInt', 'dayKey', 'dailyRaceCounts', 'pruneDailyRaces', 'DAILY_RACES_KEEP']);
  const pace = loadFragment('24-pace.js', [
    'accountTarget',
    'accountBand',
    'statsFromText',
    'summaryAccountStats',
    'lockedSessionTarget',
    'repairedSessionTarget',
    'readCloseEnough',
    'racePlanFor',
    'wpmRangeFor',
    'topPaceTarget',
    'recoveryPaceFloor',
    'effectivePaceCenter',
    'sessionTargetBounds',
    'clampSessionTarget',
    'finalTargetFor',
    'usableTop',
    'clampManualTarget',
    'boundRangeToTop',
    'sessionTargetFor',
    'raceTargetFromRow',
    'mistakeRate',
    'typingMsForAccepted',
    'acceptedMsForTyping',
    'siteDelayScaleStep',
    'climbedCenter',
    'paceRampTarget',
    'paceDriftFor',
    'accuracyBandFor',
    'accuracySeriesFor',
    'accuracySessionGoal',
    'accuracyGoalAt',
    'accuracyOffsetFor',
    'countersBelongToAccount',
  ], { CONFIG, ...utils });
  return { ...utils, ...pace };
}

test('the target is 85% of the top, not 15% below the gap', () => {
  const d = build();
  assert.equal(d.accountTarget(15, 230), 196);
  assert.equal(d.accountTarget(135, 230), 196);
  assert.equal(d.accountTarget(145, 230), 196);
  assert.equal(d.accountTarget(200, 205), 201);
  assert.equal(d.accountTarget(228, 230), 228);
  assert.equal(d.accountTarget(60, 62), 60);
  assert.equal(d.accountTarget(90, 230), 196);
  assert.equal(d.topPaceTarget(230, 15), 196);
  assert.equal(d.topPaceTarget(230, 135), 196);
});

test('no average or no top means no target, never the 15 floor', () => {
  const d = build();
  assert.equal(d.accountTarget(0, 230), 0);
  assert.equal(d.accountTarget(135, 0), 0);
  assert.equal(d.accountTarget(15, 0), 0);
  // A top that is not above the average is not a ceiling: discard it.
  assert.equal(d.accountTarget(135, 135), 0);
  assert.equal(d.accountTarget(135, 100), 0);
  assert.equal(d.usableTop(100, 135), 0);
  const empty = d.sessionTargetBounds(0, 0);
  assert.equal(empty.floor, 0);
  assert.equal(empty.ceiling, 0);
  assert.equal(d.clampSessionTarget(50, 0, 0), 0);
  assert.equal(d.finalTargetFor(0, 230), 0);
  assert.equal(d.sessionTargetFor(0, 230), 0);
  assert.equal(d.sessionTargetFor(15, 0), 0);
});

test('a saved band cannot move the target', () => {
  const d = build();
  // The saved target is ignored: the account numbers decide every time.
  assert.equal(d.finalTargetFor(15, 230), 196);
  assert.equal(d.finalTargetFor(135, 230), 196);
  assert.equal(d.sessionTargetFor(15, 230), 196);
  assert.equal(d.sessionTargetFor(135, 230), 196);
});

test('the page labels are parsed, not guessed', () => {
  const d = build();
  const twoLines = d.statsFromText('Average Speed\n135 WPM\nBest Speed\n230 WPM');
  assert.equal(twoLines.length, 2);
  assert.equal(twoLines.find((item) => item.kind === 'average').value, 135);
  assert.equal(twoLines.find((item) => item.kind === 'top').value, 230);
  const sameLine = d.statsFromText('AVG. SPEED 89 WPM\nBEST SPEED 230 WPM');
  assert.equal(sameLine.find((item) => item.kind === 'average').value, 89);
  assert.equal(sameLine.find((item) => item.kind === 'top').value, 230);
  const oneNumber = d.statsFromText('Races 49,226\nAccuracy 98.7%\nAverage WPM 135');
  assert.equal(oneNumber.length, 1);
  assert.equal(oneNumber[0].kind, 'average');
  assert.equal(oneNumber[0].value, 135);
  assert.equal(d.statsFromText('Best Speed —').length, 0);
  const inline = d.statsFromText('Average Speed 135 WPM Best Speed 230 WPM');
  assert.equal(inline.find((item) => item.kind === 'average').value, 135);
  assert.equal(inline.find((item) => item.kind === 'top').value, 230);
  const reversed = d.statsFromText('Best Speed 230 WPM Average Speed 135 WPM');
  assert.equal(reversed.find((item) => item.kind === 'average').value, 135);
  assert.equal(reversed.find((item) => item.kind === 'top').value, 230);
  const stacked = d.statsFromText('Average\n135 WPM\nBest\n230 WPM');
  assert.equal(stacked.find((item) => item.kind === 'average').value, 135);
  assert.equal(stacked.find((item) => item.kind === 'top').value, 230);
  const colon = d.statsFromText('Avg: 135\nTop: 230');
  assert.equal(colon.find((item) => item.kind === 'average').value, 135);
  assert.equal(colon.find((item) => item.kind === 'top').value, 230);
  const unitLine = d.statsFromText('AVERAGE\nWPM\n135\nBEST\nWPM\n230');
  assert.equal(unitLine.find((item) => item.kind === 'average').value, 135);
  assert.equal(unitLine.find((item) => item.kind === 'top').value, 230);
  // The live profile prints the value before the label on the same line.
  const liveLine = d.statsFromText('135 WPM Avg Speed\n230 WPM Top Speed');
  assert.equal(liveLine.find((item) => item.kind === 'average').value, 135);
  assert.equal(liveLine.find((item) => item.kind === 'top').value, 230);
});

test('the live summary rows give the average, accuracy and top', () => {
  const d = build();
  const summary = d.summaryAccountStats({
    racingStats: [
      { board: 'daily', played: 12, typed: 6000, errs: 60, secs: 300 },
      { board: 'alltime', played: 500, typed: 100000, errs: 2000, secs: 6000 },
    ],
    lessonStats: [
      { lessonID: 1, total: 10, avgScore: 80, avgAcc: 97, highestScore: 150 },
      { lessonID: 2, total: 5, avgScore: 60, avgAcc: 96, highestScore: 230 },
    ],
  });
  assert.equal(Math.round(summary.wpm), 200);
  assert.equal(Math.round(summary.accuracy), 98);
  assert.equal(summary.top, 230);
  assert.equal(summary.races, 500);
  // Without an alltime board the largest board is used.
  const fallback = d.summaryAccountStats({
    racingStats: [
      { board: 'daily', played: 2, typed: 1000, errs: 10, secs: 60 },
      { board: 'weekly', played: 40, typed: 40000, errs: 400, secs: 2400 },
    ],
    lessonStats: [{ highestScore: 120 }],
  });
  assert.equal(Math.round(fallback.wpm), 200);
  assert.equal(fallback.top, 120);
  assert.equal(fallback.races, 40);
  // The old guessed shape still works through the picker, not this helper.
  assert.equal(d.summaryAccountStats({ stats: { wpm: 112, highestSpeed: 230 } }), null);
  assert.equal(d.summaryAccountStats(null), null);
  assert.equal(d.summaryAccountStats('junk'), null);
  assert.equal(d.summaryAccountStats({ racingStats: [], lessonStats: [] }), null);
  // A junk row is ignored instead of becoming a target.
  assert.equal(d.summaryAccountStats({ racingStats: [{ board: 'alltime', typed: 0, secs: 0 }] }), null);
});

test('the session target stays fixed when a later read differs', () => {
  const d = build();
  assert.equal(d.lockedSessionTarget(216, 135, 230), 216);
  assert.equal(d.lockedSessionTarget(216, 60, 230), 216);
  assert.equal(d.lockedSessionTarget(0, 135, 230), 196);
  // An old install with a saved 25 is repaired by the first good read.
  assert.equal(d.repairedSessionTarget(25, 135, 230), 196);
  assert.equal(d.repairedSessionTarget(0, 135, 230), 196);
  assert.equal(d.repairedSessionTarget(216, 135, 230), 196);
  assert.equal(d.repairedSessionTarget(200, 135, 230), 196);
  assert.equal(d.repairedSessionTarget(25, 0, 0), 25);
  assert.equal(d.readCloseEnough(135, 155), true);
  assert.equal(d.readCloseEnough(135, 170), false);
  assert.equal(d.readCloseEnough(230, 180), false);
});

test('no race plans above target plus 2% and none under the average', () => {
  const d = build();
  assert.equal(d.racePlanFor(196, 135, 0), 196);
  assert.equal(d.racePlanFor(196, 135, -10), 187);
  assert.equal(d.racePlanFor(196, 135, -120), 187);
  assert.equal(d.racePlanFor(196, 135, -200, 15, 223), 187);
  assert.ok(d.racePlanFor(196, 135, -200) >= 136);
  assert.equal(d.racePlanFor(60, 60, -9), 60);
  assert.equal(d.racePlanFor(0, 135, 0), 0);
});

test('the band sits around the target inside the account bounds', () => {
  const d = build();
  const central = d.accountBand(135, 230);
  assert.equal(central.center, 196);
  assert.equal(central.min, 186);
  assert.equal(central.max, 200);
  const beginner = d.accountBand(15, 230);
  assert.equal(beginner.center, 196);
  assert.deepEqual([beginner.min, beginner.max], [186, 200]);
  const noRoom = d.accountBand(228, 230);
  assert.equal(noRoom.center, 228);
  assert.deepEqual([noRoom.min, noRoom.max], [228, 230]);
  const small = d.accountBand(60, 62);
  assert.equal(small.center, 60);
  assert.deepEqual([small.min, small.max], [60, 61]);
  assert.equal(d.accountBand(0, 230), null);
  assert.equal(d.accountBand(135, 0), null);
  assert.equal(d.accountBand(135, 135), null);
});

test('a manual value is bounded by the read account and never sets the target', () => {
  const d = build();
  assert.equal(d.clampManualTarget(119, 230, 135), 136);
  assert.equal(d.clampManualTarget(119, 62, 45), 62);
  assert.equal(d.clampManualTarget(300, 230, 135), 230);
  assert.equal(d.clampManualTarget(140, 230, 135), 140);
  assert.equal(d.clampManualTarget(119, 230, 0), 0);
  assert.equal(d.clampManualTarget(119, 0, 135), 0);
  // The formula decides even while a manual value is saved.
  assert.equal(d.sessionTargetFor(135, 230), 196);
  const painted = d.boundRangeToTop({ min: 54, max: 66, center: 57 }, 62, 45);
  assert.equal(painted.min, 54);
  assert.equal(painted.max, 62);
  const above = d.boundRangeToTop({ min: 113, max: 120, center: 119 }, 62, 45);
  assert.equal(above.min, 62);
  assert.equal(above.max, 62);
});

test('a 196 manual band is still 190-202', () => {
  const d = build();
  const range = d.wpmRangeFor(196);
  assert.equal(range.min, 190);
  assert.equal(range.max, 202);
  assert.equal(range.center, 196);
});

test('the accepted-time model round-trips for every plausible accuracy', () => {
  const d = build();
  for (const accuracy of [96, 97, 98, 99]) {
    const typing = d.typingMsForAccepted(61.22, accuracy, 195);
    const accepted = d.acceptedMsForTyping(typing, accuracy, 195);
    assert.ok(Math.abs(accepted - 61.22) < 1e-9, `${accuracy}%: ${accepted}`);
  }
  assert.ok(d.mistakeRate(100) === 0);
  assert.ok(Math.abs(d.mistakeRate(97) - 0.03) < 1e-12);
});

test('the finish path calibrates against the target saved on the race row', () => {
  const d = build();
  assert.equal(d.raceTargetFromRow({ target: 216 }, 198), 216);
  assert.equal(d.raceTargetFromRow({}, 198), 198);
  assert.equal(d.raceTargetFromRow(null, 198), 198);
});

test('the session ramp starts at the target, rises smoothly and holds', () => {
  const d = build();
  const goals = [1, 2, 3, 4, 5].map((race) => d.paceRampTarget(190, 216, race, 5));
  assert.equal(goals[0], 190);
  assert.equal(goals[4], 216);
  assert.deepEqual(goals, [...goals].sort((a, b) => a - b), 'never goes backwards');
  assert.equal(d.paceRampTarget(190, 216, 9, 5), 216, 'holds after the ramp');
});

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test('a simulated session reaches the target and holds it', () => {
  const d = build();
  const random = seeded(20261207);
  const goals = [];
  for (let race = 1; race <= 40; race++) {
    const base = d.paceRampTarget(190, 216, race, 5);
    goals.push(base + d.paceDriftFor(base, random));
  }
  const held = goals.slice(10);
  const average = held.reduce((sum, value) => sum + value, 0) / held.length;
  assert.ok(goals[0] <= 192, `first race started at ${goals[0]}`);
  assert.ok(Math.abs(average - 216) / 216 < 0.03,
    `held average ${average.toFixed(1)} is not within 3% of 216`);
  assert.ok(goals.some((value) => value < 200), 'the session includes a slower race');
  assert.ok(new Set(goals.slice(10)).size >= 3, 'the held pace is not one constant number');
});

test('race drift has normal, dip and slow-race bands proportional to speed', () => {
  const d = build();
  assert.equal(d.paceDriftFor(216, () => 0.5), 0);
  assert.ok(d.paceDriftFor(216, () => 0.10) <= -6, 'a dip should be a few WPM');
  assert.ok(d.paceDriftFor(216, () => 0.01) < -18, 'a slow race should be clearly slower');
  assert.ok(d.paceDriftFor(57, () => 0.10) > -6, 'a 57 WPM account does not lose 18 WPM');
});

test('accuracy comes from the account history, not a fixed 97', () => {
  const d = build();
  const steady = d.accuracyBandFor(98.7, [{ acc: 98.6 }, { acc: 98.8 }, { acc: 98.7 }]);
  const variable = d.accuracyBandFor(96.4, [{ acc: 95.8 }, { acc: 97.0 }, { acc: 96.2 }]);
  assert.ok(steady && steady.min >= 88 && steady.max <= 98, JSON.stringify(steady));
  assert.notEqual(steady.center, variable.center);
  assert.ok(variable.max - variable.min >= steady.max - steady.min, 'a noisy history gets a wider band');

  const first = d.accuracySeriesFor(steady, 10, 7);
  const second = d.accuracySeriesFor(steady, 10, 19);
  assert.notDeepEqual(first, second, 'two sessions cannot share one constant accuracy');
  assert.ok(first.every((value) => value >= steady.min && value <= steady.max));
  assert.ok(new Set(first).size >= 3, 'the whole-point series varies inside the band');
  assert.ok(first.every((value) => Number.isInteger(value)), 'accuracy targets are whole points');
  assert.ok(d.accuracyGoalAt(steady, first[0], 0.5, 0.4, 0.2) <= steady.max);
});

test('twenty races do not collapse onto one accuracy integer', () => {
  const d = build();
  const band = { min: 88, max: 98 };
  const goals = d.accuracySeriesFor(band, 20, 3);
  const values = goals.map((goal, index) => {
    const roll = ((index * 37 + 11) % 100) / 100;
    return d.accuracyGoalAt(band, goal, d.accuracyOffsetFor(roll), 0, index / 20);
  });
  assert.ok(values.every((value) => Number.isInteger(value) && value >= 88 && value <= 98), values.join(','));
  assert.ok(new Set(values).size > 1, `all twenty races read ${values[0]}`);
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  const most = Math.max(...counts.values());
  assert.ok(most <= 12, `one integer covers ${most}/20 races: ${values.join(',')}`);
  assert.ok(values.some((value) => value <= 91), 'a low tail appears');
  assert.ok(values.some((value) => value >= 97), 'a high value appears');
  assert.ok(values.reduce((sum, value) => sum + value, 0) / values.length >= 92, 'the mean stays human');
});

test('the site pace correction reaches the site target in a few races', () => {
  const d = build();
  const target = 216;
  let scale = 1;
  const siteFor = (value) => target * 0.72 / value;
  const first = siteFor(scale);
  for (let race = 0; race < 4; race++) scale = d.siteDelayScaleStep(scale, siteFor(scale), target);
  const settled = siteFor(scale);
  assert.ok(first < 160, `the gap starts near 155, got ${first.toFixed(1)}`);
  assert.ok(settled >= target * 0.95, `the site reaches the 95% band, got ${settled.toFixed(1)}`);
  assert.ok(settled <= target * 1.08, `the correction does not overshoot, got ${settled.toFixed(1)}`);
  assert.equal(d.siteDelayScaleStep(1, 0, target), 1, 'no site reading means no correction');
  assert.ok(d.siteDelayScaleStep(1, 400, target) >= 1, 'a faster site slows the engine');
});

test('saved session counters are rejected for another account', () => {
  const d = build();
  assert.equal(d.countersBelongToAccount({ account: 'alice' }, 'alice'), true);
  assert.equal(d.countersBelongToAccount({ account: 'alice' }, 'bob'), false);
  assert.equal(d.countersBelongToAccount({ account: 'alice' }, ''), false);
  assert.equal(d.countersBelongToAccount({}, ''), true);
  assert.equal(d.countersBelongToAccount(null, 'alice'), false);
});

test('the daily race counter resets at local midnight and totals seven days', () => {
  const d = build();
  const map = { '2026-12-08': 4, '2026-12-07': 3, '2026-12-02': 2, '2026-12-01': 9, '2026-11-30': 1 };
  const late = d.dailyRaceCounts(map, new Date(2026, 11, 8, 23, 59));
  assert.equal(late.today, 4, 'the 8th counts 4');
  assert.equal(late.week, 9, 'the 2nd to the 8th counts 9');
  assert.equal(late.streak, 2, 'the 7th and 8th are a two-day streak');
  const midnight = d.dailyRaceCounts(map, new Date(2026, 11, 9, 0, 0));
  assert.equal(midnight.today, 0, 'a new local day starts at zero');
  assert.equal(midnight.week, 7, 'the 3rd to the 9th counts 7');
  assert.equal(midnight.streak, 0, 'a new day with no race breaks the streak');
  assert.equal(d.dayKey(new Date(2026, 11, 9, 0, 0)), '2026-12-09');
  assert.equal(d.dailyRaceCounts({}, new Date(2026, 11, 9)).today, 0);
});

test('a day streak is not cut by the saved window', () => {
  // The map used to keep nine days, so a 12-day streak printed 9.
  const d = build();
  const map = {};
  for (let back = 0; back < 12; back += 1) {
    map[d.dayKey(new Date(2026, 11, 13 - back, 12, 0))] = 1;
  }
  const kept = d.pruneDailyRaces(map);
  assert.equal(Object.keys(kept).length, 12, 'a year is kept, not nine days');
  assert.equal(d.DAILY_RACES_KEEP, 366);
  assert.equal(d.dailyRaceCounts(kept, new Date(2026, 11, 13, 12, 0)).streak, 12);
});

test('the week line compares with the seven days before it', () => {
  const d = build();
  const map = { '2026-12-13': 2, '2026-12-12': 3, '2026-12-10': 5,
    '2026-12-06': 5, '2026-11-30': 4 };
  const counts = d.dailyRaceCounts(map, new Date(2026, 11, 13, 12, 0));
  assert.equal(counts.week, 10, 'the 7th to the 13th carries 2 + 3 + 5');
  assert.equal(counts.previousWeek, 9, 'the 30th and the 6th are the week before');
  assert.equal(counts.weekDelta, 1);
});

test('the best day is the busiest saved day', () => {
  const d = build();
  const map = { '2026-12-13': 2, '2026-12-01': 11, '2025-12-20': 8 };
  assert.equal(d.dailyRaceCounts(map, new Date(2026, 11, 13, 12, 0)).best, 11);
});

test('junk keys do not push a real day out of the window', () => {
  const d = build();
  const kept = d.pruneDailyRaces(
    { '2026-12-13': 1, 'not-a-day': 5, '2026-12-12': 2 }, 2);
  assert.deepEqual(Object.keys(kept).sort(), ['2026-12-12', '2026-12-13']);
});

summary('calibration pace');
