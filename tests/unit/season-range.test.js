'use strict';

/*
 * La temporada imprime el rango sin año ("Dec 20 - Jan 10"): el mismo par de
 * meses existe una vez al año, asi que el año se elige por la fecha de hoy.
 * El 5 de enero esa temporada termina ESE enero, no el del año siguiente.
 * Tambien se prueba el margen de dias que deja el ritmo real antes del final.
 *
 *   node tests/unit/season-range.test.js
 */

const assert = require('node:assert/strict');
const { loadFragment, test, summary } = require('./harness');

const { seasonDateRange, seasonSpareDays } = loadFragment(
  '80b1-panel-season.js',
  ['seasonDateRange', 'seasonSpareDays']
);

const endParts = (text, now) => {
  const range = seasonDateRange(text, now);
  const date = new Date(range.endsAt);
  return { range, year: date.getFullYear(), month: date.getMonth() };
};

test('a season that crosses New Year ends in January of the same year', () => {
  const out = endParts('Dec 20 - Jan 10', new Date(2026, 0, 5, 12).getTime());
  assert.equal(out.range.endsText, 'Jan 10');
  assert.equal(out.year, 2026, 'January 5 belongs to the season that started last December');
  assert.equal(out.month, 0);
});

test('the same season in December ends the following January', () => {
  const out = endParts('Dec 20 - Jan 10', new Date(2026, 11, 25, 12).getTime());
  assert.equal(out.year, 2027);
  assert.equal(out.month, 0);
});

test('a season announced in December ends next year', () => {
  const out = endParts('Jan 5 - Mar 2', new Date(2026, 11, 30, 12).getTime());
  assert.equal(out.year, 2027);
  assert.equal(out.month, 2);
});

test('a season that already ended keeps its real year', () => {
  const out = endParts('Jan 5 - Mar 2', new Date(2026, 3, 10, 12).getTime());
  assert.equal(out.year, 2026);
  assert.equal(out.month, 2);
});

test('text without a date range has no end', () => {
  const range = seasonDateRange('Season 42 ends soon', new Date(2026, 0, 5).getTime());
  assert.equal(range.endsAt, null);
  assert.equal(range.endsText, '');
});

test('the spare days name the margin before the season ends', () => {
  assert.equal(seasonSpareDays(8000, 400, 30), 10, '20 days needed, 10 to spare');
  assert.equal(seasonSpareDays(8000, 400, 20), 0, 'lands on the last day');
  assert.equal(seasonSpareDays(9000, 400, 20), -3, 'three days short');
  assert.equal(seasonSpareDays(0, 400, 20), null, 'nothing left: no margin');
  assert.equal(seasonSpareDays(8000, 0, 20), null, 'no pace: no margin');
  assert.equal(seasonSpareDays(8000, 400, -1), null, 'no deadline: no margin');
});

summary('season range');
