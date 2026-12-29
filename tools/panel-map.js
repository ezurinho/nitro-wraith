#!/usr/bin/env node
'use strict';

/*
 * Inventory of a userscript module.
 *
 * `src/80-panel.js` cannot be split by its section titles: some of them do not
 * describe what is below them (theme dragged TUNE filters, health and
 * settings; season dragged the panel refresh loop and live
 * pace; "Daily Challenges" are 2100 lines that are not only challenges). Splitting
 * there moves code that was not part of the block and the commit says something else.
 *
 * This lists the top-level declarations of the file with their line, their
 * kind and the gap they occupy until the next declaration. With that you pick
 * a cluster by name and move what is really its own.
 *
 *   node tools/panel-map.js                    # summary of src/*.js
 *   node tools/panel-map.js 80-panel.js        # one table per file
 *   node tools/panel-map.js 80-panel.js --md   # the table in markdown
 *   node tools/panel-map.js 90-queue.js --nested --md   # what is INSIDE
 *   node tools/panel-map.js --check                    # validates docs/PANEL-MAP.md
 *
 * It does not count braces or understand template literals: it marks where each
 * declaration starts and lets it run until the next one. That is what is needed to
 * decide a cut, and it cannot be wrong by counting braces inside a string.
 *
 * `--nested` is for the opposite case: a file that is already **one single**
 * 5k-line function (`90-queue.js`). There there is nothing to split at the top;
 * what you need to know is how much each inner piece weighs in "closures": each
 * name from the body of `runQueue` that the piece reads. A piece with zero closures
 * can be taken out of the file as is, with only its parameters; one with ten forces
 * you to decide what state travels, and that decision is not made by this tool.
 *
 * Closures are counted by looking for the name in the piece text, without removing
 * comments or strings: it counts too much, never too little. A false positive
 * only makes a piece look more tied than it is.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');

const DECL = /^  (function|const|let|var)\s+([A-Za-z_$][\w$]*)/;
const TOP = /^  [^ ]/;

function scan(file) {
  const name = path.basename(file);
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const entries = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!TOP.test(line)) continue;
    // Stray function closings and section comments are not declarations.
    if (/^  \}/.test(line) || /^  \/\*/.test(line) || /^  \*/.test(line) || /^  \/\//.test(line)) continue;
    const decl = DECL.exec(line);
    entries.push({
      line: i + 1,
      kind: decl ? (decl[1] === 'function' ? 'fn' : 'state') : 'top',
      name: decl ? decl[2] : line.trim().slice(0, 40),
    });
  }
  entries.forEach((entry, index) => {
    const next = entries[index + 1];
    entry.size = (next ? next.line : lines.length + 1) - entry.line;
  });
  return { name, total: lines.length, entries };
}

function table(result, markdown) {
  const out = [];
  if (markdown) {
    out.push(`### \`${result.name}\` · ${result.total} lines`, '');
    out.push('| Line | Kind | Name | Lines to the next declaration |');
    out.push('| --- | --- | --- | --- |');
  } else {
    out.push(`${result.name} · ${result.total} lines · ${result.entries.length} declarations`);
  }
  for (const entry of result.entries) {
    if (markdown) out.push(`| ${entry.line} | ${entry.kind} | \`${entry.name}\` | ${entry.size} |`);
    else out.push(`  ${String(entry.line).padStart(5)}  ${entry.kind.padEnd(5)}  ${String(entry.size).padStart(5)}  ${entry.name}`);
  }
  return out.join('\n');
}

/* Any named declaration, at any depth. */
const ANY_DECL = /^(\s*)(?:(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|(const|let|var)\s+([A-Za-z_$][\w$]*))/;

function declarations(lines) {
  const out = [];
  lines.forEach((line, index) => {
    const match = ANY_DECL.exec(line);
    if (!match) return;
    out.push({
      line: index + 1,
      indent: match[1].length,
      fn: Boolean(match[2]),
      name: match[2] || match[4],
    });
  });
  return out;
}

/* Up to the next declaration that is not deeper. Same heuristic as
 * the table above: it does not count braces, so it does not get it wrong inside a
 * string. */
function spanEnd(decls, target, limit) {
  const next = decls.find((decl) => decl.line > target.line && decl.indent <= target.indent);
  return next ? next.line : limit + 1;
}

function paramNames(lines, start) {
  let text = '';
  for (let i = start - 1; i < Math.min(start + 6, lines.length); i += 1) {
    text += `${lines[i]}\n`;
    if ((text.match(/\(/g) || []).length <= (text.match(/\)/g) || []).length) break;
  }
  const open = text.indexOf('(');
  if (open < 0) return [];
  let depth = 0;
  let end = open;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      if (!depth) { end = i; break; }
    }
  }
  return text
    .slice(open + 1, end)
    .split(',')
    .map((part) => part.split('=')[0].trim().replace(/^[.\s]*/, ''))
    .filter((part) => /^[A-Za-z_$][\w$]*$/.test(part));
}

function nested(file) {
  const name = path.basename(file);
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const decls = declarations(lines);
  const container = decls.find((decl) => decl.fn && decl.indent === 2);
  if (!container) return null;
  const containerEnd = spanEnd(decls, container, lines.length);
  const inside = decls.filter((decl) => decl.line > container.line && decl.line < containerEnd);
  const bindings = inside.filter((decl) => decl.indent === 4);
  const rows = inside
    .filter((decl) => decl.fn && decl.indent >= 4)
    .map((decl) => {
      const end = spanEnd(decls, decl, containerEnd);
      const body = lines.slice(decl.line - 1, end - 1).join('\n');
      const own = new Set(inside.filter((other) => other.line >= decl.line && other.line < end).map((other) => other.name));
      paramNames(lines, decl.line).forEach((param) => own.add(param));
      const closures = bindings
        .filter((binding) => !own.has(binding.name))
        .filter((binding) => new RegExp(`\\b${binding.name.replace(/\$/g, '\\$')}\\b`).test(body))
        .map((binding) => binding.name);
      return { line: decl.line, name: decl.name, size: end - decl.line, closures };
    });
  return { name, total: lines.length, container, bindings, rows };
}

function nestedTable(result, markdown) {
  const out = [];
  const free = result.rows.filter((row) => !row.closures.length).length;
  if (markdown) {
    out.push(`### \`${result.name}\` · \`${result.container.name}\` · ${result.total} lines`, '');
    out.push(
      `${result.rows.length} functions inside · ${result.bindings.length} names in the body of`,
      `\`${result.container.name}\` · **${free}** without closures (they can move as-is, with only their parameters).`,
      '',
      '| Line | Lines | Function | Closures | Which |',
      '| --- | --- | --- | --- | --- |',
    );
  } else {
    out.push(`${result.name} · ${result.container.name} · ${result.total} lines · ${result.rows.length} functions inside · ${free} without closures`);
  }
  for (const row of result.rows) {
    const which = row.closures.join(', ');
    if (markdown) out.push(`| ${row.line} | ${row.size} | \`${row.name}\` | ${row.closures.length} | ${which} |`);
    else out.push(`  ${String(row.line).padStart(5)}  ${String(row.size).padStart(5)}  ${String(row.closures.length).padStart(2)}  ${row.name}${which ? `  <- ${which}` : ''}`);
  }
  return out.join('\n');
}

/* `--check` compares the summary published in docs/PANEL-MAP.md with the source.
 * It validates the total line count of 80-panel.js and each row of the
 * declaration table (line, kind, name and size). It fails if the document is
 * old: the map is a statement about the code, not a historical note. */
function checkDoc(root = ROOT) {
  const doc = path.join(root, 'docs', 'PANEL-MAP.md');
  const panel = path.join(root, 'src', '80-panel.js');
  if (!fs.existsSync(doc)) throw new Error('docs/PANEL-MAP.md is missing.');
  if (!fs.existsSync(panel)) throw new Error('src/80-panel.js is missing.');

  const text = fs.readFileSync(doc, 'utf8');
  const scanResult = scan(panel);
  const byName = new Map(scanResult.entries.map((entry) => [entry.name, entry]));

  // Only the `80-panel.js` section belongs to this map; a future table for a
  // different module must not be checked against the panel source.
  const heading = text.indexOf('## `80-panel.js`');
  if (heading < 0) throw new Error('docs/PANEL-MAP.md has no `80-panel.js` section.');
  const nextHeading = text.indexOf('\n## ', heading + 1);
  const section = text.slice(heading, nextHeading === -1 ? text.length : nextHeading);

  const total = section.match(/The file is \*\*([\d,]+) lines\*\*/);
  if (!total) throw new Error('docs/PANEL-MAP.md has no "The file is **N lines**" claim.');
  const claimed = Number(total[1].replace(/,/g, ''));
  if (claimed !== scanResult.total) {
    throw new Error(`docs/PANEL-MAP.md says ${claimed} lines, src/80-panel.js has ${scanResult.total}.`);
  }

  const ROW = /^\|\s*(\d+)\s*\|\s*(fn|state|top)\s*\|\s*`([^`]+)`\s*\|\s*(\d+)\s*\|\s*$/gm;
  const rows = [...section.matchAll(ROW)];
  if (!rows.length) throw new Error('docs/PANEL-MAP.md has no declaration rows to verify.');
  // These two carry the split decision described above the table; a map that
  // dropped them would pass while no longer documenting the real boundary.
  const names = new Set(rows.map(([, , , name]) => name));
  for (const required of ['createPanel', 'updatePanel']) {
    if (!names.has(required)) {
      throw new Error(`docs/PANEL-MAP.md dropped the \`${required}\` row.`);
    }
  }
  for (const row of rows) {
    const line = Number(row[1]);
    const kind = row[2];
    const name = row[3];
    const size = Number(row[4]);
    const entry = byName.get(name);
    if (!entry) throw new Error(`docs/PANEL-MAP.md lists \`${name}\`, which src/80-panel.js no longer has.`);
    if (entry.line !== line) throw new Error(`docs/PANEL-MAP.md puts \`${name}\` at line ${line}, it is at ${entry.line}.`);
    if (entry.kind !== kind) throw new Error(`docs/PANEL-MAP.md calls \`${name}\` a ${kind}, it is a ${entry.kind}.`);
    if (entry.size !== size) throw new Error(`docs/PANEL-MAP.md gives \`${name}\` ${size} lines, it occupies ${entry.size}.`);
  }

  return { total: scanResult.total, rows: rows.length };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    const result = checkDoc();
    console.log(`PANEL-MAP.md is current: 80-panel.js ${result.total} lines, ${result.rows} declarations verified.`);
    return;
  }
  const markdown = args.includes('--md');
  const nest = args.includes('--nested');
  const only = args.filter((arg) => !arg.startsWith('--'));
  const files = only.length
    ? only.map((name) => path.join(SRC, name))
    : fs.readdirSync(SRC).filter((name) => name.endsWith('.js')).sort().map((name) => path.join(SRC, name));

  if (nest) {
    const nestedResults = files.map(nested).filter(Boolean);
    console.log(nestedResults.map((result) => nestedTable(result, markdown)).join('\n\n'));
    const rows = nestedResults.reduce((sum, result) => sum + result.rows.length, 0);
    const free = nestedResults.reduce((sum, result) => sum + result.rows.filter((row) => !row.closures.length).length, 0);
    console.log(`\ntotal: ${nestedResults.length} modules · ${rows} functions inside · ${free} without closures`);
    return;
  }

  const results = files.map(scan);
  const blocks = results.map((result) => table(result, markdown));
  console.log(blocks.join(markdown ? '\n\n' : '\n\n'));

  if (!only.length) {
    const fns = results.reduce((sum, r) => sum + r.entries.filter((e) => e.kind === 'fn').length, 0);
    const state = results.reduce((sum, r) => sum + r.entries.filter((e) => e.kind === 'state').length, 0);
    const lines = results.reduce((sum, r) => sum + r.total, 0);
    console.log(`\ntotal: ${results.length} modules · ${lines} lines · ${fns} functions · ${state} state declarations`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`panel-map: ${error.message || error}`);
    process.exit(1);
  }
}

module.exports = { checkDoc };
