'use strict';

/*
 * Las reglas de calibracion son puras y viven en `src/24-pace.js`: este banco
 * las prueba sin navegador, con lo que se publica. Si una vuelve a atar el
 * objetivo a la media (el 1.08x de 8.14.152) o pierde el paso del 25%, la
 * suite falla aqui en un segundo en vez de esperar a la suite del navegador.
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

function build(overrides = {}) {
  const CONFIG = {
    wpm: { hardCap: 300, ...(overrides.wpm || {}) },
    calibration: {
      minWpm: 15,
      halfWidth: 6,
      topFloorWpm: 30,
      topHeadroomRatio: 1.15,
      topShare: 0.85,
      gapShare: 0.65,
      rampRaces: 5,
      maxStepRatio: 1.25,
      recoveryTopMin: 80,
      recoveryTopRatio: 0.48,
      recoveryTopCap: 110,
      recoveryTopJumpRatio: 1.25,
      ...(overrides.calibration || {}),
    },
  };
  const utils = loadFragment('20-utils.js', ['clamp', 'wpmInt', 'dayKey', 'dailyRaceCounts']);
  const pace = loadFragment('24-pace.js', [
    'wpmRangeFor',
    'topPaceTarget',
    'recoveryPaceFloor',
    'effectivePaceCenter',
    'sessionTargetBounds',
    'clampSessionTarget',
    'finalTargetFor',
    'calibrationStep',
    'suspiciousAverage',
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

test('the target follows the account top, not its short average', () => {
  const d = build();
  assert.equal(d.topPaceTarget(230, 90), 196);
  const center = d.effectivePaceCenter({ wpm: 90, currentWpm: 90, bestWpm: 230 });
  assert.equal(center.average, 90);
  assert.equal(center.center, 196);
  assert.equal(center.floor, 110);
  assert.equal(center.top, 196);
});

test('before an account read the 120 fallback ceiling still holds', () => {
  const d = build({ wpm: { hardCap: 120 } });
  assert.equal(d.topPaceTarget(230, 90), 118);
});

test('the average recovery floor only lifts the average', () => {
  const d = build();
  assert.equal(d.recoveryPaceFloor(38, 230), 48);
  assert.equal(d.recoveryPaceFloor(50, 230), 63);
  assert.equal(d.recoveryPaceFloor(100, 230), 110);
  assert.equal(d.recoveryPaceFloor(38, 50), 0);
  assert.equal(d.effectivePaceCenter({ wpm: 38, bestWpm: 230 }).center, 196);
});

test('a beginner account is aimed between its average and top', () => {
  const d = build();
  assert.equal(d.topPaceTarget(50, 43), 48);
  assert.equal(d.effectivePaceCenter({ wpm: 43, bestWpm: 50 }).center, 48);
});

test('a low top with no headroom does not set the target', () => {
  const d = build();
  assert.equal(d.topPaceTarget(230, 220), 0);
  assert.equal(d.effectivePaceCenter({ wpm: 220, bestWpm: 230 }).center, 220);
});

test('one read cannot climb past 25% of the saved center', () => {
  const d = build();
  assert.equal(d.climbedCenter(94, 196, 1.25), 118);
  assert.equal(d.climbedCenter(196, 196, 1.25), 196);
  assert.equal(d.climbedCenter(null, 196, 1.25), 196);
  assert.equal(d.climbedCenter(94, 196, 0), 196);
});

test('a low-headroom account is aimed at 57, not at 53 or 45', () => {
  const d = build();
  assert.equal(d.topPaceTarget(62, 45), 57);
  const center = d.effectivePaceCenter({ wpm: 45, bestWpm: 62 });
  assert.equal(center.center, 57);
  assert.ok(center.center > 45 && center.center < 62);
});

test('the session target varies inside the average and the top margin', () => {
  const d = build();
  assert.equal(d.sessionTargetFor(63, 45, 62, 57), 60);
  assert.equal(d.sessionTargetFor(51, 45, 62, 57), 54);
  assert.equal(d.sessionTargetFor(202, 130, 230, 196), 199);
  assert.equal(d.sessionTargetFor(190, 130, 230, 196), 193);
  assert.equal(d.clampSessionTarget(63, 45, 62), 60);
  assert.equal(d.clampSessionTarget(40, 45, 62), 46);

  const cases = [
    { average: 45, top: 62, reference: 57, offset: 57 },
    { average: 130, top: 230, reference: 196, offset: 196 },
    { average: 30, top: 50, reference: 43, offset: 43 },
    { average: 220, top: 230, reference: 220, offset: 220 },
  ];
  for (const item of cases) {
    const margin = Math.max(2, Math.round(item.top * 0.03));
    const targets = [-8, -3, 0, 3, 8].map((offset) =>
      d.sessionTargetFor(item.offset + offset, item.average, item.top, item.reference));
    for (const target of targets) {
      assert.ok(target > item.average, `${target} must stay above ${item.average}`);
      assert.ok(target <= item.top - margin, `${target} must stay under ${item.top} - ${margin}`);
    }
    const bounds = d.sessionTargetBounds(item.average, item.top);
    if (bounds.ceiling - bounds.floor >= 3) {
      assert.ok(new Set(targets).size >= 3, `targets are too flat: ${targets.join(',')}`);
    }
  }
});

test('a no-headroom account never plans under its average', () => {
  const d = build();
  assert.ok(d.sessionTargetFor(229, 228, 230, 228) >= 228, '229 stays at or above 228');
  assert.ok(d.sessionTargetFor(50, 49, 50, 49) >= 49, '49 stays at or above 49');
  assert.ok(d.clampSessionTarget(229, 228, 230) >= 228, 'a low ask is lifted to 228');
  assert.ok(d.clampSessionTarget(50, 49, 50) >= 49, 'a low ask is lifted to 49');
  const wide = d.sessionTargetBounds(228, 230);
  assert.ok(wide.floor >= 228, `floor ${wide.floor} is under 228`);
  assert.ok(wide.ceiling >= 228, `ceiling ${wide.ceiling} is under 228`);

  // The production cap is 223 for a 230 top; the average still wins.
  const capped = build({ wpm: { hardCap: 223 } });
  assert.equal(capped.sessionTargetFor(228, 228, 230, 228), 228);
  assert.equal(capped.sessionTargetBounds(228, 230).ceiling, 228);
});

test('no account read means no target, never the 15 WPM floor', () => {
  const d = build();
  const empty = d.sessionTargetBounds(0, 0);
  assert.equal(empty.floor, 0);
  assert.equal(empty.ceiling, 0);
  assert.equal(d.clampSessionTarget(50, 0, 0), 0);
  assert.equal(d.sessionTargetFor(196, 0, 230, 196), 0);
  assert.equal(d.finalTargetFor(15, 0, 0), 0);
  assert.equal(d.finalTargetFor(196, 0, 230), 0);
  // A real beginner average still gets the beginner floor.
  assert.equal(d.clampSessionTarget(15, 15, 30), 16);
});

test('a 228 average paints 228, not the cap', () => {
  const d = build({ wpm: { hardCap: 223 } });
  const band = d.wpmRangeFor(228, { average: 228 });
  assert.ok(band && band.center >= 228, `band ${JSON.stringify(band)}`);
  const bounded = d.boundRangeToTop(band, 230, 228);
  assert.ok(bounded.min >= 228, `min ${bounded.min}`);
  assert.ok(bounded.center >= 228, `center ${bounded.center}`);
  // Without an average the old hard cap still holds.
  assert.ok(d.wpmRangeFor(228).center <= 223, 'the cap alone still applies');
});

test('a manual target takes the same account bound as an automatic one', () => {
  const d = build();
  assert.equal(d.sessionTargetFor(63, 45, 62, 57, 119), 60);
  assert.equal(d.sessionTargetFor(196, 130, 230, 196, 119), 119);
  assert.equal(d.sessionTargetFor(196, 130, 230, 196, 300), 223);
  assert.equal(d.clampManualTarget(119, 62), 60);
  assert.equal(d.clampManualTarget(119, 230), 119);
  assert.equal(d.sessionTargetFor(196, 130, 230, 196, 118), 118);
  const painted = d.boundRangeToTop({ min: 54, max: 66, center: 57 }, 62);
  assert.equal(painted.max, 60);
  assert.equal(painted.center, 57);
  const above = d.boundRangeToTop({ min: 113, max: 120, center: 119 }, 62);
  assert.equal(above.min, 60);
  assert.equal(above.max, 60);
  assert.equal(above.center, 60);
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
  assert.equal(d.raceTargetFromRow({ target: 121 }, 196), 121);
  assert.equal(d.raceTargetFromRow({}, 196), 196);
  assert.equal(d.raceTargetFromRow(null, 196), 196);
});

const PROFILES = [
  { average: 30, top: 50, expected: 43 },
  { average: 45, top: 62, expected: 57 },
  { average: 130, top: 230, expected: 196 },
  { average: 180, top: 300, expected: 258 },
  { average: 90, top: 230, expected: 196 },
];

test('every profile target is strictly between its average and top', () => {
  const d = build();
  for (const profile of PROFILES) {
    const target = d.topPaceTarget(profile.top, profile.average);
    assert.equal(target, profile.expected, `${profile.average}/${profile.top}`);
    assert.ok(target > profile.average, `${target} must be above ${profile.average}`);
    assert.ok(target <= profile.top - 2, `${target} must keep a safety margin under ${profile.top}`);
  }
});

test('a 135-average / 230-top account never aims under its average', () => {
  const d = build({ wpm: { hardCap: 223 } });
  assert.equal(d.topPaceTarget(230, 135), 197);
  const center = d.effectivePaceCenter({ wpm: 135, currentWpm: 135, lifetimeWpm: 135, bestWpm: 230 });
  assert.equal(center.average, 135);
  assert.equal(center.center, 197);
  // The old path: a saved 61 band climbed 25% to 76 and the panel painted that
  // midpoint. The target rule has to overrule it with the account's numbers.
  assert.equal(d.climbedCenter(61, 197, 1.25), 76);
  const target = d.finalTargetFor(76, 135, 230);
  assert.equal(target, 197);
  assert.ok(target >= 135, `target ${target} landed under the 135 average`);
  // Without a top read, the average is still the floor and the value stays
  // whole.
  const noTop = d.finalTargetFor(76, 135, 0);
  assert.equal(noTop, 135, 'a target without a top sits on the average, not above it');
  // The account target may sit exactly on the average; only a race drawn
  // between average and top needs the extra point.
  assert.equal(d.finalTargetFor(120, 120, 0), 120);
  // The band that reaches the engine sits around the target, above the average.
  const range = d.wpmRangeFor(target);
  assert.equal(range.center, 197);
  assert.ok(range.min >= 135, `${range.min}-${range.max} must stay above 135`);
});

test('a collapsed read is rejected and a top under the average is ignored', () => {
  const d = build({ wpm: { hardCap: 223 } });
  // 27 against a known 135 is corruption; 96 is a normal move.
  assert.equal(d.suspiciousAverage(27, 135), true);
  assert.equal(d.suspiciousAverage(96, 135), false);
  assert.equal(d.suspiciousAverage(27, 0), false, 'nothing known yet: accept the first read');
  // A top under the average cannot act as a ceiling: that is how 27 became 18.
  assert.equal(d.usableTop(20, 27), 0);
  assert.equal(d.usableTop(230, 135), 230);
  const step = d.calibrationStep(76, 61, 135, d.usableTop(230, 135));
  assert.equal(step.target, 197);
});

test('a saved 61 band at startup paints 197 for a 135/230 account', () => {
  const d = build({ wpm: { hardCap: 223 } });
  const step = d.calibrationStep(76, 61, 135, 230);
  assert.equal(step.target, 197);
  assert.equal(step.allowLower, true);
  // The boot call composes the account center with the saved band: this is the
  // exact path that painted 76 before the fix.
  const boot = d.calibrationStep(
    d.effectivePaceCenter({ wpm: 135, currentWpm: 135, lifetimeWpm: 135, bestWpm: 230 }).center,
    61, 135, 230
  );
  assert.equal(boot.target, 197);
  assert.equal(d.wpmRangeFor(boot.target).min, 191);
  // An empty profile paints no target instead of the 15 WPM floor.
  assert.equal(d.finalTargetFor(0, 0, 0), 0);
  // A fall keeps the ratchet: the band is not rewritten from a low read.
  const drop = d.calibrationStep(80, 196, 80, 100);
  assert.equal(drop.allowLower, false);
  assert.equal(drop.target, 93);
});

test('the session ramp starts at the average, rises smoothly and lands on target', () => {
  const d = build();
  const goals = [1, 2, 3, 4, 5].map((race) => d.paceRampTarget(130, 196, race, 5));
  assert.equal(goals[0], 130);
  assert.equal(goals[4], 196);
  assert.deepEqual(goals, [...goals].sort((a, b) => a - b), 'never goes backwards');
  assert.ok(Math.max(...goals.slice(1).map((value, i) => value - goals[i])) <= 30,
    `one step was too large: ${goals.join(',')}`);
  assert.equal(d.paceRampTarget(130, 196, 9, 5), 196, 'holds after the ramp');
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
    const base = d.paceRampTarget(130, 196, race, 5);
    goals.push(base + d.paceDriftFor(base, random));
  }
  const held = goals.slice(10);
  const average = held.reduce((sum, value) => sum + value, 0) / held.length;
  assert.ok(goals[0] <= 132, `first race started at ${goals[0]}`);
  assert.ok(Math.abs(average - 196) / 196 < 0.03,
    `held average ${average.toFixed(1)} is not within 3% of 196`);
  assert.ok(goals.some((value) => value < 180), 'the session includes a slower race');
  assert.ok(new Set(goals.slice(10)).size >= 3, 'the held pace is not one constant number');
});

test('race drift has normal, dip and slow-race bands proportional to speed', () => {
  const d = build();
  assert.equal(d.paceDriftFor(196, () => 0.5), 0);
  assert.ok(d.paceDriftFor(196, () => 0.10) <= -6, 'a dip should be a few WPM');
  assert.ok(d.paceDriftFor(196, () => 0.01) < -18, 'a slow race should be clearly slower');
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
  const target = 196;
  // Model: the site measures 72% of what the engine planned, and slower typing
  // scales the site number inversely (the engine interval multiplies by scale).
  let scale = 1;
  const siteFor = (value) => target * 0.72 / value;
  const first = siteFor(scale);
  for (let race = 0; race < 4; race++) scale = d.siteDelayScaleStep(scale, siteFor(scale), target);
  const settled = siteFor(scale);
  assert.ok(first < 145, `the gap starts near 140, got ${first.toFixed(1)}`);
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

test('a 196 target is stored as a 190-202 range', () => {
  const d = build();
  const range = d.wpmRangeFor(196);
  assert.equal(range.min, 190);
  assert.equal(range.max, 202);
  assert.equal(range.center, 196);
});

test('the boot guard rejects a corrupt saved profile and keeps a small drop', () => {
  const d = build();
  assert.equal(d.suspiciousAverage(27, 135), true, '27 against 135 is corruption');
  assert.equal(d.suspiciousAverage(94, 135), true, '94 is under the 70% line');
  assert.equal(d.suspiciousAverage(95, 135), false, '95 clears the line');
  assert.equal(d.suspiciousAverage(128, 135), false, 'a 5% drop is progress, not corruption');
});

test('the daily race counter resets at local midnight and totals seven days', () => {
  const d = build();
  const map = { '2026-12-08': 4, '2026-12-07': 3, '2026-12-02': 2, '2026-12-01': 9, '2026-11-30': 1 };
  const late = d.dailyRaceCounts(map, new Date(2026, 11, 8, 23, 59));
  assert.equal(late.today, 4, 'the 8th counts 4');
  assert.equal(late.week, 9, 'the 2nd to the 8th counts 9');
  const midnight = d.dailyRaceCounts(map, new Date(2026, 11, 9, 0, 0));
  assert.equal(midnight.today, 0, 'a new local day starts at zero');
  assert.equal(midnight.week, 7, 'the 3rd to the 9th counts 7');
  assert.equal(d.dayKey(new Date(2026, 11, 9, 0, 0)), '2026-12-09');
  assert.equal(d.dailyRaceCounts({}, new Date(2026, 11, 9)).today, 0);
});

test('a 197 target is stored as a 191-203 range', () => {
  const d = build();
  const range = d.wpmRangeFor(197);
  assert.equal(range.min, 191);
  assert.equal(range.max, 203);
  assert.equal(range.center, 197);
});

summary('calibration pace');
