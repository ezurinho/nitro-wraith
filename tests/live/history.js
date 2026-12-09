'use strict';

/*
 * History of `npm run live` passes.
 *
 * One row per completed pass: date, races, samples, mean, deviation, range,
 * how many left the band, the band used, user, panel version and the deltas in
 * order. This way a comparison between sessions does not depend on reading
 * yesterday's console.
 *
 * The destination can be changed with `LIVE_CSV`; by default it lives next to
 * this file, outside the userscript. `parseHistory()` is the reader used by
 * `npm run live:history` to summarize those rows in the terminal.
 */

const fs = require('fs');
const path = require('path');

const HEADER = 'at,races,samples,mean_pts,sd_pts,min_pts,max_pts,outside,tolerance,user,version,deltas';
const MAX_ROWS = 200;

function signed(value) {
  return `${value >= 0 ? '+' : ''}${Number(value).toFixed(1)}`;
}

// Comma, quotation mark or line break: quote and double the quotation marks. a user
// with comma you cannot break the row.
function cell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Preserves the header and the last MAX_ROWS passed. Returns null when the
// file now fits: no need to rewrite it.
function trimHistory(text) {
  const lines = String(text || '').split(/\r?\n/).filter(Boolean);
  if (lines.length <= MAX_ROWS + 1) return null;
  return [lines[0], ...lines.slice(-MAX_ROWS)].join('\r\n') + '\r\n';
}

function appendHistory(entry, file) {
  const target = file || process.env.LIVE_CSV || path.join(__dirname, 'live-history.csv');
  const stats = entry.stats || null;

  const line = [
    entry.at || new Date().toISOString(),
    entry.races,
    entry.samples,
    stats ? stats.mean.toFixed(2) : '',
    stats ? stats.sd.toFixed(2) : '',
    stats ? stats.min.toFixed(1) : '',
    stats ? stats.max.toFixed(1) : '',
    entry.outside,
    entry.tolerance,
    entry.user || '',
    entry.version || '',
    (entry.deltas || []).map(signed).join(' '),
  ].map(cell).join(',');

  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const fresh = !fs.existsSync(target) || fs.statSync(target).size === 0;
    fs.appendFileSync(target, `${fresh ? `${HEADER}\r\n` : ''}${line}\r\n`);

    // Lazy pruning: only rewrites when there are actually extra rows. The CSV is
    // small and this reading cannot knock down a pass already measured.
    try {
      const trimmed = trimHistory(fs.readFileSync(target, 'utf8'));
      if (trimmed) fs.writeFileSync(target, trimmed);
    } catch { /* se queda como estaba */ }

    return target;
  } catch {
    // Not being able to write the history cannot overturn a pass that has already been
    // measured.
    return null;
  }
}

// CSV Reader with Quotes: A user with a comma cannot unplace the row.
function parseLine(line) {
  const cells = [];
  let value = '';
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { value += '"'; i++; }
        else quoted = false;
      } else value += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(value); value = ''; }
    else value += ch;
  }

  cells.push(value);
  return cells;
}

// Returns the readable history passes. A foreign or empty header is
// rejects with `error` instead of painting zeros: the file has to be the one from
// appendHistory(). Broken rows are counted separately and do not affect the report.
function parseHistory(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return { error: 'empty' };

  const header = parseLine(lines[0]).map((name) => name.trim());
  const fields = HEADER.split(',');
  const missing = fields.filter((name) => !header.includes(name));
  if (missing.length) return { error: 'header', missing };

  const column = (name) => header.indexOf(name);
  const cellAt = (cells, name) => (column(name) >= 0 ? cells[column(name)] || '' : '');
  const numberAt = (cells, name, fallback) => {
    const value = Number(cellAt(cells, name).trim());
    return Number.isFinite(value) ? value : fallback;
  };

  const rows = [];
  let bad = 0;

  for (const line of lines.slice(1)) {
    const cells = parseLine(line);
    const at = cellAt(cells, 'at').trim();
    const races = numberAt(cells, 'races', NaN);
    const mean = numberAt(cells, 'mean_pts', NaN);

    if (!at || !Number.isFinite(races) || !Number.isFinite(mean)) { bad++; continue; }

    const deltas = cellAt(cells, 'deltas').trim()
      .split(/\s+/)
      .map(Number)
      .filter((value) => Number.isFinite(value));

    rows.push({
      at,
      races,
      samples: numberAt(cells, 'samples', deltas.length),
      mean,
      sd: numberAt(cells, 'sd_pts', 0),
      min: numberAt(cells, 'min_pts', mean),
      max: numberAt(cells, 'max_pts', mean),
      outside: numberAt(cells, 'outside', 0),
      tolerance: numberAt(cells, 'tolerance', 2),
      user: cellAt(cells, 'user'),
      version: cellAt(cells, 'version'),
      deltas,
    });
  }

  return { header, rows, bad };
}

module.exports = { HEADER, MAX_ROWS, appendHistory, trimHistory, parseHistory, parseLine };
