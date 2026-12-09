'use strict';

/*
 * Pass history report (tests/live/live-history.csv).
 *
 *   npm run live:history
 *   npm run live:history -- --limit 5
 *   npm run live:history -- --json
 *   npm run live:history -- --since "11-02"
 *   npm run live:history -- --compare "11-02 11:00" "11-02 12:00"
 *   npm run live:history -- --compare last
 *   LIVE_CSV=C:\\other\\live-history.csv npm run live:history
 *
 * Prints the latest passes, newest first, with the mean of `model delta`, its
 * standard deviation, the range and how many samples fell outside the band.
 * Each pass with `outside > 0` carries `WARN`.
 *
 * The `Trend` row compares the last pass with the mean of the previous ones
 * and warns when the drift passes +-0.5 pts, the same threshold as the panel's
 * Live passes card. `formatHistory()` is also what `npm run live` uses to
 * print the report after a pass.
 *
 * Exits with 1 if there is no file, if the header is not the history header,
 * if no readable row remains, or if `--compare` cannot resolve its two dates.
 */

const fs = require('fs');
const path = require('path');
const { parseHistory } = require('./history');

const DEFAULT_CSV = path.join(__dirname, 'live-history.csv');
const DRIFT_PTS = 0.5;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 200;

function pad(text, width, align) {
  const value = String(text);
  return align === 'right' ? value.padStart(width) : value.padEnd(width);
}

function signed(value, digits) {
  return `${value >= 0 ? '+' : ''}${Number(value).toFixed(digits)}`;
}

function signedInt(value) {
  return `${value >= 0 ? '+' : ''}${value}`;
}

function round(value, digits = 2) {
  return Number(Number(value).toFixed(digits));
}

function two(value) {
  return String(value).padStart(2, '0');
}

function parseAt(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Short local date; an illegible date is left as is rather than invented.
function shortStamp(iso) {
  const date = parseAt(iso);
  if (!date) return String(iso).slice(0, 16);
  return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function longStamp(iso) {
  const date = parseAt(iso);
  if (!date) return String(iso).slice(0, 16);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

// Keys with which `--compare` recognizes a pass: complete ISO, date and
// local time, and only the day. They are compared by prefix.
function matchKeys(iso) {
  const long = longStamp(iso);
  const keys = [
    String(iso).toLowerCase(),
    shortStamp(iso).toLowerCase(),
    long.toLowerCase(),
    long.replace(' ', 'T').toLowerCase(),
  ];
  const date = parseAt(iso);
  if (date) keys.push(`${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`);
  return keys;
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

// Argument date -> local instant. Accepts full ISO, `YYYY-MM-DD`,
// `YYYY-MM-DD HH:mm`, `MM-DD HH:mm` (current year) and relative windows like
// `7d`, `12h` or `30m`, counted from now. A date with no known format is
// leaves Date; if it doesn't understand it either, it returns null.
function localDate(year, month, day, hours = '0', minutes = '0') {
  const y = Number(year);
  const mo = Number(month);
  const d = Number(day);
  const h = Number(hours);
  const mi = Number(minutes);
  if (![y, mo, d, h, mi].every(Number.isInteger)) return null;
  if (mo < 1 || mo > 12 || h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  const date = new Date(y, mo - 1, d, h, mi);
  // Date normalizes 31 February to 3 March. The CLI must reject it instead of
  // silently moving the --since window to another day.
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d
    || date.getHours() !== h || date.getMinutes() !== mi) return null;
  return date;
}

function parseDateArg(text) {
  const value = String(text || '').trim();
  if (!value) return null;

  const relative = value.match(/^(\d+)\s*([dhm])$/i);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const step = unit === 'd' ? 86400000 : unit === 'h' ? 3600000 : 60000;
    return new Date(Date.now() - amount * step);
  }

  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (iso) {
    if (!localDate(iso[1], iso[2], iso[3])) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (match) {
    const [, year, month, day, hours = '0', minutes = '0'] = match;
    return localDate(year, month, day, hours, minutes);
  }

  match = value.match(/^(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (match) {
    const [, month, day, hours = '0', minutes = '0'] = match;
    return localDate(new Date().getFullYear(), month, day, hours, minutes);
  }

  const fallback = new Date(value);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

// `--since` window: keeps the passes on or after the cut.
function filterSince(rows, since) {
  if (!since) return rows;
  const cutoff = new Date(since.at).getTime();
  return rows.filter((row) => {
    const at = new Date(row.at).getTime();
    return !Number.isNaN(at) && at >= cutoff;
  });
}

// `--user`: The CSV count, not case sensitive.
function filterUser(rows, user) {
  if (!user) return rows;
  const needle = String(user).toLowerCase();
  return rows.filter((row) => String(row.user || '').toLowerCase() === needle);
}

function applyFilters(rows, { since = null, user = null } = {}) {
  return filterUser(filterSince(rows, since), user);
}

function noWindowError({ since = null, user = null } = {}) {
  const bits = [];
  if (user) bits.push(`for "${user}"`);
  if (since) bits.push(`since ${since.label}`);
  return `no passes ${bits.join(' ')}`.trim();
}

// Accounts other than the file, sorted. Does not depend on `--user`: the filter
// Cut out the passes, not the list of accounts that the history brings.
function accountsOf(rows) {
  return [...new Set(rows.map((row) => String(row.user || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
}

// Window header: user and date, with how many passes are left of the file.
function filterLine(parsed, rows, since, user) {
  const bits = [];
  if (user) bits.push(`User ${user}`);
  if (since) bits.push(`Since ${since.label}`);
  if (!bits.length) return null;
  return `${bits.join(' · ')} · ${rows.length} of ${plural(parsed.rows.length, 'pass', 'passes')}`;
}

function passJson(row) {
  return {
    at: row.at,
    races: row.races,
    samples: row.samples,
    mean: round(row.mean),
    sd: round(row.sd),
    min: round(row.min),
    max: round(row.max),
    outside: row.outside,
    tolerance: row.tolerance,
    user: row.user,
    version: row.version,
    deltas: row.deltas,
    warn: row.outside > 0,
  };
}

function trendOf(rows) {
  if (rows.length < 2) return null;

  const last = rows[rows.length - 1];
  const previous = rows.slice(0, -1);
  const average = previous.reduce((sum, row) => sum + row.mean, 0) / previous.length;
  const delta = last.mean - average;

  return {
    mean: round(last.mean),
    previous: round(average),
    delta: round(delta),
    warn: Math.abs(delta) > DRIFT_PTS,
  };
}

// Final streak: consecutive passes whose average is separated from the average of which
// they precede it. It is the same calculation as the panel, but over the entire window
// of the report; two in a row are no longer a rare occurrence.
function streakOf(rows) {
  if (rows.length < 2) return null;

  const drifts = [];
  for (let i = rows.length - 1; i >= 1; i--) {
    let sum = 0;
    for (let j = 0; j < i; j++) sum += rows[j].mean;
    const drift = rows[i].mean - sum / i;
    if (Math.abs(drift) <= DRIFT_PTS) break;
    drifts.unshift({ at: rows[i].at, drift: round(drift) });
  }

  return drifts.length >= 2 ? { count: drifts.length, drifts } : null;
}

// Official WPM meta package vs. model. It is only sent by `npm run
// live`, which has just read the userscript history; the report
// of the CSV (`live:history`) leaves it null instead of inventing it.
function serverWpmSummary(rows) {
  if (!Array.isArray(rows)) return null;

  const usable = rows.filter((row) => row
    && Number.isFinite(Number(row.official))
    && Number.isFinite(Number(row.model)));
  if (!usable.length) return null;

  const list = usable.map((row) => ({
    race: Number(row.race) || 0,
    source: String(row.source || 'server'),
    official: round(row.official, 1),
    model: round(row.model, 1),
    delta: round(Number(row.model) - Number(row.official)),
  }));
  const mean = (values) => values.reduce((sum, n) => sum + n, 0) / values.length;

  return {
    races: list.length,
    mean_official: round(mean(list.map((row) => row.official)), 1),
    mean_model: round(mean(list.map((row) => row.model)), 1),
    mean_delta: round(mean(list.map((row) => row.delta))),
    sources: [...new Set(list.map((row) => row.source))],
    rows: list,
  };
}

function listing(parsed, { file, limit, since = null, user = null, season = null, wpm = null }) {
  const rows = applyFilters(parsed.rows, { since, user });
  if (!rows.length) {
    return { error: noWindowError({ since, user }) };
  }

  const shown = rows.slice(-limit).reverse();
  const outside = rows.filter((row) => row.outside > 0).length;
  const last = rows[rows.length - 1];
  const trend = trendOf(rows);

  const data = {
    file,
    total: rows.length,
    file_total: parsed.rows.length,
    shown: shown.length,
    outside,
    unreadable: parsed.bad || 0,
    since: since ? { input: since.input, at: since.at } : null,
    user: user || null,
    accounts: accountsOf(parsed.rows),
    last: last.at,
    drift_threshold: DRIFT_PTS,
    trend,
    streak: streakOf(rows),
    season: season || null,
    server_wpm: serverWpmSummary(wpm),
    passes: shown.map(passJson),
  };

  const lines = [`Nitro Type · pass history (${file})`];
  const filter = filterLine(parsed, rows, since, user);
  if (filter) lines.push(filter);
  if (season) {
    const bits = [season.name, season.tier, season.xp, season.next, season.pace, season.ends].filter(Boolean);
    lines.push(`Season: ${bits.join(' · ')}`);
  }
  lines.push('');

  lines.push([
    pad('#', 3),
    pad('date', 12),
    pad('races', 9, 'right'),
    pad('samples', 9, 'right'),
    pad('mean', 9, 'right'),
    pad('sd', 6, 'right'),
    pad('range', 16, 'right'),
    pad('out', 7, 'right'),
    '',
  ].join(' ').trimEnd());

  for (let index = 0; index < shown.length; index++) {
    const row = shown[index];
    lines.push([
      pad(`${shown.length - index}.`, 3),
      pad(shortStamp(row.at), 12),
      pad(row.races, 9, 'right'),
      pad(row.samples, 9, 'right'),
      pad(signed(row.mean, 2), 9, 'right'),
      pad(row.sd.toFixed(2), 6, 'right'),
      pad(`${signed(row.min, 1)}..${signed(row.max, 1)}`, 16, 'right'),
      pad(`${row.outside}/${row.samples}`, 7, 'right'),
      row.outside > 0 ? 'WARN' : 'ok',
    ].join(' ').trimEnd());
  }

  const unreadable = parsed.bad ? ` · ${parsed.bad} unreadable row(s)` : '';
  lines.push('');
  lines.push(`${shown.length} of ${plural(rows.length, 'pass', 'passes')} · latest ${shortStamp(last.at)}`
    + ` · ${outside} with samples outside the band${unreadable}`);

  // Before the return of "one pass": the official WPM of that race
  // It also has to appear in the first report.
  const official = data.server_wpm;
  if (official) {
    const label = official.sources.length === 1 ? official.sources[0] : 'mean';
    lines.push(`Official WPM: ${label} ${official.mean_official.toFixed(1)}`
      + ` · model ${official.mean_model.toFixed(1)} (${signed(official.mean_delta, 1)})`
      + ` · ${plural(official.races, 'race', 'races')}`
      + (official.sources.length > 1 ? ` · ${official.sources.join('/')}` : ''));
  }

  if (!trend) {
    lines.push('Trend: one more pass is needed to compare.');
    return { data, lines };
  }

  lines.push(`Trend: ${signed(trend.mean, 2)} vs ${signed(trend.previous, 2)} of the previous ${rows.length - 1}`
    + ` (${signed(trend.delta, 2)}) · ${trend.warn ? 'WARN' : 'ok'}`);
  if (trend.warn) {
    lines.push(`The model moved ${Math.abs(trend.delta).toFixed(2)} pts from the mean: review the history before trusting one pass.`);
  }

  const streak = data.streak;
  if (streak) {
    lines.push(`Streak: ${streak.count} in a row outside ±${DRIFT_PTS} pts `
      + `(${streak.drifts.map((item) => signed(item.drift, 2)).join(', ')}) · WARN`);
  } else {
    lines.push('Streak: no two in a row outside the band.');
  }

  return { data, lines };
}

function findPasses(rows, selector) {
  const needle = String(selector || '').trim().toLowerCase();
  if (!needle) return [];
  return rows.filter((row) => matchKeys(row.at).some((key) => key.startsWith(needle)));
}

function matchError(selector, matches, rows) {
  if (!matches.length) {
    return `no pass found for "${selector}". `
      + `Available: ${rows.map((row) => shortStamp(row.at)).join(' · ')}.`;
  }

  return `"${selector}" matches ${matches.length} passes `
    + `(${matches.map((row) => shortStamp(row.at)).join(' · ')}); narrow the date.`;
}

function comparison(parsed, first, second, { file, since = null, user = null }) {
  const rows = applyFilters(parsed.rows, { since, user });
  const aMatches = findPasses(rows, first);
  if (aMatches.length !== 1) return { error: matchError(first, aMatches, rows) };

  const bMatches = findPasses(rows, second);
  if (bMatches.length !== 1) return { error: matchError(second, bMatches, rows) };

  const a = aMatches[0];
  const b = bMatches[0];
  const diff = {
    mean: round(b.mean - a.mean),
    sd: round(b.sd - a.sd),
    races: b.races - a.races,
    samples: b.samples - a.samples,
    outside: b.outside - a.outside,
  };

  const data = {
    file,
    file_total: parsed.rows.length,
    since: since ? { input: since.input, at: since.at } : null,
    user: user || null,
    accounts: accountsOf(parsed.rows),
    a: passJson(a),
    b: passJson(b),
    diff,
    same: a.at === b.at,
  };

  const describe = (label, row) => `  ${label}  ${shortStamp(row.at)} · ${plural(row.races, 'race', 'races')}`
    + ` · mean ${signed(row.mean, 2)} · sd ${row.sd.toFixed(2)}`
    + ` · ${signed(row.min, 1)}..${signed(row.max, 1)} · ${row.outside}/${row.samples} out`;

  const lines = [`Pass comparison (${file})`];
  const filter = filterLine(parsed, rows, since, user);
  if (filter) lines.push(filter);
  lines.push('', describe('A', a), describe('B', b), '');
  const row = (label, value, suffix = '') => `  ${pad(label, 10)} ${pad(value, 7, 'right')}${suffix}`;

  lines.push(row('Δ mean', signed(diff.mean, 2), ' pts  (B - A)'));
  lines.push(row('Δ sd', signed(diff.sd, 2)));
  lines.push(row('Δ races', signedInt(diff.races)));
  lines.push(row('Δ samples', signedInt(diff.samples)));
  lines.push(row('Δ out', signedInt(diff.outside)));
  if (data.same) lines.push('', '  (the same pass)');

  return { data, lines };
}

function isLastSelector(value) {
  return /^(last|latest|ultima|última)$/i.test(String(value || '').trim());
}

// `--compare last`: the last pass against the average of the previous ones, with
// the same drift band as the Trend row.
function averageComparison(parsed, { file, since = null, user = null }) {
  const rows = applyFilters(parsed.rows, { since, user });
  if (rows.length < 2) {
    return { error: 'more than one pass is needed to compare with the mean' };
  }

  const last = rows[rows.length - 1];
  const previous = rows.slice(0, -1);
  const avg = (pick) => previous.reduce((sum, row) => sum + pick(row), 0) / previous.length;
  const mean = avg((row) => row.mean);
  const sd = avg((row) => row.sd);
  const outside = previous.reduce((sum, row) => sum + row.outside, 0);
  const min = Math.min(...previous.map((row) => row.min));
  const max = Math.max(...previous.map((row) => row.max));

  const data = {
    file,
    file_total: parsed.rows.length,
    since: since ? { input: since.input, at: since.at } : null,
    user: user || null,
    accounts: accountsOf(parsed.rows),
    mode: 'average',
    count: previous.length,
    last: passJson(last),
    average: {
      mean: round(mean),
      sd: round(sd),
      min: round(min),
      max: round(max),
      races: round(avg((row) => row.races), 1),
      samples: round(avg((row) => row.samples), 1),
      outside,
    },
    diff: {
      mean: round(last.mean - mean),
      sd: round(last.sd - sd),
      outside: last.outside - outside,
    },
    warn: Math.abs(last.mean - mean) > DRIFT_PTS,
  };

  const lines = [`Comparison with the mean (${file})`];
  const filter = filterLine(parsed, rows, since, user);
  if (filter) lines.push(filter);
  lines.push('');
  lines.push(`  latest  ${shortStamp(last.at)} · ${plural(last.races, 'race', 'races')}`
    + ` · mean ${signed(last.mean, 2)} · sd ${last.sd.toFixed(2)}`
    + ` · ${signed(last.min, 1)}..${signed(last.max, 1)} · ${last.outside}/${last.samples} out`);
  lines.push(`  mean    ${previous.length} previous · mean ${signed(mean, 2)} · sd ${sd.toFixed(2)}`
    + ` · ${signed(min, 1)}..${signed(max, 1)} · ${outside} out`);
  lines.push('');

  const row = (label, value, suffix = '') => `  ${pad(label, 10)} ${pad(value, 7, 'right')}${suffix}`;
  lines.push(row('Δ mean', signed(data.diff.mean, 2), ' pts  (latest - mean)'));
  lines.push(row('Δ sd', signed(data.diff.sd, 2)));
  lines.push(row('Δ out', signedInt(data.diff.outside)));
  if (data.warn) {
    lines.push('', `WARN: the latest pass is ${Math.abs(data.diff.mean).toFixed(2)} pts from the mean`
      + ` (banda ±${DRIFT_PTS}).`);
  }

  return { data, lines };
}

// CSV text -> print-ready report. Does not print or output: the CLI and
// `npm run live` share this reading.
function formatHistory(text, {
  file = DEFAULT_CSV, limit = DEFAULT_LIMIT, since = null, user = null, season = null, wpm = null,
} = {}) {
  const parsed = parseHistory(text);

  if (parsed.error === 'empty') return { error: `${file} is empty` };
  if (parsed.error === 'header') {
    return { error: `${file} does not have the history header (missing: ${parsed.missing.join(', ')})` };
  }
  if (!parsed.rows.length) return { error: `${file} has no readable pass` };

  return listing(parsed, { file, limit, since, user, season, wpm });
}

function fail(message) {
  console.error(`\nlive:history: ${message}\n`);
  process.exitCode = 1;
}

function parseArgs(argv) {
  const flag = argv.indexOf('--limit');
  let limit = DEFAULT_LIMIT;
  let limitError = '';
  if (flag >= 0) {
    const raw = String(argv[flag + 1] === undefined ? '' : argv[flag + 1]).trim();
    // A typo used to fall back to 10 and print a valid-looking report of the
    // wrong length. The limit must be a whole number in the documented range.
    if (!/^\d+$/.test(raw)) {
      limitError = '--limit needs a whole number between 1 and 200: npm run live:history -- --limit 5';
    } else {
      limit = Number(raw);
      if (limit < 1 || limit > MAX_LIMIT) {
        limitError = '--limit needs a whole number between 1 and 200: npm run live:history -- --limit 5';
      }
    }
  }

  const compareAt = argv.indexOf('--compare');
  let compare = null;
  if (compareAt >= 0) {
    // A value starting with `--` is the following flag, not a date:
    // `--compare last --user Ana` has only one date and goes against the average.
    const first = argv[compareAt + 1];
    const second = argv[compareAt + 2];
    compare = {
      first: first && !first.startsWith('--') ? first : '',
      second: second && !second.startsWith('--') ? second : '',
    };
  }

  const sinceAt = argv.indexOf('--since');
  let since = null;
  if (sinceAt >= 0) {
    const value = argv[sinceAt + 1];
    since = { value: value && !value.startsWith('--') ? value : '' };
  }

  const userAt = argv.indexOf('--user');
  let user = null;
  if (userAt >= 0) {
    const value = argv[userAt + 1];
    user = { value: value && !value.startsWith('--') ? value : '' };
  }

  return { limit, limitError, compare, since, user, json: argv.includes('--json') };
}

function main() {
  const { limit, limitError, compare, json, since: sinceArg, user: userArg } = parseArgs(process.argv.slice(2));
  if (limitError) return fail(limitError);
  const file = process.env.LIVE_CSV || DEFAULT_CSV;

  if (!fs.existsSync(file)) {
    fail(`no such file: ${file}\nRun \`npm run live\` to add the first pass, or point LIVE_CSV at the history.`);
    return;
  }

  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    fail(`could not read ${file}: ${error.message}`);
    return;
  }

  if (compare && !compare.first) {
    fail('--compare needs two dates: npm run live:history -- --compare "11-02 11:00" "11-02 12:00"');
    return;
  }
  if (compare && !compare.second && !isLastSelector(compare.first)) {
    fail('--compare needs two dates or `--compare last`: npm run live:history -- --compare last');
    return;
  }

  let since = null;
  if (sinceArg) {
    if (!sinceArg.value) {
      return fail('--since needs a date: npm run live:history -- --since "11-02"');
    }

    const cutoff = parseDateArg(sinceArg.value);
    if (!cutoff) {
      return fail(`cannot read the date "${sinceArg.value}". Use 2026-11-02, "11-02 17:04", a full ISO date or a window such as "7d".`);
    }

    since = {
      input: sinceArg.value,
      at: cutoff.toISOString(),
      label: longStamp(cutoff.toISOString()),
    };
  }

  let user = null;
  if (userArg) {
    if (!userArg.value) {
      return fail('--user needs a name: npm run live:history -- --user idkgng');
    }
    user = userArg.value.trim();
  }

  const parsed = parseHistory(text);
  if (parsed.error === 'empty') {
    return fail(`${file} is empty\nRun \`npm run live\` to add the first pass.`);
  }
  if (parsed.error === 'header') {
    return fail(`${file} does not have the history header (missing: ${parsed.missing.join(', ')})\nRun \`npm run live\` to add the first pass.`);
  }
  if (!parsed.rows.length) {
    return fail(`${file} has no readable pass\nRun \`npm run live\` to add the first pass.`);
  }
  if ((since || user) && !applyFilters(parsed.rows, { since, user }).length) {
    const latest = parsed.rows[parsed.rows.length - 1];
    return fail(`${noWindowError({ since, user })}.\nThe latest is ${shortStamp(latest.at)}.`);
  }

  let report;
  if (!compare) {
    report = listing(parsed, { file, limit, since, user });
  } else if (!compare.second) {
    report = averageComparison(parsed, { file, since, user });
  } else {
    report = comparison(parsed, compare.first, compare.second, { file, since, user });
  }

  if (report.error) return fail(report.error);

  if (json) {
    console.log(JSON.stringify(report.data, null, 2));
    return;
  }

  for (const line of report.lines) console.log(line);
}

if (require.main === module) main();

module.exports = { DRIFT_PTS, DEFAULT_LIMIT, formatHistory, listing, comparison, shortStamp, parseDateArg };
