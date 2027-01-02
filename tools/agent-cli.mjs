#!/usr/bin/env node
// Repo agent CLI for nitro-wraith. It imports the same pure core that is built
// into the userscript (src/agent.js) and adds the Node checks and actions:
// version lines, package metadata, lock metadata, docs suites, build
// freshness, checksums, README release block, README truth, release docs,
// changelog format, agent docs, English check, memory validity, memory
// health, research index, research notes, panel map, archive, unit tests, the
// unit test manifest, CI workflows, workflow action pins, workflow permissions,
// docs links, script paths, the gitignore guard, the tool and test syntax checks
// and the check report.
//
//   node tools/agent-cli.mjs run [--dry-run] [--json] [--full-tests] [--no-tests] [--offline]
//   node tools/agent-cli.mjs status [--json]
//   node tools/agent-cli.mjs reset-memory [--json]
//   --root <dir>  run against another checkout (used by the tests)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import core from '../src/agent.js';

const require = createRequire(import.meta.url);
const build = require('./build.js');
const checkEnglish = require('./check-english.js');
const readmeTool = require('./readme.js');
const panelMapTool = require('./panel-map.js');
const archiveTool = require('./archive.js');
const CLI_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(CLI_PATH), '..');
const MEMORY_FILE = path.join('.agent', 'memory.json');
const REPORT_FILE = path.join('.agent', 'check-report.md');
const RESEARCH_INDEX = path.join('docs', 'research', 'INDEX.md');
const REPO = 'ezurinho/nitro-wraith';
const PACKAGE_NAME = 'nitro-wraith';
const PACKAGE_AUTHOR = 'ezurinho';
const PACKAGE_REPO_URL = 'git+https://github.com/ezurinho/nitro-wraith.git';
const GITIGNORE_REQUIRED = ['node_modules/', '.release-notes.md', '.agent/*.tmp', 'coverage/', '*.log', 'tests/visual/current/', 'tests/visual/diff/'];
const QUICK_TESTS = [
  'tests/unit/bootstrap-shape.test.js',
  'tests/unit/check-english.test.js',
  'tests/unit/panel-ux.test.js',
  'tests/unit/attribution.test.js',
  'tests/unit/palette.test.js',
];

const README_AGENT_SECTION = [
  '## Repo agent',
  '',
  'This repo has one small autonomous agent. It has no LLM and is not a chat bot.',
  'It runs the same loop as the other repos in this project:',
  '',
  '1. **Observe**: read the version lines, the package metadata',
  '   (`package_meta`), the lock metadata (`lock_meta`), the docs suites check (`suites_doc`),',
  '   the source module docs (`module_docs`), the build, `SHA256SUMS.txt`, the README release block,',
  '   the changelog format, the docs links (`docs_links`), the script paths',
  '   (`script_paths`), the gitignore guard (`gitignore_guard`), the tool syntax',
  '   checks (`tool_checks`), the test syntax checks (`test_checks`), the docs',
  '   and the research index, the research notes (`research_notes`), the English',
  '   check, the panel map, the archive, the workflow action pins',
  '   (`workflow_pins`), the workflow permissions (`workflow_permissions`), the',
  '   check report (`check_report`), the memory file, the',
  '   unit tests and the unit test manifest (`test_manifest`). The observation',
  '   also carries the time spent on each step. It also checks the panel and',
  '   garage theme tokens (`theme_tokens`).',
  '2. **Decide**: score the real actions with simple rules. The score is',
  '   `base * (0.25 + 0.75 * rate + explore)`, where `rate` blends the learned',
  '   Laplace rate and a recency-weighted rate that fades by age (7 day',
  '   half-life), both shrunk toward 0.5 by the kind confidence, plus a',
  '   recency-weighted rate for that scope weighted by the scope confidence',
  '   and faded by age (`scopeWeight`, 7 day half-life), so an old scope stops',
  '   pulling the score away from the kind history.',
  '   `explore` is a small bonus (0.1) for low-confidence kinds, so untried',
  '   actions get a chance; the bonus also comes back as the kind\'s last result',
  '   gets old (7 day half-life), so a stale kind is explored again. A known',
  '   kind that has never run in a scope gets a small novelty bonus',
  '   (`scopeExploreBonus`), so it gets one real try there before the kind',
  '   history locks the choice. The bonus fades back in as the last scope',
  '   result gets old (7 day half-life), so a stale scope gets a new try.',
  '3. **Act**: run the best action that is not blocked. When the top action is',
  '   blocked, the agent picks the next allowed one. Actions only fix repo files',
  '   (sync the version lines, fix the package metadata with `fix_package_meta`,',
  '   sync the lock metadata with `sync_lock_meta`, rebuild the bundle, refresh',
  '   checksums, sync the README release block, sync the docs suites table with `fix_suites_doc`,',
  '   sync the source module docs with `fix_module_docs`, fix',
  '   the README truth, fix the agent docs, restore missing ignore patterns with',
  '   `fix_gitignore`, set top-level workflow permissions with',
  '   `fix_workflow_permissions`, add missing tool syntax checks with `add_tool_checks`,',
  '   add missing test syntax checks with `add_test_checks`,',
  '   remove duplicate script steps with `dedupe_scripts`,',
  '   repair or compact the memory, fix a changelog heading',
  '   with `fix_changelog_heading`, sort the changelog with `sort_changelog`,',
  '   refresh the research index, write a missing research note with',
  '   `create_research_note`, add missing unit test files with',
  '   `add_test_files`, write the check report). Nothing is destructive and',
  '   nothing is published. It also syncs the panel and garage theme tokens with',
  '   `sync_theme_tokens`.',
  '4. **Learn**: save every result in `.agent/memory.json`. A win raises the',
  '   action rate, resets its failure streak and clears its block. One recent',
  '   failure in the same scope cuts the score by 10% (`streakFactor`) so',
  '   another action gets a turn before the block, and a win clears the cut.',
  '   A win streak in the same scope adds 5% per win (`winFactor`, capped at',
  '   three wins) so a proven action wins close calls, and a loss clears the',
  '   boost. Both the cut and the boost fade with the age of the last result in',
  '   that scope (7 day half-life, `streakAge`), so an old streak stops moving',
  '   the score. Two failures in a row for the same action and scope block it for a',
  '   6 hour cooldown; each failed retry doubles the cooldown up to 24 hours, a',
  '   success clears the block, and a block also clears when its rule',
  '   stops firing. The scope weight fades with the age of the last scope row',
  '   (`scopeWeight`), so an old scope stops dominating the kind history.',
  '   `status` shows the rate, recent rate, trend, learned',
  '   score rate, confidence, failure streak and win streak for each action',
  '   kind and per-scope confidence.',
  '',
  'The same core (`src/agent.js`) runs inside the userscript and shows one line',
  'in the panel (`agent: <last decision> · hit rate NN% (wins/tries) · N blocked`).',
  'The browser copy keeps its memory in `localStorage["nw.agent"]` with the same',
  'schema; it only repairs its own memory and never sends a request.',
  '',
  '```sh',
  'node tools/agent-cli.mjs run               # one cycle: observe, decide, act, learn',
  'node tools/agent-cli.mjs run --dry-run     # observe and decide only, no writes',
  'node tools/agent-cli.mjs run --json        # the full cycle report as JSON',
  'node tools/agent-cli.mjs run --full-tests  # include all unit test files in observe',
  'node tools/agent-cli.mjs status            # hit rate, per-kind stats, confidence, blocked list',
  'node tools/agent-cli.mjs reset-memory      # archive memory and start fresh',
  '```',
  '',
  'Memory file: `.agent/memory.json` (schema version 1: `stats`, `blocked`,',
  '`history`). Report line example:',
  '`agent: sync the version lines · hit rate 67% (4/6) · 1 blocked`.',
].join('\n');

const SECURITY_AGENT_LINE = [
  '- Repo agent: the panel line reads and writes its own memory in',
  '  `localStorage["nw.agent"]` (same schema as `.agent/memory.json`). In the',
  '  browser it only checks storage, memory shape and the mounted panel, and can',
  '  reset its own memory; it sends no request. The Node CLI',
  '  (`tools/agent-cli.mjs`) works only on repo files, never publishes a release',
  '  and never touches secrets.',
  '',
].join('\n');

const SRC_README_ROW = '| `agent.js` | Repo agent core: observe, decide, act, learn; browser adapter and panel line |\n';

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (_) {
    return '';
  }
}

function readLf(file) {
  return readText(file).split('\r\n').join('\n');
}

function exists(file) {
  try {
    return fs.existsSync(file);
  } catch (_) {
    return false;
  }
}

function parseVersion(text) {
  const match = /\/\/\s*@version\s+(\S+)/.exec(String(text || ''));
  return match ? match[1] : '';
}

function parseVersionConst(text) {
  const match = /const VERSION = '([^']+)';/.exec(String(text || ''));
  return match ? match[1] : '';
}

function archiveStamp(date) {
  const d = date || new Date();
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function uniqueArchivePath(dir, stamp, prefix) {
  const base = (prefix || 'memory.archive-') + stamp;
  let file = path.join(dir, base + '.json');
  let n = 1;
  while (exists(file)) {
    file = path.join(dir, base + '-' + n + '.json');
    n += 1;
  }
  return file;
}

function listFullTests(rootDir, pkg) {
  const chain = pkg && pkg.scripts ? String(pkg.scripts['test:unit'] || '') : '';
  const names = [];
  for (const match of chain.matchAll(/node\s+(tests\/unit\/[A-Za-z0-9_.-]+\.test\.js)/g)) {
    if (!names.includes(match[1])) names.push(match[1]);
  }
  return names.filter((rel) => exists(path.join(rootDir, rel)));
}

function runTestFiles(rootDir, files, label) {
  let total = 0;
  let passed = 0;
  let failed = 0;
  const errors = [];
  for (const rel of files) {
    // 3221225794 (0xC0000142) is a Windows spawn failure when the machine is
    // busy; the test never ran, so retrying is safe and keeps the observation
    // from reporting a false failing test.
    let run = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      run = spawnSync(process.execPath, [rel], {
        cwd: rootDir,
        encoding: 'utf8',
        timeout: 120000,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      });
      if (run.status !== 3221225794) break;
    }
    const out = String(run.stdout || '') + '\n' + String(run.stderr || '');
    const counts = [...out.matchAll(/(\d+)\/(\d+) checks passed/g)].pop();
    if (counts) {
      passed += Number(counts[1]);
      total += Number(counts[2]);
      if (Number(counts[1]) < Number(counts[2])) failed += Number(counts[2]) - Number(counts[1]);
    } else if (run.status === 0) {
      total += 1;
      passed += 1;
    } else {
      total += 1;
      failed += 1;
    }
    if (run.status !== 0) {
      if (run.error) errors.push(rel + ': ' + String(run.error.message || run.error).slice(0, 200));
      const failLines = out.split('\n').filter((line) => /^FAIL /.test(line.trim()));
      for (const line of failLines.slice(0, 3)) errors.push(rel + ': ' + line.trim().slice(0, 200));
      if (!failLines.length && !run.error) {
        const first = out.split('\n').map((line) => line.trim()).filter(Boolean)[0] || ('exit ' + run.status);
        errors.push(rel + ': ' + first.slice(0, 200));
      }
    }
  }
  return {
    tests: {
      total,
      passed,
      failed,
      skipped: 0,
      command: label + ' (' + files.length + ' file' + (files.length === 1 ? '' : 's') + ')',
    },
    errors,
  };
}

function runTests(rootDir, pkg, options) {
  const opts = options || {};
  if (opts.skipTests) {
    return {
      tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'skipped' },
      errors: [],
    };
  }
  if (opts.fullTests) {
    const all = listFullTests(rootDir, pkg);
    if (!all.length) return { tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'no unit tests found' }, errors: [] };
    return runTestFiles(rootDir, all, 'node tests/unit/*.test.js (full suite)');
  }
  const quick = QUICK_TESTS.filter((rel) => exists(path.join(rootDir, rel)));
  if (!quick.length) return { tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'no unit tests found' }, errors: [] };
  return runTestFiles(rootDir, quick, 'node tests/unit/*.test.js (quick set)');
}

function runCheck(fn, okDetail) {
  try {
    return { ok: true, detail: okDetail(fn()) };
  } catch (err) {
    return { ok: false, detail: String(err && err.message ? err.message : err).slice(0, 200) };
  }
}

function readCi(rootDir, options) {
  const opts = options || {};
  const dir = path.join(rootDir, '.github', 'workflows');
  const workflows = exists(dir) ? fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort() : [];
  let last = 'unknown';
  if (workflows.length && !opts.offline && process.env.AGENT_OFFLINE !== '1') {
    try {
      const run = spawnSync('gh', ['run', 'list', '--repo', REPO, '--limit', '1', '--json', 'status,conclusion,headSha,workflowName'], {
        encoding: 'utf8',
        timeout: 5000,
        windowsHide: true,
      });
      if (run.status === 0 && run.stdout) {
        const rows = JSON.parse(run.stdout);
        if (Array.isArray(rows) && rows.length) {
          last = {
            status: rows[0].status || 'unknown',
            conclusion: rows[0].conclusion || 'unknown',
            headSha: rows[0].headSha || '',
            workflow: rows[0].workflowName || '',
          };
        }
      }
    } catch (_) {
      last = 'unknown';
    }
  }
  return { workflows, last };
}

function countDeps(rootDir, pkg) {
  const groups = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
  let missing = 0;
  let pinned = 0;
  let declared = 0;
  for (const group of groups) {
    const deps = pkg && pkg[group] && typeof pkg[group] === 'object' ? pkg[group] : {};
    for (const name of Object.keys(deps)) {
      declared += 1;
      const spec = String(deps[name] || '');
      if (/^\d/.test(spec)) pinned += 1;
      if (!exists(path.join(rootDir, 'node_modules', name))) missing += 1;
    }
  }
  return { missing, outdated: 0, pinned, declared };
}

function readVersionMarkers(rootDir) {
  const pkgRaw = readText(path.join(rootDir, 'package.json'));
  let pkg = {};
  try { pkg = JSON.parse(pkgRaw); } catch (_) { pkg = {}; }
  const header = readLf(path.join(rootDir, 'src', '00-header.js'));
  const config = readLf(path.join(rootDir, 'src', '10-config.js'));
  let lock = {};
  try { lock = JSON.parse(readText(path.join(rootDir, 'package-lock.json'))); } catch (_) { lock = {}; }
  return {
    pkg,
    headerVersion: parseVersion(header),
    configVersion: parseVersionConst(config),
    packageVersion: pkg && typeof pkg.version === 'string' ? pkg.version : '',
    lockVersion: String(lock.version || ''),
    lockRootVersion: String((lock.packages && lock.packages[''] && lock.packages[''].version) || ''),
  };
}

function scanNpmCommands(text) {
  return new Set([...String(text || '').matchAll(/\bnpm run ([a-z0-9:-]+)/g)].map((m) => m[1]));
}

function isObj(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function compareVersions(a, b) {
  const left = String(a).split('.').map((part) => Number(part) || 0);
  const right = String(b).split('.').map((part) => Number(part) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function listResearchNotes(rootDir) {
  const dir = path.join(rootDir, 'docs', 'research');
  if (!exists(dir)) return [];
  const rows = [];
  for (const name of fs.readdirSync(dir)) {
    const match = /^round-(\d+\.\d+\.\d+)\.md$/.exec(name);
    if (!match) continue;
    const text = readLf(path.join(dir, name));
    const title = (text.match(/^#\s+(.+)$/m) || [])[1] || name;
    rows.push({ version: match[1], file: name, title: title.trim() });
  }
  rows.sort((a, b) => compareVersions(b.version, a.version) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return rows;
}

function researchIndexText(rows) {
  const lines = [
    '# Research notes',
    '',
    'Round notes in `docs/research/`, newest first. The repo agent writes this file with `refresh_research_index`; edit a note, not this index.',
    '',
    '| Version | Note | Title |',
    '| --- | --- | --- |',
  ];
  for (const row of rows) {
    const title = row.title.replace(/\|/g, '\\|');
    lines.push('| ' + row.version + ' | [' + row.file + '](' + row.file + ') | ' + title + ' |');
  }
  lines.push('');
  return lines.join('\n');
}

function changelogFormatProblems(changelog) {
  const bad = [];
  const entries = [...String(changelog || '').matchAll(/^## (.+)$/gm)].map((match) => match[1].trim());
  if (!entries.length) return ['CHANGELOG.md has no ## release entries'];
  let prev = '';
  const seen = new Set();
  for (const heading of entries) {
    const match = /^(\d+\.\d+\.\d+) — (\d{4}-\d{2}-\d{2})$/.exec(heading);
    if (!match) {
      bad.push('bad heading: ## ' + heading.slice(0, 60));
      continue;
    }
    const version = match[1];
    const date = match[2];
    const parsed = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      bad.push(version + ' has a bad date ' + date);
    }
    if (seen.has(version) && prev !== version) bad.push('duplicate version ' + version);
    seen.add(version);
    if (prev && compareVersions(prev, version) < 0) bad.push(version + ' is listed after ' + prev);
    prev = version;
  }
  return bad;
}

function workflowPinProblems(rootDir) {
  const dir = path.join(rootDir, '.github', 'workflows');
  const files = exists(dir) ? fs.readdirSync(dir).filter((name) => /\.ya?ml$/.test(name)).sort() : [];
  const bad = [];
  let pins = 0;
  for (const name of files) {
    const lines = readLf(path.join(dir, name)).split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const match = /^\s*(?:-\s*)?uses:\s*(\S+)(.*)$/.exec(lines[i]);
      if (!match) continue;
      pins += 1;
      const ref = match[1];
      const rest = match[2] || '';
      if (!/@[0-9a-f]{40}$/.test(ref)) bad.push(name + ':' + (i + 1) + ' is not pinned to a SHA');
      else if (!/#\s*v\S+/.test(rest)) bad.push(name + ':' + (i + 1) + ' has no version label');
    }
  }
  return { files, pins, bad };
}

function workflowPermissionProblems(rootDir) {
  const dir = path.join(rootDir, '.github', 'workflows');
  const files = exists(dir) ? fs.readdirSync(dir).filter((name) => /\.ya?ml$/.test(name)).sort() : [];
  const bad = [];
  for (const name of files) {
    const lines = readLf(path.join(dir, name)).split('\n');
    if (!lines.some((line) => /^permissions:\s*/.test(line))) bad.push(name + ' has no top-level permissions');
  }
  return { files, bad };
}

function readmeAgentSection(text) {
  const start = String(text || '').indexOf('## Repo agent');
  if (start < 0) return '';
  const rest = String(text).slice(start + '## Repo agent'.length);
  const next = rest.search(/^## /m);
  return next < 0 ? rest : rest.slice(0, next);
}

function addToAgentSection(text, extra) {
  const start = text.indexOf('## Repo agent');
  if (start < 0) return text.replace(/\s*$/, '\n\n') + extra;
  const head = text.slice(0, start + '## Repo agent'.length);
  const rest = text.slice(start + '## Repo agent'.length);
  const next = rest.search(/^## /m);
  if (next < 0) return head + rest.replace(/\s*$/, '\n') + extra;
  return head + rest.slice(0, next).replace(/\s*$/, '\n') + extra + '\n' + rest.slice(next);
}

function docsLinkProblems(rootDir) {
  const files = [];
  const rootFiles = ['README.md', 'CHANGELOG.md', 'SECURITY.md', 'DESIGN.md', path.join('src', 'README.md')];
  for (const rel of rootFiles) if (exists(path.join(rootDir, rel))) files.push(rel);
  for (const dir of ['docs', path.join('docs', 'research')]) {
    const full = path.join(rootDir, dir);
    if (!exists(full)) continue;
    for (const name of fs.readdirSync(full).sort()) {
      if (/\.md$/.test(name)) files.push(path.join(dir, name));
    }
  }
  const bad = [];
  let links = 0;
  for (const rel of files) {
    const text = readLf(path.join(rootDir, rel)).replace(/^```[\s\S]*?^```\s*$/gm, '');
    for (const match of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const url = match[1];
      if (/^(https?:|#|mailto:|data:)/i.test(url)) continue;
      links += 1;
      const clean = url.split('#')[0].split('?')[0];
      if (!clean) continue;
      let target = clean;
      try { target = decodeURIComponent(clean); } catch (_) { target = clean; }
      const full = path.resolve(path.dirname(path.join(rootDir, rel)), target);
      if (!exists(full)) bad.push(rel.split(path.sep).join('/') + ' -> ' + url + ' is missing');
    }
  }
  return { files, links, bad };
}

function packageMetaProblems(rootDir, pkg) {
  const bad = [];
  const license = readLf(path.join(rootDir, 'LICENSE'));
  const licenseOk = /^MIT License\b/.test(license);
  if (!pkg || typeof pkg !== 'object') {
    bad.push('package.json is missing or invalid');
    return { bad, licenseOk };
  }
  if (pkg.name !== PACKAGE_NAME) bad.push('package name is ' + (pkg.name || 'missing'));
  if (pkg.private !== true) bad.push('package is not private');
  if (!licenseOk) bad.push('LICENSE is missing or not MIT');
  else if (pkg.license !== 'MIT') bad.push('license is ' + (pkg.license || 'missing'));
  if (pkg.author !== PACKAGE_AUTHOR) bad.push('author is ' + (pkg.author || 'missing'));
  const repo = pkg.repository && typeof pkg.repository === 'object' ? pkg.repository.url : pkg.repository;
  if (!String(repo || '').includes('github.com/ezurinho/nitro-wraith')) bad.push('repository is ' + (repo || 'missing'));
  return { bad, licenseOk };
}

function lockFieldEqual(a, b) {
  if (!isObj(a) || !isObj(b)) return false;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key, i) => key === keysB[i] && JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

function lockMetaProblems(rootDir, pkg) {
  const raw = readLf(path.join(rootDir, 'package-lock.json'));
  if (!raw) return { bad: ['package-lock.json is missing'] };
  let lock;
  try { lock = JSON.parse(raw); } catch (_) { return { bad: ['package-lock.json is not valid JSON'] }; }
  if (!isObj(lock)) return { bad: ['package-lock.json is not an object'] };
  const rootPkg = isObj(lock.packages) && isObj(lock.packages['']) ? lock.packages[''] : null;
  if (!rootPkg) return { bad: ['package-lock.json has no packages root entry'] };
  const bad = [];
  const name = String((pkg && pkg.name) || '');
  if (name) {
    if (lock.name !== name) bad.push('lock name is ' + (lock.name || 'missing'));
    if (rootPkg.name !== name) bad.push('lock root name is ' + (rootPkg.name || 'missing'));
  }
  if (pkg && pkg.license !== undefined && rootPkg.license !== pkg.license) bad.push('lock license is ' + (rootPkg.license || 'missing'));
  if (pkg && pkg.engines !== undefined && !lockFieldEqual(rootPkg.engines, pkg.engines)) bad.push('lock engines do not match package.json');
  if (pkg && pkg.devDependencies !== undefined && !lockFieldEqual(rootPkg.devDependencies, pkg.devDependencies)) bad.push('lock devDependencies do not match package.json');
  return { bad };
}

function docsNpmCommands(rootDir) {
  const dir = path.join(rootDir, 'docs');
  if (!exists(dir)) return { files: [], commands: [] };
  const files = fs.readdirSync(dir).filter((name) => /\.md$/.test(name)).sort().map((name) => 'docs/' + name);
  const commands = [];
  for (const rel of files) {
    const text = readLf(path.join(rootDir, rel));
    for (const match of text.matchAll(/\bnpm (?:run\s+)?([a-z0-9][a-z0-9:-]*)/g)) {
      const name = match[1];
      if (name === 'ci' || name === 'install' || name === 'run') continue;
      commands.push({ file: rel, name: name });
    }
  }
  return { files, commands };
}

function unitTestStepCount(pkg) {
  return String((pkg && pkg.scripts && pkg.scripts.test) || '').split(' && ')
    .filter((part) => /^node\s+tests\/unit\/\S+\.test\.js$/.test(part.trim())).length;
}

function suitesDocProblems(rootDir, pkg) {
  const suitesRel = 'docs/SUITES.md';
  const text = readLf(path.join(rootDir, 'docs', 'SUITES.md'));
  if (!text) return { bad: [suitesRel + ' is missing'], files: 0, commands: 0, unitTests: 0 };
  const bad = [];
  const scripts = (pkg && pkg.scripts) || {};
  const docs = docsNpmCommands(rootDir);
  const missing = new Set();
  for (const item of docs.commands) {
    if (!Object.prototype.hasOwnProperty.call(scripts, item.name)) missing.add(item.name + ' (' + item.file + ')');
  }
  for (const item of [...missing].sort()) bad.push('docs name a missing npm script: ' + item);
  const unitTests = unitTestStepCount(pkg);
  const countMatch = /(\d+) unit test files/.exec(text);
  if (unitTests > 0) {
    if (!countMatch) bad.push(suitesRel + ' does not state the unit test count (' + unitTests + ')');
    else if (Number(countMatch[1]) !== unitTests) bad.push(suitesRel + ' says ' + countMatch[1] + ' unit test files, package.json test has ' + unitTests);
  }
  const testRow = (text.match(/^\|\s*`npm test`\s*\|[^\n]*$/m) || [''])[0];
  if (testRow) {
    const hasLive = /tests\/live\//.test(String(scripts.test || ''));
    const rowLive = /tests\/live\//.test(testRow);
    if (rowLive && !hasLive) bad.push(suitesRel + ' npm test row names a live test that npm test does not run');
    if (!rowLive && hasLive) bad.push(suitesRel + ' npm test row does not name the live test that npm test runs');
  }
  return { bad, files: docs.files.length, commands: docs.commands.length, unitTests, testRow };
}

function moduleDocsProblems(rootDir) {
  const rel = 'src/README.md';
  const text = readLf(path.join(rootDir, 'src', 'README.md'));
  const expected = Array.isArray(build.MODULES) ? build.MODULES : [];
  if (!text) return { bad: [rel + ' is missing'], modules: expected, rows: [] };
  const rows = [];
  for (const line of text.split('\n')) {
    const match = /^\|\s*`([^`]+\.js)`\s*\|\s*(.*?)\s*\|\s*$/.exec(line);
    if (match) rows.push({ file: match[1], area: match[2] });
  }
  const bad = [];
  if (!rows.length) bad.push(rel + ' has no module table');
  const listed = rows.map((row) => row.file);
  for (let i = 0; i < expected.length; i += 1) {
    if (listed[i] !== expected[i]) {
      bad.push(rel + ' module #' + (i + 1) + ' is ' + (listed[i] || 'missing') + ', build order has ' + expected[i]);
      break;
    }
  }
  if (listed.length !== expected.length) bad.push(rel + ' lists ' + listed.length + ' modules, build has ' + expected.length);
  return { bad, modules: expected, rows };
}

function researchNoteProblems(rootDir, changelog) {
  const dir = path.join(rootDir, 'docs', 'research');
  const files = exists(dir) ? fs.readdirSync(dir).filter((name) => /^round-.*\.md$/.test(name)).sort() : [];
  const bad = [];
  for (const name of files) {
    const rel = 'docs/research/' + name;
    const match = /^round-(\d+\.\d+\.\d+)\.md$/.exec(name);
    if (!match) {
      bad.push(rel + ' has a bad name');
      continue;
    }
    const version = match[1];
    const text = readLf(path.join(dir, name));
    if (!text.includes(version)) bad.push(rel + ' does not name ' + version);
    const heading = new RegExp('^## ' + version.replace(/\./g, '\\.') + ' — \\d{4}-\\d{2}-\\d{2}\\s*$', 'm');
    if (!heading.test(changelog)) bad.push(rel + ' has no CHANGELOG entry');
  }
  return { files, bad };
}

function gitignoreProblems(rootDir) {
  const text = readLf(path.join(rootDir, '.gitignore'));
  const lines = new Set(text.split('\n').map((line) => line.trim()).filter(Boolean));
  const missing = GITIGNORE_REQUIRED.filter((pattern) => !lines.has(pattern));
  return { required: GITIGNORE_REQUIRED, missing };
}

function nodePathOf(part) {
  const match = /^node\s+([A-Za-z0-9_./-]+\.(?:js|mjs|cjs))(?:\s|$)/.exec(String(part || '').trim());
  return match ? match[1] : '';
}

function listedNodePaths(scriptValue) {
  const paths = new Set();
  for (const part of String(scriptValue || '').split(' && ')) {
    const rel = nodePathOf(part);
    if (rel) paths.add(rel);
  }
  return paths;
}

function listUnitTests(rootDir) {
  const dir = path.join(rootDir, 'tests', 'unit');
  return exists(dir) ? fs.readdirSync(dir).filter((name) => /\.test\.js$/.test(name)).sort() : [];
}

function unitTestManifestProblems(rootDir, pkg) {
  const files = listUnitTests(rootDir);
  const scripts = (pkg && pkg.scripts) || {};
  const inTest = listedNodePaths(scripts.test);
  const inUnit = listedNodePaths(scripts['test:unit']);
  const bad = [];
  for (const file of files) {
    const rel = 'tests/unit/' + file;
    if (!inTest.has(rel)) bad.push(rel + ' is not in the test script');
    if (!inUnit.has(rel)) bad.push(rel + ' is not in the test:unit script');
  }
  return { files, bad };
}

function listToolFiles(rootDir) {
  const dir = path.join(rootDir, 'tools');
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter((name) => /\.(js|mjs|cjs)$/.test(name)).sort().map((name) => 'tools/' + name);
}

function toolCheckProblems(rootDir, pkg) {
  const files = listToolFiles(rootDir);
  const check = String((pkg && pkg.scripts && pkg.scripts.check) || '');
  const checked = new Set();
  for (const part of check.split(' && ')) {
    const match = /^node\s+--check\s+(\S+)$/.exec(part.trim());
    if (match) checked.add(match[1]);
  }
  const missing = files.filter((rel) => !checked.has(rel));
  return { files, missing };
}

function listTestFiles(rootDir) {
  const out = [];
  const walk = (dir) => {
    const full = path.join(rootDir, dir);
    if (!exists(full)) return;
    for (const name of fs.readdirSync(full).sort()) {
      const rel = dir + '/' + name;
      if (fs.statSync(path.join(rootDir, rel)).isDirectory()) walk(rel);
      else if (/\.(js|mjs|cjs)$/.test(name)) out.push(rel);
    }
  };
  for (const dir of ['tests/unit', 'tests/live', 'tests/browsers']) walk(dir);
  return out;
}

function testCheckProblems(rootDir, pkg) {
  const files = listTestFiles(rootDir);
  const check = String((pkg && pkg.scripts && pkg.scripts.check) || '');
  const checked = new Set();
  for (const part of check.split(' && ')) {
    const match = /^node\s+--check\s+(\S+)$/.exec(part.trim());
    if (match) checked.add(match[1]);
  }
  const missing = files.filter((rel) => !checked.has(rel));
  return { files, missing };
}

function scriptPathProblems(rootDir, pkg) {
  const scripts = (pkg && pkg.scripts) || {};
  const names = Object.keys(scripts);
  const missing = [];
  const duplicates = [];
  const bad = [];
  let paths = 0;
  for (const name of names) {
    const parts = String(scripts[name] || '').split(' && ');
    const seen = new Set();
    let repeats = 0;
    for (const part of parts) {
      const rel = nodePathOf(part);
      if (!rel) continue;
      paths += 1;
      if (seen.has(rel)) repeats += 1;
      seen.add(rel);
      if (!exists(path.join(rootDir, rel))) missing.push({ script: name, path: rel });
    }
    if (repeats) duplicates.push({ script: name, count: repeats });
  }
  for (const item of duplicates) bad.push('script ' + item.script + ' lists ' + item.count + ' duplicate step' + (item.count === 1 ? '' : 's'));
  for (const item of missing) bad.push('script ' + item.script + ' names a missing file ' + item.path);
  return { scripts: names.length, paths, missing, duplicates, bad };
}

function sortChangelogEntries(text, currentVersion) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const normalized = text.split('\r\n').join('\n');
  const header = /^# Changelog\n\n/.exec(normalized);
  if (!header) return { ok: false, detail: 'CHANGELOG.md has no # Changelog header' };
  const body = normalized.slice(header[0].length);
  const starts = [];
  for (const match of body.matchAll(/^## /gm)) starts.push(match.index);
  if (starts.length < 2) return { ok: true, text: normalized.split('\n').join(eol) };
  const entries = [];
  for (let i = 0; i < starts.length; i += 1) {
    const chunk = body.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : body.length);
    const heading = /^## (\d+\.\d+\.\d+) — \d{4}-\d{2}-\d{2}\s*$/m.exec(chunk.split('\n')[0] || '');
    if (!heading) return { ok: false, detail: 'CHANGELOG.md has a heading that is not X.Y.Z — YYYY-MM-DD' };
    const version = heading[1];
    if (currentVersion && compareVersions(version, currentVersion) > 0) {
      return { ok: false, detail: 'CHANGELOG.md has ' + version + ' ahead of the userscript ' + currentVersion };
    }
    entries.push({ version, chunk: chunk.replace(/\s+$/, '') });
  }
  const sorted = entries.slice().sort((a, b) => compareVersions(b.version, a.version));
  const same = sorted.every((entry, index) => entry.version === entries[index].version);
  if (same) return { ok: true, text: normalized.split('\n').join(eol) };
  const out = header[0] + sorted.map((entry) => entry.chunk).join('\n\n') + '\n';
  return { ok: true, text: out.split('\n').join(eol) };
}

function checkReportText(obs) {
  const lines = [
    '# Check report',
    '',
    'Version: ' + (obs.version || 'unknown'),
    'Date: ' + String(obs.timestamp || new Date().toISOString()).slice(0, 10),
    '',
    '## Checks',
    '',
    '| Check | OK | Detail |',
    '| --- | --- | --- |',
  ];
  const checks = (Array.isArray(obs.checks) ? obs.checks : []).filter((item) => item && item.name !== 'check_report');
  for (const item of checks) {
    const detail = String(item.detail || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
    lines.push('| `' + item.name + '` | ' + (item.ok ? 'yes' : 'no') + ' | ' + detail + ' |');
  }
  const tests = obs.tests || {};
  lines.push(
    '',
    '## Tests',
    '',
    '- command: ' + (tests.command || 'unknown'),
    '- total: ' + (Number(tests.total) || 0) + ', passed: ' + (Number(tests.passed) || 0) + ', failed: ' + (Number(tests.failed) || 0) + ', skipped: ' + (Number(tests.skipped) || 0),
  );
  const deps = obs.deps || {};
  lines.push(
    '',
    '## Dependencies',
    '',
    '- declared: ' + (Number(deps.declared) || 0) + ', missing: ' + (Number(deps.missing) || 0) + ', pinned: ' + (Number(deps.pinned) || 0) + ', outdated: ' + (Number(deps.outdated) || 0),
  );
  const errors = (Array.isArray(obs.errors) ? obs.errors : []).filter((err) => !/^check_report:/.test(String(err)));
  lines.push('', '## Errors', '');
  if (errors.length) for (const err of errors) lines.push('- ' + String(err).replace(/\s+/g, ' ').slice(0, 300));
  else lines.push('- none');
  lines.push('');
  return lines.join('\n');
}

// The report check compares the version and the yes/no row of every check,
// not the date or the test count: a dry run without tests or a new day must
// not make a current report stale.
function checkReportProblems(obs, text) {
  if (!text) return 'check report is missing';
  const version = ((text.match(/^Version:\s*(.+)$/m) || [])[1] || '').trim();
  if (version !== String(obs.version || 'unknown')) return 'check report is for version ' + (version || 'unknown');
  const rows = new Map();
  for (const match of text.matchAll(/^\|\s*`([^`]+)`\s*\|\s*(yes|no)\s*\|/gm)) {
    rows.set(match[1], match[2] === 'yes');
  }
  const checks = (Array.isArray(obs.checks) ? obs.checks : []).filter((item) => item && item.name !== 'check_report');
  const missing = [];
  const stale = [];
  const expected = new Set();
  for (const item of checks) {
    expected.add(item.name);
    if (!rows.has(item.name)) missing.push(item.name);
    else if (rows.get(item.name) !== !!item.ok) stale.push(item.name);
  }
  const extra = [...rows.keys()].filter((name) => !expected.has(name));
  if (missing.length) return 'check report is missing checks: ' + missing.slice(0, 4).join(', ');
  if (stale.length) return 'check report is stale for: ' + stale.slice(0, 4).join(', ');
  if (extra.length) return 'check report lists old checks: ' + extra.slice(0, 4).join(', ');
  return '';
}

function memoryHealthProblems(raw) {
  const bad = [];
  if (!isObj(raw)) return ['memory is missing or not an object'];
  const stats = isObj(raw.stats) ? raw.stats : {};
  for (const kind of Object.keys(stats).sort()) {
    const stat = stats[kind];
    if (!isObj(stat)) continue;
    const wins = Number(stat.wins) || 0;
    const losses = Number(stat.losses) || 0;
    const tries = Number(stat.tries) || 0;
    if (!tries) bad.push(kind + ' has no tries');
    else if (tries !== wins + losses) bad.push(kind + ' tries ' + tries + ' != wins + losses ' + (wins + losses));
  }
  const blocked = Array.isArray(raw.blocked) ? raw.blocked : [];
  const keys = new Set();
  for (const item of blocked) {
    if (!isObj(item)) continue;
    const key = String(item.kind) + '\u0000' + String(item.context);
    if (keys.has(key)) bad.push('duplicate blocked ' + item.kind + ' (' + item.context + ')');
    keys.add(key);
    if ((Number(item.failures) || 0) < core.BLOCK_AFTER) bad.push('blocked ' + item.kind + ' (' + item.context + ') has fewer than ' + core.BLOCK_AFTER + ' failures');
    if (item.cooldown_ms !== undefined) {
      const cd = Number(item.cooldown_ms);
      if (!Number.isFinite(cd) || cd < core.RETRY_COOLDOWN_MS || cd > core.RETRY_COOLDOWN_MAX_MS) {
        bad.push('blocked ' + item.kind + ' (' + item.context + ') has a bad cooldown');
      }
    }
  }
  const history = Array.isArray(raw.history) ? raw.history : [];
  if (history.length > core.HISTORY_MAX) bad.push('history has ' + history.length + ' entries (max ' + core.HISTORY_MAX + ')');
  return bad;
}

function createNodeAgent(rootDir, options) {
  const root = path.resolve(rootDir || REPO_ROOT);
  const opts = options || {};
  const memoryPath = path.join(root, MEMORY_FILE);
  const reportPath = path.join(root, REPORT_FILE);

  function readMemory() {
    if (!exists(memoryPath)) return null;
    try {
      return JSON.parse(readLf(memoryPath));
    } catch (_) {
      return null;
    }
  }

  function writeMemory(mem) {
    fs.mkdirSync(path.dirname(memoryPath), { recursive: true });
    const tmp = memoryPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(mem, null, 2) + '\n');
    fs.renameSync(tmp, memoryPath);
    return true;
  }

  
// Palette parity between the race panel sheet and the garage sheet. Each
// shadow root carries its own copy of the theme tokens; this check catches a
// token that was edited on one side only. Carbon lives in the base block and
// the garage keeps its own lifted --dim and skips panel-only tokens.
const THEME_TOKEN_THEMES = ['aurora', 'sunset', 'ice', 'violet', 'rgb'];
const THEME_PANEL_ONLY = ['--card', '--card-rule', '--ink-on-acc', '--ink-warn-hi', '--medal-1', '--medal-2', '--medal-3'];

function cssTokenMap(body) {
  const clean = String(body || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const map = new Map();
  for (const match of clean.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) map.set(match[1], match[2].trim());
  return map;
}

function cssThemeBlocks(text, selector) {
  const blocks = new Map();
  const re = new RegExp(selector + '\\[data-theme="([a-z]+)"\\]\\s*\\{([^}]*)\\}', 'g');
  for (const match of String(text || '').matchAll(re)) blocks.set(match[1], match[2]);
  return blocks;
}

function cssBaseBody(text, selector) {
  const match = new RegExp('\\n[ \\t]*' + selector + ' \\{').exec(String(text || ''));
  if (!match) return '';
  const open = text.indexOf('{', match.index);
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

function themeTokenProblems(rootDir) {
  const panel = readLf(path.join(rootDir, 'src', '79-panel-css.js'));
  const garage = readLf(path.join(rootDir, 'src', '89-queue-garage-html.js'));
  const bad = [];
  if (!panel) bad.push('src/79-panel-css.js is missing');
  if (!garage) bad.push('src/89-queue-garage-html.js is missing');
  if (bad.length) return { bad, themes: 0 };
  const panelThemes = cssThemeBlocks(panel, '\\.panel');
  const garageThemes = cssThemeBlocks(garage, '\\.p');
  for (const theme of THEME_TOKEN_THEMES) {
    const fromPanel = cssTokenMap(panelThemes.get(theme) || '');
    const fromGarage = cssTokenMap(garageThemes.get(theme) || '');
    if (!fromPanel.size) bad.push(theme + ': panel theme is missing');
    if (!fromGarage.size) bad.push(theme + ': garage theme is missing');
    if (!fromPanel.size || !fromGarage.size) continue;
    for (const [name, value] of fromPanel) {
      if (fromGarage.get(name) !== value) bad.push(theme + ' ' + name + ': panel ' + value + ' vs garage ' + (fromGarage.get(name) || 'missing'));
    }
    for (const name of fromGarage.keys()) {
      if (!fromPanel.has(name)) bad.push(theme + ' ' + name + ': only in the garage');
    }
  }
  const panelBase = cssTokenMap(cssBaseBody(panel, '\\.panel'));
  const garageBase = cssTokenMap(cssBaseBody(garage, '\\.p'));
  if (!panelBase.size) bad.push('panel base theme is missing');
  if (!garageBase.size) bad.push('garage base theme is missing');
  for (const [name, value] of panelBase) {
    if (name === '--dim') continue;
    if (!garageBase.has(name)) {
      if (!THEME_PANEL_ONLY.includes(name)) bad.push('carbon ' + name + ': missing from the garage');
      continue;
    }
    if (garageBase.get(name) !== value) bad.push('carbon ' + name + ': panel ' + value + ' vs garage ' + garageBase.get(name));
  }
  for (const name of garageBase.keys()) {
    if (!panelBase.has(name)) bad.push('carbon ' + name + ': only in the garage');
  }
  return { bad, themes: THEME_TOKEN_THEMES.length };
}

function replaceThemeBlockBody(text, selector, theme, body) {
  const re = new RegExp('(' + selector + '\\[data-theme="' + theme + '"\\]\\s*\\{)([^}]*)(\\})');
  if (re.test(text)) return text.replace(re, (match, open, oldBody, close) => open + body + close);
  return text;
}

function syncThemeTokens(rootDir) {
  const panelPath = path.join(rootDir, 'src', '79-panel-css.js');
  const garagePath = path.join(rootDir, 'src', '89-queue-garage-html.js');
  const panel = readLf(panelPath);
  let garage = readLf(garagePath);
  if (!panel || !garage) return { ok: false, changed: false, detail: 'theme sheets are missing' };
  const before = garage;
  const panelThemes = cssThemeBlocks(panel, '\\.panel');
  const garageThemes = cssThemeBlocks(garage, '\\.p');
  for (const theme of THEME_TOKEN_THEMES) {
    const panelBody = panelThemes.get(theme);
    if (!panelBody) continue;
    const garageBody = garageThemes.get(theme) || '';
    const panelMap = cssTokenMap(panelBody);
    let nextBody = garageBody;
    for (const [name, value] of panelMap) {
      const tokenRe = new RegExp('(' + name.replace(/[-]/g, '\\-') + '\\s*:\\s*)([^;]+)(;)');
      if (tokenRe.test(nextBody)) nextBody = nextBody.replace(tokenRe, (m, a, old, c) => a + value + c);
      else nextBody += ' ' + name + ': ' + value + ';';
    }
    if (nextBody !== garageBody) {
      if (garageThemes.has(theme)) garage = replaceThemeBlockBody(garage, '\\.p', theme, nextBody);
      else {
        const styleEnd = garage.indexOf('</style>');
        if (styleEnd >= 0) garage = garage.slice(0, styleEnd) + '.p[data-theme="' + theme + '"] {' + nextBody + '}\n' + garage.slice(styleEnd);
      }
    }
  }
  const panelBase = cssTokenMap(cssBaseBody(panel, '\\.panel'));
  const garageBaseBody = cssBaseBody(garage, '\\.p');
  if (garageBaseBody && panelBase.size) {
    const garageBase = cssTokenMap(garageBaseBody);
    let nextBase = garageBaseBody;
    for (const [name, value] of panelBase) {
      if (name === '--dim' || THEME_PANEL_ONLY.includes(name)) continue;
      const tokenRe = new RegExp('(' + name.replace(/[-]/g, '\\-') + '\\s*:\\s*)([^;]+)(;)');
      if (tokenRe.test(nextBase)) nextBase = nextBase.replace(tokenRe, (m, a, old, c) => a + value + c);
      else if (garageBase.has(name)) nextBase += ' ' + name + ': ' + value + ';';
    }
    if (nextBase !== garageBaseBody) {
      const start = garage.indexOf(garageBaseBody);
      if (start >= 0) garage = garage.slice(0, start) + nextBase + garage.slice(start + garageBaseBody.length);
    }
  }
  if (garage === before) return { ok: true, changed: false, detail: 'panel and garage theme tokens already match' };
  fs.writeFileSync(garagePath, garage);
  return { ok: true, changed: true, detail: 'synced the garage theme tokens from the panel sheet' };
}

function observe(observeOptions) {
    const o = Object.assign({}, opts, observeOptions || {});
    const started = Date.now();
    const observedAt = new Date().toISOString();
    const markers = readVersionMarkers(root);
    const pkg = markers.pkg;
    const version = markers.headerVersion || markers.packageVersion || '';

    const versionBad = [];
    if (!version) versionBad.push('src/00-header.js has no @version');
    else {
      if (markers.configVersion !== version) versionBad.push('config ' + (markers.configVersion || 'missing'));
      if (markers.packageVersion !== version) versionBad.push('package ' + (markers.packageVersion || 'missing'));
      if (markers.lockVersion !== version) versionBad.push('lock ' + (markers.lockVersion || 'missing'));
      if (markers.lockRootVersion !== version) versionBad.push('lock root ' + (markers.lockRootVersion || 'missing'));
    }
    const versionOk = versionBad.length === 0;
    const meta = packageMetaProblems(root, pkg);
    const metaOk = meta.bad.length === 0;
    const metaDetail = metaOk
      ? 'package name, private flag, license, author and repository match the repo'
      : meta.bad.slice(0, 3).join('; ');
    const lockMeta = lockMetaProblems(root, pkg);
    const lockMetaOk = lockMeta.bad.length === 0;
    const lockMetaDetail = lockMetaOk
      ? 'lock name, license, engines and devDependencies match package.json'
      : lockMeta.bad.slice(0, 3).join('; ');
    const suites = suitesDocProblems(root, pkg);
    const suitesOk = suites.bad.length === 0;
    const suitesDetail = suitesOk
      ? 'docs/SUITES.md matches package.json test (' + suites.unitTests + ' unit test files) and ' + suites.commands + ' docs npm commands exist'
      : suites.bad.slice(0, 3).join('; ');

    const moduleDocs = moduleDocsProblems(root);
    const moduleDocsOk = moduleDocs.bad.length === 0;
    const moduleDocsDetail = moduleDocsOk
      ? 'src/README.md lists ' + moduleDocs.modules.length + ' modules in build order'
      : moduleDocs.bad.slice(0, 3).join('; ');

    const scriptPath = path.join(root, 'nitro-wraith.user.js');
    const metaPath = path.join(root, 'nitro-wraith.meta.js');
    const sumsPath = path.join(root, 'SHA256SUMS.txt');
    const scriptText = readLf(scriptPath);
    const metaText = readLf(metaPath);
    const sumsText = readLf(sumsPath);

    let expectedSource = '';
    let expectedMeta = '';
    let buildError = '';
    const buildStarted = Date.now();
    try {
      expectedSource = build.bundle(root);
      expectedMeta = build.metaHeader(expectedSource);
    } catch (err) {
      buildError = err && err.message ? err.message : String(err);
    }
    const buildMs = Date.now() - buildStarted;
    const freshBad = [];
    if (buildError) freshBad.push(buildError);
    else {
      if (scriptText !== expectedSource) freshBad.push('nitro-wraith.user.js is stale');
      if (metaText !== expectedMeta) freshBad.push('nitro-wraith.meta.js is stale');
    }
    const buildOk = freshBad.length === 0;

    const themeCheck = themeTokenProblems(root);
    const themeOk = themeCheck.bad.length === 0;
    const themeDetail = themeOk
      ? 'panel and garage theme tokens match for ' + themeCheck.themes + ' themes and the carbon base'
      : themeCheck.bad.slice(0, 3).join('; ');

    let sumsOk = false;
    let sumsDetail = 'SHA256SUMS.txt is missing';
    if (exists(scriptPath) && exists(metaPath)) {
      const expectedSums = build.sumsFor(scriptText, metaText);
      sumsOk = sumsText === expectedSums;
      sumsDetail = sumsOk ? 'SHA256SUMS.txt matches the script and meta' : 'SHA256SUMS.txt does not match the built files';
    }

    const readme = readLf(path.join(root, 'README.md'));
    const changelog = readLf(path.join(root, 'CHANGELOG.md'));
    const security = readLf(path.join(root, 'SECURITY.md'));
    const srcReadme = readLf(path.join(root, 'src', 'README.md'));
    const researchRel = path.join('docs', 'research', 'round-' + (version || '0.0.0') + '.md');
    const research = readLf(path.join(root, researchRel));

    const releaseBad = [];
    let readmeBlock = null;
    if (!readme) releaseBad.push('README.md is missing');
    else if (!changelog) releaseBad.push('CHANGELOG.md is missing');
    else {
      try {
        const entry = readmeTool.latestEntry(changelog);
        readmeBlock = readmeTool.render(entry, '\n');
        if (entry.version !== version) releaseBad.push('CHANGELOG.md is at ' + entry.version + ', userscript is ' + (version || 'missing'));
        if (!readme.includes(readmeBlock)) releaseBad.push('README release block is stale');
        if (!readme.includes('version-' + version + '-')) releaseBad.push('README version badge is not ' + version);
        if (!readme.includes('releases/tag/v' + version)) releaseBad.push('README release link is not v' + version);
      } catch (err) {
        releaseBad.push(err && err.message ? err.message : String(err));
      }
    }
    const releaseOk = releaseBad.length === 0;

    const readmeTruthBad = [];
    if (!readme) readmeTruthBad.push('README.md is missing');
    else {
      const badge = (/version-(\d+\.\d+\.\d+)-/.exec(readme) || [])[1] || '';
      const heading = (/\*\*\[(\d+\.\d+\.\d+)\]\(/.exec(readme) || [])[1] || '';
      if (!version) readmeTruthBad.push('userscript has no version');
      else {
        if (badge !== version) readmeTruthBad.push('README badge is ' + (badge || 'missing'));
        if (heading !== version) readmeTruthBad.push('README release heading is ' + (heading || 'missing'));
        if (markers.packageVersion !== version) readmeTruthBad.push('package is ' + (markers.packageVersion || 'missing'));
      }
      const scripts = new Set(Object.keys((pkg && pkg.scripts) || {}));
      const missing = [...scanNpmCommands(readme)].filter((name) => !scripts.has(name)).sort();
      if (missing.length) readmeTruthBad.push('README names npm scripts that do not exist: ' + missing.join(', '));
    }
    const readmeTruthOk = readmeTruthBad.length === 0;

    const docsBad = [];
    const topHeading = /^## (\d+\.\d+\.\d+) — \d{4}-\d{2}-\d{2}\s*$/m.exec(changelog);
    if (!changelog.includes('## ' + version + ' — ')) docsBad.push('CHANGELOG has no ' + (version || 'current') + ' entry');
    else if (topHeading && topHeading[1] !== version) docsBad.push('CHANGELOG top entry is ' + topHeading[1]);
    if (!research) docsBad.push('missing ' + researchRel.split(path.sep).join('/'));
    else if (!research.includes(version)) docsBad.push(researchRel.split(path.sep).join('/') + ' does not name ' + version);
    const docsOk = docsBad.length === 0;

    const agentDocsBad = [];
    const agentSection = readmeAgentSection(readme);
    if (!readme.includes('## Repo agent')) agentDocsBad.push('README has no Repo agent section');
    if (!agentSection.includes('node tools/agent-cli.mjs run')) agentDocsBad.push('README has no CLI command');
    if (!agentSection.includes('.agent/memory.json')) agentDocsBad.push('README has no memory path');
    if (!agentSection.includes('agent:')) agentDocsBad.push('README has no report line example');
    for (const token of ['workflow_pins', 'workflow_permissions', 'fix_workflow_permissions', 'check_report', 'docs_links', 'script_paths', 'gitignore_guard', 'tool_checks', 'test_checks', 'package_meta', 'lock_meta', 'sync_lock_meta', 'suites_doc', 'fix_suites_doc', 'module_docs', 'fix_module_docs', 'theme_tokens', 'sync_theme_tokens', 'scopeExploreBonus', 'scopeWeight', 'research_notes', 'test_manifest', 'fix_changelog_heading', 'sort_changelog', 'dedupe_scripts', 'fix_gitignore', 'add_tool_checks', 'add_test_checks', 'fix_package_meta', 'create_research_note', 'add_test_files']) {
      if (!agentSection.includes(token)) agentDocsBad.push('README does not mention ' + token);
    }
    if (!srcReadme.includes('`agent.js`')) agentDocsBad.push('src/README.md has no agent.js row');
    if (!security.includes('nw.agent')) agentDocsBad.push('SECURITY has no nw.agent key');
    if (!security.includes('tools/agent-cli.mjs')) agentDocsBad.push('SECURITY has no CLI note');
    const agentDocsOk = agentDocsBad.length === 0;

    let englishOk = false;
    let englishDetail = 'nitro-wraith.user.js is missing';
    const englishStarted = Date.now();
    if (scriptText) {
      try {
        const findings = checkEnglish.findingsFor(scriptText);
        englishOk = findings.length === 0;
        englishDetail = englishOk
          ? 'no Spanish leftovers in the built userscript'
          : findings.slice(0, 3).join('; ').slice(0, 300);
      } catch (err) {
        englishOk = false;
        englishDetail = 'English check failed to parse: ' + (err && err.message ? err.message : String(err)).slice(0, 200);
      }
    }
    const englishMs = Date.now() - englishStarted;

    let memoryOk = false;
    let memoryDetail = 'memory file is missing';
    let memoryHealthOk = false;
    let memoryHealthDetail = 'memory is missing';
    if (exists(memoryPath)) {
      const raw = readLf(memoryPath);
      try {
        const parsed = JSON.parse(raw);
        const valid = core.validateMemory(parsed);
        memoryOk = valid.ok;
        memoryDetail = valid.ok ? 'memory is valid' : 'memory file is invalid: ' + valid.detail;
        if (valid.ok) {
          const health = memoryHealthProblems(parsed);
          memoryHealthOk = health.length === 0;
          memoryHealthDetail = memoryHealthOk ? 'memory is healthy' : health.slice(0, 3).join('; ');
        } else {
          memoryHealthDetail = 'memory file is invalid: ' + valid.detail;
        }
      } catch (_) {
        memoryOk = false;
        memoryDetail = 'memory file is not valid JSON';
        memoryHealthDetail = 'memory file is not valid JSON';
      }
    }

    const changelogBad = changelogFormatProblems(changelog);
    const changelogFormatOk = changelogBad.length === 0;

    const researchNotes = listResearchNotes(root);
    const expectedIndex = researchIndexText(researchNotes);
    const researchIndexRel = 'docs/research/INDEX.md';
    const researchIndexTextNow = readLf(path.join(root, RESEARCH_INDEX));
    const researchIndexOk = researchIndexTextNow === expectedIndex;
    const researchIndexDetail = researchIndexOk
      ? researchIndexRel + ' lists ' + researchNotes.length + ' round notes'
      : !researchIndexTextNow
        ? researchIndexRel + ' is missing'
        : researchIndexRel + ' is stale';
    const noteCheck = researchNoteProblems(root, changelog);
    const researchNotesOk = noteCheck.bad.length === 0;
    const researchNotesDetail = researchNotesOk
      ? noteCheck.files.length + ' research note' + (noteCheck.files.length === 1 ? '' : 's') + ' match the CHANGELOG and name their version'
      : noteCheck.bad.slice(0, 3).join('; ');

    const panelMap = runCheck(() => panelMapTool.checkDoc(root), (res) => 'PANEL-MAP.md is current: 80-panel.js ' + res.total + ' lines, ' + res.rows + ' declarations verified.');
    const archive = runCheck(() => archiveTool.check(root), (count) => 'archive: ' + count + ' frozen records match their hashes.');

    const testsStarted = Date.now();
    const testRun = runTests(root, pkg, o);
    const tests = testRun.tests;
    const testsSkipped = tests.command === 'skipped' || tests.command === 'no unit tests found';
    const testsMs = testsSkipped ? 0 : Date.now() - testsStarted;
    const testsOk = testsSkipped || (tests.total > 0 && tests.failed === 0);

    const ci = readCi(root, o);
    const ciOk = ci.workflows.includes('check.yml') && ci.workflows.includes('release.yml') && ci.workflows.includes('release-verify.yml');
    const ciDetail = ciOk ? 'workflows ' + ci.workflows.join(', ') : 'missing check.yml, release.yml or release-verify.yml';

    const pins = workflowPinProblems(root);
    const pinsOk = pins.bad.length === 0;
    const pinsDetail = pinsOk
      ? pins.pins + ' action pin' + (pins.pins === 1 ? '' : 's') + ' across ' + pins.files.length + ' workflow' + (pins.files.length === 1 ? '' : 's') + ' are SHA pinned'
      : pins.bad.slice(0, 3).join('; ');
    const perms = workflowPermissionProblems(root);
    const permsOk = perms.bad.length === 0;
    const permsDetail = permsOk
      ? perms.files.length + ' workflow' + (perms.files.length === 1 ? '' : 's') + ' set top-level permissions'
      : perms.bad.slice(0, 3).join('; ');
    const links = docsLinkProblems(root);
    const linksOk = links.bad.length === 0;
    const linksDetail = linksOk
      ? links.links + ' relative link' + (links.links === 1 ? '' : 's') + ' in ' + links.files.length + ' markdown file' + (links.files.length === 1 ? '' : 's') + ' resolve'
      : links.bad.slice(0, 3).join('; ');
    const scriptPaths = scriptPathProblems(root, pkg);
    const scriptPathsOk = scriptPaths.bad.length === 0;
    const scriptPathsDetail = scriptPathsOk
      ? scriptPaths.paths + ' node path' + (scriptPaths.paths === 1 ? '' : 's') + ' in ' + scriptPaths.scripts + ' script' + (scriptPaths.scripts === 1 ? '' : 's') + ' exist with no repeats'
      : scriptPaths.bad.slice(0, 3).join('; ');
    const manifest = unitTestManifestProblems(root, pkg);
    const manifestOk = manifest.bad.length === 0;
    const manifestDetail = manifestOk
      ? manifest.files.length + ' unit test file' + (manifest.files.length === 1 ? '' : 's') + ' are listed in the test and test:unit scripts'
      : manifest.bad.slice(0, 3).join('; ');
    const ignore = gitignoreProblems(root);
    const ignoreOk = ignore.missing.length === 0;
    const ignoreDetail = ignoreOk
      ? ignore.required.length + ' required ignore patterns are present'
      : '.gitignore is missing ' + ignore.missing.slice(0, 3).join(', ');
    const toolChecks = toolCheckProblems(root, pkg);
    const toolChecksOk = toolChecks.missing.length === 0;
    const toolChecksDetail = toolChecksOk
      ? toolChecks.files.length + ' tool files are syntax-checked by the check script'
      : 'check script does not syntax-check ' + toolChecks.missing.slice(0, 3).join(', ');
    const testChecks = testCheckProblems(root, pkg);
    const testChecksOk = testChecks.missing.length === 0;
    const testChecksDetail = testChecksOk
      ? testChecks.files.length + ' test files are syntax-checked by the check script'
      : 'check script does not syntax-check ' + testChecks.missing.slice(0, 3).join(', ');
    const deps = countDeps(root, pkg);

    const checks = [
      { name: 'version_sync', ok: versionOk, detail: versionOk ? 'version ' + version + ' everywhere' : versionBad.join('; ') },
      { name: 'package_meta', ok: metaOk, detail: metaDetail },
      { name: 'lock_meta', ok: lockMetaOk, detail: lockMetaDetail },
      { name: 'suites_doc', ok: suitesOk, detail: suitesDetail },
      { name: 'module_docs', ok: moduleDocsOk, detail: moduleDocsDetail },
      { name: 'build_fresh', ok: buildOk, detail: buildOk ? 'script and meta match src/' : freshBad.join('; ') },
      { name: 'checksums', ok: sumsOk, detail: sumsDetail },
      { name: 'theme_tokens', ok: themeOk, detail: themeDetail },
      { name: 'readme_release', ok: releaseOk, detail: releaseOk ? 'README release block matches CHANGELOG and version' : releaseBad.join('; ') },
      { name: 'readme_truth', ok: readmeTruthOk, detail: readmeTruthOk ? 'README version and npm commands are current' : readmeTruthBad.join('; ') },
      { name: 'release_docs', ok: docsOk, detail: docsOk ? 'CHANGELOG and research note are current' : docsBad.join('; ') },
      { name: 'changelog_format', ok: changelogFormatOk, detail: changelogFormatOk ? 'CHANGELOG headings are dated and sorted newest first' : changelogBad.slice(0, 3).join('; ') },
      { name: 'agent_docs', ok: agentDocsOk, detail: agentDocsOk ? 'README, src/README and SECURITY cover the repo agent' : agentDocsBad.join('; ') },
      { name: 'english', ok: englishOk, detail: englishDetail },
      { name: 'memory_valid', ok: memoryOk, detail: memoryDetail },
      { name: 'memory_health', ok: memoryHealthOk, detail: memoryHealthDetail },
      { name: 'research_index', ok: researchIndexOk, detail: researchIndexDetail },
      { name: 'research_notes', ok: researchNotesOk, detail: researchNotesDetail },
      { name: 'panel_map', ok: panelMap.ok, detail: panelMap.detail },
      { name: 'archive', ok: archive.ok, detail: archive.detail },
      { name: 'tests', ok: testsOk, detail: testsSkipped ? tests.command : tests.total ? tests.passed + '/' + tests.total + ' checks passed' + (tests.failed ? ', ' + tests.failed + ' failed' : '') : 'no tests ran' },
      { name: 'test_manifest', ok: manifestOk, detail: manifestDetail },
      { name: 'ci_workflows', ok: ciOk, detail: ciDetail },
      { name: 'workflow_pins', ok: pinsOk, detail: pinsDetail },
      { name: 'workflow_permissions', ok: permsOk, detail: permsDetail },
      { name: 'docs_links', ok: linksOk, detail: linksDetail },
      { name: 'script_paths', ok: scriptPathsOk, detail: scriptPathsDetail },
      { name: 'gitignore_guard', ok: ignoreOk, detail: ignoreDetail },
      { name: 'tool_checks', ok: toolChecksOk, detail: toolChecksDetail },
      { name: 'test_checks', ok: testChecksOk, detail: testChecksDetail },
    ];

    const reportSnapshot = { version, timestamp: observedAt, tests, deps, checks };
    const reportProblems = checkReportProblems(reportSnapshot, readLf(reportPath));
    checks.push({
      name: 'check_report',
      ok: !reportProblems,
      detail: reportProblems || 'check report matches the current checks',
    });

    const errors = [];
    const pushError = (msg) => {
      const text = String(msg || '').slice(0, 200);
      if (text && errors.length < 10 && !errors.includes(text)) errors.push(text);
    };
    for (const item of checks) if (!item.ok) pushError(item.name + ': ' + item.detail);
    for (const err of testRun.errors) pushError(err);
    const mem = core.sanitizeMemory(readMemory());
    for (let i = mem.history.length - 1; i >= 0 && errors.length < 10; i -= 1) {
      const row = mem.history[i];
      if (!row.ok) pushError(row.kind + ' (' + row.context + '): ' + row.detail);
    }

    const totalMs = Date.now() - started;
    return {
      version,
      tests,
      checks,
      ci: { workflows: ci.workflows, last: ci.last },
      errors: errors.slice(0, 10),
      deps,
      timing: {
        total_ms: totalMs,
        build_ms: buildMs,
        english_ms: englishMs,
        tests_ms: testsMs,
        checks_ms: Math.max(0, totalMs - testsMs),
      },
      timestamp: observedAt,
    };
  }

  function ruleList() {
    const check = (obs, name) => core.checkOf(obs, name);
    return [
      (obs) => {
        const item = check(obs, 'version_sync');
        if (!item || item.ok) return null;
        return { kind: 'sync_version', context: 'version', title: 'sync the version lines', reason: 'version lines do not match src/00-header.js', base: 0.95, expected: 'header, config, package and lock share one version' };
      },
      (obs) => {
        const item = check(obs, 'package_meta');
        if (!item || item.ok) return null;
        if (/LICENSE is missing or not MIT|package\.json is missing/.test(item.detail)) {
          return { kind: 'write_check_report', context: 'package_meta', title: 'write a check report for the package metadata', reason: 'package.json or LICENSE needs a manual fix', base: 0.4, expected: '.agent/check-report.md lists the package metadata problems' };
        }
        return { kind: 'fix_package_meta', context: 'package.json', title: 'fix the package metadata', reason: 'package.json name, private flag, license, author or repository is wrong', base: 0.66, expected: 'package.json matches the repo metadata' };
      },
      (obs) => {
        const item = check(obs, 'lock_meta');
        if (!item || item.ok) return null;
        return { kind: 'sync_lock_meta', context: 'package-lock.json', title: 'sync the lock metadata', reason: 'package-lock.json metadata does not match package.json', base: 0.65, expected: 'package-lock.json name, license, engines and devDependencies match package.json' };
      },
      (obs) => {
        const item = check(obs, 'suites_doc');
        if (!item || item.ok) return null;
        if (/missing npm script/.test(item.detail)) {
          return { kind: 'write_check_report', context: 'docs_commands', title: 'write a check report for the docs commands', reason: 'a doc names an npm script that does not exist', base: 0.4, expected: '.agent/check-report.md lists the missing docs commands' };
        }
        return { kind: 'fix_suites_doc', context: 'docs/SUITES.md', title: 'sync the docs suites table', reason: 'docs/SUITES.md does not match the package test script', base: 0.62, expected: 'docs/SUITES.md states the current unit test count and test contents' };
      },
      (obs) => {
        const item = check(obs, 'module_docs');
        if (!item || item.ok) return null;
        return { kind: 'fix_module_docs', context: 'src/README.md', title: 'sync the source module docs', reason: 'src/README.md module table does not match the build order', base: 0.63, expected: 'src/README.md lists the build modules in order' };
      },
      (obs) => {
        const item = check(obs, 'build_fresh');
        if (!item || item.ok) return null;
        return { kind: 'build_bundle', context: 'bundle', title: 'rebuild the userscript', reason: 'the built script, meta or checksums are stale', base: 0.9, expected: 'script, meta and checksums match src/' };
      },
      (obs) => {
        const item = check(obs, 'memory_valid');
        if (!item || item.ok) return null;
        return { kind: 'repair_memory', context: 'memory', title: 'repair agent memory', reason: 'memory file is missing or invalid', base: 0.85, expected: '.agent/memory.json is valid' };
      },
      (obs) => {
        const item = check(obs, 'checksums');
        if (!item || item.ok) return null;
        const fresh = check(obs, 'build_fresh');
        if (fresh && !fresh.ok) return null;
        return { kind: 'refresh_checksums', context: 'SHA256SUMS.txt', title: 'refresh checksums', reason: 'SHA256SUMS.txt does not match the built files', base: 0.8, expected: 'SHA256SUMS.txt matches the script and meta' };
      },
      (obs) => {
        const item = check(obs, 'theme_tokens');
        if (!item || item.ok) return null;
        return { kind: 'sync_theme_tokens', context: 'theme_tokens', title: 'sync the panel and garage theme tokens', reason: 'the garage palette drifted from the panel sheet', base: 0.64, expected: 'panel and garage theme tokens match for 5 themes and the carbon base' };
      },
      (obs) => {
        const item = check(obs, 'readme_release');
        if (!item || item.ok) return null;
        return { kind: 'sync_readme_release', context: 'README.md', title: 'sync the README release block', reason: 'the README release block is stale', base: 0.78, expected: 'README release block matches CHANGELOG and version' };
      },
      (obs) => {
        const item = check(obs, 'memory_health');
        if (!item || item.ok) return null;
        const valid = check(obs, 'memory_valid');
        if (!valid || !valid.ok) return null;
        return { kind: 'compact_memory', context: 'memory', title: 'compact agent memory', reason: 'memory counts do not match the schema', base: 0.75, expected: '.agent/memory.json is healthy and compact' };
      },
      (obs) => {
        const item = check(obs, 'readme_truth');
        if (!item || item.ok) return null;
        const release = check(obs, 'readme_release');
        if (release && !release.ok && !/npm scripts/.test(item.detail)) return null;
        return { kind: 'fix_readme_truth', context: 'README.md', title: 'fix README truth', reason: 'README version or npm commands are stale', base: 0.7, expected: 'README version and npm commands are current' };
      },
      (obs) => {
        const item = check(obs, 'agent_docs');
        if (!item || item.ok) return null;
        return { kind: 'fix_agent_docs', context: 'docs', title: 'fix the agent docs', reason: 'agent docs are missing in README, src/README or SECURITY', base: 0.65, expected: 'README, src/README and SECURITY cover the repo agent' };
      },
      (obs) => {
        const item = check(obs, 'script_paths');
        if (!item || item.ok) return null;
        if (/duplicate step/.test(item.detail)) {
          return { kind: 'dedupe_scripts', context: 'package.json', title: 'remove duplicate script steps', reason: 'a package script repeats the same command', base: 0.62, expected: 'package.json scripts list each command once' };
        }
        return { kind: 'write_check_report', context: 'script_paths', title: 'write a check report for the script paths', reason: 'a package script names a missing file', base: 0.4, expected: '.agent/check-report.md lists the missing script files' };
      },
      (obs) => {
        const item = check(obs, 'research_index');
        if (!item || item.ok) return null;
        return { kind: 'refresh_research_index', context: 'docs/research/INDEX.md', title: 'refresh the research index', reason: 'docs/research/INDEX.md is missing or stale', base: 0.55, expected: 'docs/research/INDEX.md lists every round note newest first' };
      },
      (obs) => {
        const item = check(obs, 'research_notes');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'research_notes', title: 'write a check report for the research notes', reason: 'a research note has a bad name, version or missing CHANGELOG entry', base: 0.4, expected: '.agent/check-report.md lists the research note problems' };
      },
      (obs) => {
        const item = check(obs, 'changelog_format');
        if (!item || item.ok) return null;
        if (/bad heading: ## \d+\.\d+\.\d+ - \d{4}-\d{2}-\d{2}/.test(item.detail)) {
          return { kind: 'fix_changelog_heading', context: 'CHANGELOG.md', title: 'fix the changelog heading', reason: 'a CHANGELOG heading uses a hyphen instead of a dash', base: 0.5, expected: 'CHANGELOG headings use ## X.Y.Z — YYYY-MM-DD' };
        }
        if (/is listed after/.test(item.detail)) {
          return { kind: 'sort_changelog', context: 'CHANGELOG.md', title: 'sort the changelog entries', reason: 'CHANGELOG entries are not newest first', base: 0.5, expected: 'CHANGELOG entries are newest first' };
        }
        return { kind: 'write_check_report', context: 'changelog_format', title: 'write a check report for the changelog format', reason: 'CHANGELOG headings or order need a fix', base: 0.4, expected: '.agent/check-report.md lists the changelog format problems' };
      },
      (obs) => {
        const item = check(obs, 'tests');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'tests', title: 'write a check report for the tests', reason: 'unit tests failed', base: 0.4, expected: '.agent/check-report.md lists the failing tests' };
      },
      (obs) => {
        const item = check(obs, 'test_manifest');
        if (!item || item.ok) return null;
        return { kind: 'add_test_files', context: 'package.json', title: 'add the missing unit tests', reason: 'a unit test file is not in the package test scripts', base: 0.68, expected: 'package.json test and test:unit scripts list every unit test file' };
      },
      (obs) => {
        const item = check(obs, 'english');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'english', title: 'write a check report for the English check', reason: 'Spanish leftovers were found', base: 0.4, expected: '.agent/check-report.md lists the lines' };
      },
      (obs) => {
        const item = check(obs, 'release_docs');
        if (!item || item.ok) return null;
        if (/^missing docs\/research\/round-/.test(item.detail)) {
          return { kind: 'create_research_note', context: 'docs/research', title: 'write the research note', reason: 'the research note for this version is missing', base: 0.58, expected: 'docs/research/round-<version>.md names the version' };
        }
        return { kind: 'write_check_report', context: 'release_docs', title: 'write a check report for the release docs', reason: 'release docs are missing', base: 0.4, expected: '.agent/check-report.md lists the missing docs' };
      },
      (obs) => {
        const item = check(obs, 'panel_map');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'panel_map', title: 'write a check report for the panel map', reason: 'docs/PANEL-MAP.md is stale', base: 0.4, expected: '.agent/check-report.md lists the panel map failure' };
      },
      (obs) => {
        const item = check(obs, 'archive');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'archive', title: 'write a check report for the archive', reason: 'a frozen record changed or is missing', base: 0.4, expected: '.agent/check-report.md lists the archive failure' };
      },
      (obs) => {
        const item = check(obs, 'ci_workflows');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'ci_workflows', title: 'write a check report for the CI workflows', reason: 'a CI workflow file is missing', base: 0.4, expected: '.agent/check-report.md lists the missing workflow' };
      },
      (obs) => {
        const item = check(obs, 'workflow_pins');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'workflow_pins', title: 'write a check report for the workflow pins', reason: 'a workflow action is not pinned to a SHA with a version label', base: 0.4, expected: '.agent/check-report.md lists the unpinned actions' };
      },
      (obs) => {
        const item = check(obs, 'workflow_permissions');
        if (!item || item.ok) return null;
        return { kind: 'fix_workflow_permissions', context: '.github/workflows', title: 'set workflow permissions', reason: 'a workflow has no top-level permissions block', base: 0.61, expected: 'every workflow sets top-level permissions' };
      },
      (obs) => {
        const item = check(obs, 'docs_links');
        if (!item || item.ok) return null;
        return { kind: 'write_check_report', context: 'docs_links', title: 'write a check report for the docs links', reason: 'a relative link in the docs points to a missing file', base: 0.4, expected: '.agent/check-report.md lists the missing link targets' };
      },
      (obs) => {
        const item = check(obs, 'gitignore_guard');
        if (!item || item.ok) return null;
        return { kind: 'fix_gitignore', context: '.gitignore', title: 'restore the gitignore guard', reason: '.gitignore is missing a required ignore pattern', base: 0.7, expected: '.gitignore ignores node_modules, release notes, logs and temp files' };
      },
      (obs) => {
        const item = check(obs, 'tool_checks');
        if (!item || item.ok) return null;
        return { kind: 'add_tool_checks', context: 'package.json', title: 'add the missing tool syntax checks', reason: 'a tool file is not syntax-checked by the check script', base: 0.64, expected: 'package.json check script runs node --check on every tool file' };
      },
      (obs) => {
        const item = check(obs, 'test_checks');
        if (!item || item.ok) return null;
        return { kind: 'add_test_checks', context: 'package.json', title: 'add the missing test syntax checks', reason: 'a test file is not syntax-checked by the check script', base: 0.63, expected: 'package.json check script runs node --check on every test file' };
      },
      (obs) => {
        const item = check(obs, 'check_report');
        const stale = !!(item && !item.ok);
        return {
          kind: 'write_check_report',
          context: 'repo',
          title: 'refresh the check report',
          reason: stale ? 'the check report is missing or stale' : 'keep the latest observation in .agent/check-report.md',
          base: stale ? 0.35 : 0.3,
          expected: '.agent/check-report.md matches the current checks',
        };
      },
    ];
  }

  function actionList() {
    return {
      sync_version: () => {
        const markers = readVersionMarkers(root);
        const version = markers.headerVersion;
        if (!version) return { ok: false, changed: false, detail: 'src/00-header.js has no @version' };
        const notes = [];
        const configPath = path.join(root, 'src', '10-config.js');
        const config = readLf(configPath);
        if (config && markers.configVersion !== version) {
          fs.writeFileSync(configPath, config.replace(/const VERSION = '[^']+';/, "const VERSION = '" + version + "';"));
          notes.push('src/10-config.js');
        }
        const pkgPath = path.join(root, 'package.json');
        const pkgRaw = readLf(pkgPath);
        if (pkgRaw && markers.packageVersion !== version) {
          const nextPkg = pkgRaw.replace(/^(\s*"version"\s*:\s*")[^"]+(")/m, '$1' + version + '$2');
          if (nextPkg !== pkgRaw) {
            fs.writeFileSync(pkgPath, nextPkg);
            notes.push('package.json');
          }
        }
        const lockPath = path.join(root, 'package-lock.json');
        const lockRaw = readLf(lockPath);
        if (lockRaw && (markers.lockVersion !== version || markers.lockRootVersion !== version)) {
          let seen = 0;
          const nextLock = lockRaw.replace(/^(\s{2,6}"version"\s*:\s*")[^"]+(")/gm, (match, before, after) => {
            if (seen < 2) {
              seen += 1;
              return before + version + after;
            }
            return match;
          });
          if (nextLock !== lockRaw) {
            fs.writeFileSync(lockPath, nextLock);
            notes.push('package-lock.json');
          }
        }
        return {
          ok: true,
          changed: notes.length > 0,
          detail: notes.length ? 'synced ' + notes.join(', ') + ' to ' + version : 'version lines already match ' + version,
        };
      },
      sync_lock_meta: () => {
        const pkgPath = path.join(root, 'package.json');
        const lockPath = path.join(root, 'package-lock.json');
        const pkgRaw = readLf(pkgPath);
        const lockRaw = readLf(lockPath);
        if (!pkgRaw) return { ok: false, changed: false, detail: 'package.json is missing' };
        if (!lockRaw) return { ok: false, changed: false, detail: 'package-lock.json is missing' };
        let pkg;
        let lock;
        try { pkg = JSON.parse(pkgRaw); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        try { lock = JSON.parse(lockRaw); } catch (_) { return { ok: false, changed: false, detail: 'package-lock.json is not valid JSON' }; }
        if (!isObj(pkg) || !isObj(lock)) return { ok: false, changed: false, detail: 'package files are not objects' };
        const rootPkg = isObj(lock.packages) && isObj(lock.packages['']) ? lock.packages[''] : null;
        if (!rootPkg) return { ok: false, changed: false, detail: 'package-lock.json has no packages root entry' };
        const notes = [];
        if (pkg.name !== undefined && (lock.name !== pkg.name || rootPkg.name !== pkg.name)) {
          lock.name = pkg.name;
          rootPkg.name = pkg.name;
          notes.push('name');
        }
        if (pkg.license !== undefined && rootPkg.license !== pkg.license) {
          rootPkg.license = pkg.license;
          notes.push('license');
        }
        if (pkg.engines !== undefined && !lockFieldEqual(rootPkg.engines, pkg.engines)) {
          rootPkg.engines = JSON.parse(JSON.stringify(pkg.engines));
          notes.push('engines');
        }
        if (pkg.devDependencies !== undefined && !lockFieldEqual(rootPkg.devDependencies, pkg.devDependencies)) {
          rootPkg.devDependencies = JSON.parse(JSON.stringify(pkg.devDependencies));
          notes.push('devDependencies');
        }
        if (!notes.length) return { ok: true, changed: false, detail: 'lock metadata is already current' };
        fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
        return { ok: true, changed: true, detail: 'lock metadata updated: ' + notes.join(', ') };
      },
      fix_suites_doc: () => {
        const suitesPath = path.join(root, 'docs', 'SUITES.md');
        const old = readLf(suitesPath);
        if (!old) return { ok: false, changed: false, detail: 'docs/SUITES.md is missing' };
        let pkg;
        try { pkg = JSON.parse(readLf(path.join(root, 'package.json'))); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        const unitTests = unitTestStepCount(pkg);
        if (!unitTests) return { ok: false, changed: false, detail: 'package.json test script has no unit test files' };
        const row = (old.match(/^\|\s*`npm test`\s*\|[^\n]*$/m) || [''])[0];
        if (!row) return { ok: false, changed: false, detail: 'docs/SUITES.md has no npm test row' };
        const cells = row.split('|');
        if (cells.length < 5) return { ok: false, changed: false, detail: 'docs/SUITES.md npm test row has a bad shape' };
        const hasLive = /tests\/live\//.test(String((pkg && pkg.scripts && pkg.scripts.test) || ''));
        cells[2] = ' build check, lint, panel-map and archive checks, ' + unitTests + ' unit test files' + (hasLive ? ', then `tests/live/live.test.js`' : '') + ' ';
        const next = old.replace(row, cells.join('|'));
        if (next === old) return { ok: true, changed: false, detail: 'docs/SUITES.md is already current' };
        fs.writeFileSync(suitesPath, next);
        return { ok: true, changed: true, detail: 'docs/SUITES.md updated: npm test row (' + unitTests + ' unit test files)' };
      },
      fix_module_docs: () => {
        const readmePath = path.join(root, 'src', 'README.md');
        const old = readLf(readmePath);
        if (!old) return { ok: false, changed: false, detail: 'src/README.md is missing' };
        const expected = Array.isArray(build.MODULES) ? build.MODULES : [];
        if (!expected.length) return { ok: false, changed: false, detail: 'tools/build.js has no modules' };
        const lines = old.split('\n');
        const areas = new Map();
        for (const line of lines) {
          const match = /^\|\s*`([^`]+\.js)`\s*\|\s*(.*?)\s*\|\s*$/.exec(line);
          if (match && !areas.has(match[1])) areas.set(match[1], match[2]);
        }
        const head = lines.findIndex((line) => /^\|\s*File\s*\|\s*Area\s*\|\s*$/.test(line));
        if (head < 0) return { ok: false, changed: false, detail: 'src/README.md has no module table' };
        let end = head + 1;
        while (end < lines.length && /^\|/.test(lines[end])) end += 1;
        const rows = expected.map((file) => '| `' + file + '` | ' + (areas.get(file) || 'Module in the build order') + ' |');
        const nextLines = lines.slice(0, head).concat(['| File | Area |', '| --- | --- |'], rows, lines.slice(end));
        const next = nextLines.join('\n');
        if (next === old) return { ok: true, changed: false, detail: 'src/README.md module table is already current' };
        fs.writeFileSync(readmePath, next);
        return { ok: true, changed: true, detail: 'src/README.md module table updated (' + expected.length + ' modules)' };
      },
      fix_workflow_permissions: () => {
        const dir = path.join(root, '.github', 'workflows');
        if (!exists(dir)) return { ok: false, changed: false, detail: '.github/workflows is missing' };
        const problems = workflowPermissionProblems(root);
        if (!problems.bad.length) return { ok: true, changed: false, detail: 'workflows already set top-level permissions' };
        const changed = [];
        for (const name of problems.files) {
          const file = path.join(dir, name);
          const old = readLf(file);
          const lines = old.split('\n');
          if (lines.some((line) => /^permissions:\s*/.test(line))) continue;
          let at = lines.findIndex((line) => /^jobs:\s*$/.test(line));
          if (at < 0) at = lines.length;
          const block = ['permissions:', '  contents: read', ''];
          if (at > 0 && lines[at - 1].trim() !== '') block.unshift('');
          lines.splice(at, 0, ...block);
          fs.writeFileSync(file, lines.join('\n'));
          changed.push(name);
        }
        return {
          ok: true,
          changed: changed.length > 0,
          detail: changed.length ? 'added top-level permissions to ' + changed.join(', ') : 'workflows already set top-level permissions',
        };
      },
      fix_gitignore: () => {
        const ignorePath = path.join(root, '.gitignore');
        const old = readLf(ignorePath);
        const problems = gitignoreProblems(root);
        if (!problems.missing.length) return { ok: true, changed: false, detail: 'required ignore patterns are already present' };
        const lines = problems.missing.slice();
        const head = old ? old.replace(/\s*$/, '\n') : '# Local files and build output\n';
        fs.writeFileSync(ignorePath, head + '\n# Repo agent guard\n' + lines.join('\n') + '\n');
        return { ok: true, changed: true, detail: 'added ignore patterns: ' + lines.join(', ') };
      },
      fix_package_meta: () => {
        const pkgPath = path.join(root, 'package.json');
        const raw = readLf(pkgPath);
        if (!raw) return { ok: false, changed: false, detail: 'package.json is missing' };
        let pkg;
        try { pkg = JSON.parse(raw); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        if (!pkg || typeof pkg !== 'object') return { ok: false, changed: false, detail: 'package.json is not an object' };
        if (!/^MIT License\b/.test(readLf(path.join(root, 'LICENSE')))) return { ok: false, changed: false, detail: 'LICENSE is missing or not MIT' };
        const notes = [];
        if (pkg.name !== PACKAGE_NAME) { pkg.name = PACKAGE_NAME; notes.push('name'); }
        if (pkg.private !== true) { pkg.private = true; notes.push('private'); }
        if (pkg.license !== 'MIT') { pkg.license = 'MIT'; notes.push('license'); }
        if (pkg.author !== PACKAGE_AUTHOR) { pkg.author = PACKAGE_AUTHOR; notes.push('author'); }
        const repo = pkg.repository && typeof pkg.repository === 'object' ? pkg.repository : {};
        if (!String(repo.url || '').includes('github.com/ezurinho/nitro-wraith')) {
          repo.type = repo.type || 'git';
          repo.url = PACKAGE_REPO_URL;
          pkg.repository = repo;
          notes.push('repository');
        }
        if (!notes.length) return { ok: true, changed: false, detail: 'package metadata is already current' };
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
        return { ok: true, changed: true, detail: 'package metadata updated: ' + notes.join(', ') };
      },
      build_bundle: () => {
        try {
          const res = build.write({ root, quiet: true });
          return {
            ok: true,
            changed: res.changed,
            detail: res.changed ? 'rebuilt ' + res.changedFiles.join(', ') : 'build is already current',
          };
        } catch (err) {
          return { ok: false, changed: false, detail: err && err.message ? err.message : String(err) };
        }
      },
      sync_theme_tokens: () => syncThemeTokens(root),
      refresh_checksums: () => {
        const scriptPath = path.join(root, 'nitro-wraith.user.js');
        const metaPath = path.join(root, 'nitro-wraith.meta.js');
        const sumsPath = path.join(root, 'SHA256SUMS.txt');
        if (!exists(scriptPath) || !exists(metaPath)) return { ok: false, changed: false, detail: 'built files are missing' };
        const sums = build.sumsFor(readLf(scriptPath), readLf(metaPath));
        const current = readLf(sumsPath);
        if (current === sums) return { ok: true, changed: false, detail: 'checksums are already current' };
        fs.writeFileSync(sumsPath, sums);
        return { ok: true, changed: true, detail: 'checksums refreshed' };
      },
      sync_readme_release: () => {
        const version = readVersionMarkers(root).headerVersion;
        const readmePath = path.join(root, 'README.md');
        const old = readLf(readmePath);
        if (!old) return { ok: false, changed: false, detail: 'README.md is missing' };
        let entry;
        try {
          entry = readmeTool.latestEntry(readLf(path.join(root, 'CHANGELOG.md')));
        } catch (err) {
          return { ok: false, changed: false, detail: err && err.message ? err.message : String(err) };
        }
        if (entry.version !== version) {
          return { ok: false, changed: false, detail: 'CHANGELOG.md is at ' + entry.version + ', userscript is ' + (version || 'missing') };
        }
        const start = old.indexOf('<!-- release:start -->');
        const end = old.indexOf('<!-- release:end -->', start + 1);
        if (start === -1 || end === -1) return { ok: false, changed: false, detail: 'README.md needs release:start and release:end markers' };
        const block = readmeTool.render(entry, '\n');
        let next = old.slice(0, start) + block + old.slice(end + '<!-- release:end -->'.length);
        next = next.replace(/version-\d+\.\d+\.\d+-/g, 'version-' + version + '-');
        next = next.replace(/releases\/tag\/v\d+\.\d+\.\d+/g, 'releases/tag/v' + version);
        if (next === old) return { ok: true, changed: false, detail: 'README release block is already current' };
        fs.writeFileSync(readmePath, next);
        return { ok: true, changed: true, detail: 'README release block synced to ' + version };
      },
      fix_readme_truth: () => {
        const version = readVersionMarkers(root).headerVersion;
        const readmePath = path.join(root, 'README.md');
        const old = readLf(readmePath);
        if (!old) return { ok: false, changed: false, detail: 'README.md is missing' };
        if (!version) return { ok: false, changed: false, detail: 'src/00-header.js has no @version' };
        let pkg = {};
        try { pkg = JSON.parse(readText(path.join(root, 'package.json'))); } catch (_) { pkg = {}; }
        const scripts = new Set(Object.keys((pkg && pkg.scripts) || {}));
        const missing = [...scanNpmCommands(old)].filter((name) => !scripts.has(name)).sort();
        if (missing.length) {
          return { ok: false, changed: false, detail: 'README.md names npm scripts that do not exist: ' + missing.join(', ') };
        }
        let next = old;
        const notes = [];
        const nextBadge = next.replace(/version-\d+\.\d+\.\d+-/g, 'version-' + version + '-');
        if (nextBadge !== next) { next = nextBadge; notes.push('version badge'); }
        const nextLink = next.replace(/releases\/tag\/v\d+\.\d+\.\d+/g, 'releases/tag/v' + version);
        if (nextLink !== next) { next = nextLink; notes.push('release link'); }
        const nextHeading = next.replace(/\*\*\[\d+\.\d+\.\d+\]\(([^)]*)\)\*\*/g, '**[' + version + ']($1)**');
        if (nextHeading !== next) { next = nextHeading; notes.push('release heading'); }
        if (next === old) return { ok: true, changed: false, detail: 'README is already current' };
        fs.writeFileSync(readmePath, next);
        return { ok: true, changed: true, detail: 'README updated: ' + notes.join(', ') };
      },
      fix_agent_docs: () => {
        const readmePath = path.join(root, 'README.md');
        const srcReadmePath = path.join(root, 'src', 'README.md');
        const securityPath = path.join(root, 'SECURITY.md');
        if (!exists(readmePath)) return { ok: false, changed: false, detail: 'README.md is missing' };
        if (!exists(srcReadmePath)) return { ok: false, changed: false, detail: 'src/README.md is missing' };
        if (!exists(securityPath)) return { ok: false, changed: false, detail: 'SECURITY.md is missing' };
        const notes = [];
        let readme = readLf(readmePath);
        const readmeNeeds = ['node tools/agent-cli.mjs run', '.agent/memory.json', 'agent:', 'workflow_pins', 'check_report', 'docs_links', 'script_paths', 'gitignore_guard', 'tool_checks', 'test_checks', 'package_meta', 'lock_meta', 'sync_lock_meta', 'suites_doc', 'fix_suites_doc', 'module_docs', 'fix_module_docs', 'theme_tokens', 'sync_theme_tokens', 'scopeExploreBonus', 'research_notes', 'test_manifest', 'fix_changelog_heading', 'sort_changelog', 'dedupe_scripts', 'fix_gitignore', 'add_tool_checks', 'add_test_checks', 'fix_package_meta', 'create_research_note', 'add_test_files'];
        if (!readme.includes('## Repo agent')) {
          fs.writeFileSync(readmePath, readme.replace(/\s*$/, '\n\n') + README_AGENT_SECTION);
          notes.push('README Repo agent section');
        } else if (readmeNeeds.some((token) => !readmeAgentSection(readme).includes(token))) {
          const extra = '\n\nRepo agent commands: `node tools/agent-cli.mjs run`; memory file: `.agent/memory.json`; report line: `agent: <last decision> · hit rate NN% (wins/tries) · N blocked`; checks: `workflow_pins`, `workflow_permissions`, `fix_workflow_permissions`, `check_report`, `docs_links`, `script_paths`, `gitignore_guard`, `tool_checks`, `test_checks`, `package_meta`, `lock_meta`, `sync_lock_meta`, `suites_doc`, `fix_suites_doc`, `module_docs`, `fix_module_docs`, `theme_tokens`, `sync_theme_tokens`, `scopeExploreBonus`, `scopeWeight`, `research_notes`, `test_manifest`; actions: `fix_changelog_heading`, `sort_changelog`, `dedupe_scripts`, `fix_gitignore`, `add_tool_checks`, `add_test_checks`, `fix_package_meta`, `sync_lock_meta`, `fix_suites_doc`, `fix_module_docs`, `fix_workflow_permissions`, `create_research_note`, `add_test_files`.\n';
          fs.writeFileSync(readmePath, addToAgentSection(readme, extra));
          notes.push('README Repo agent commands');
        }
        const srcReadme = readLf(srcReadmePath);
        if (!srcReadme.includes('`agent.js`')) {
          let nextSrc = '';
          if (srcReadme.includes('| `74-panel-dom.js` |')) {
            nextSrc = srcReadme.replace(/(\| `74-panel-dom\.js` \|[^\n]*\n)/, '$1' + SRC_README_ROW);
          } else {
            const lines = srcReadme.split('\n');
            let lastRow = -1;
            for (let i = 0; i < lines.length; i += 1) if (lines[i].startsWith('|')) lastRow = i;
            if (lastRow >= 0) {
              lines.splice(lastRow + 1, 0, SRC_README_ROW.trimEnd());
              nextSrc = lines.join('\n');
            } else {
              nextSrc = srcReadme.replace(/\s*$/, '\n\n') + SRC_README_ROW;
            }
          }
          fs.writeFileSync(srcReadmePath, nextSrc);
          notes.push('src/README.md agent.js row');
        }
        const security = readLf(securityPath);
        if (!security.includes('nw.agent') || !security.includes('tools/agent-cli.mjs')) {
          fs.writeFileSync(securityPath, security.replace(/\s*$/, '\n\n') + SECURITY_AGENT_LINE);
          notes.push('SECURITY agent note');
        }
        if (!notes.length) return { ok: true, changed: false, detail: 'agent docs are already present' };
        return { ok: true, changed: true, detail: 'agent docs updated: ' + notes.join(', ') };
      },
      add_test_files: () => {
        const pkgPath = path.join(root, 'package.json');
        const raw = readLf(pkgPath);
        if (!raw) return { ok: false, changed: false, detail: 'package.json is missing' };
        let pkg;
        try { pkg = JSON.parse(raw); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        if (!pkg || typeof pkg !== 'object' || !pkg.scripts || typeof pkg.scripts !== 'object') {
          return { ok: false, changed: false, detail: 'package.json has no scripts' };
        }
        const files = listUnitTests(root);
        if (!files.length) return { ok: false, changed: false, detail: 'tests/unit has no test files' };
        const notes = [];
        for (const name of ['test', 'test:unit']) {
          const current = String(pkg.scripts[name] || '');
          const listed = listedNodePaths(current);
          const missing = files.filter((file) => !listed.has('tests/unit/' + file));
          if (!missing.length) continue;
          const extra = missing.map((file) => 'node tests/unit/' + file).join(' && ');
          pkg.scripts[name] = current ? current + ' && ' + extra : extra;
          notes.push(missing.length + ' to ' + name);
        }
        if (!notes.length) return { ok: true, changed: false, detail: 'unit test files are already in the test scripts' };
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
        return { ok: true, changed: true, detail: 'added unit test files: ' + notes.join(', ') };
      },
      add_tool_checks: () => {
        const pkgPath = path.join(root, 'package.json');
        const raw = readLf(pkgPath);
        if (!raw) return { ok: false, changed: false, detail: 'package.json is missing' };
        let pkg;
        try { pkg = JSON.parse(raw); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        if (!pkg || typeof pkg !== 'object' || !pkg.scripts || typeof pkg.scripts !== 'object') {
          return { ok: false, changed: false, detail: 'package.json has no scripts' };
        }
        const current = String(pkg.scripts.check || '');
        if (!current) return { ok: false, changed: false, detail: 'package.json has no check script' };
        const problems = toolCheckProblems(root, pkg);
        if (!problems.missing.length) return { ok: true, changed: false, detail: 'every tool file is syntax-checked by the check script' };
        const extra = problems.missing.map((rel) => 'node --check ' + rel).join(' && ');
        pkg.scripts.check = current + ' && ' + extra;
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
        return { ok: true, changed: true, detail: 'added tool syntax checks: ' + problems.missing.join(', ') };
      },
      add_test_checks: () => {
        const pkgPath = path.join(root, 'package.json');
        const raw = readLf(pkgPath);
        if (!raw) return { ok: false, changed: false, detail: 'package.json is missing' };
        let pkg;
        try { pkg = JSON.parse(raw); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        if (!pkg || typeof pkg !== 'object' || !pkg.scripts || typeof pkg.scripts !== 'object') {
          return { ok: false, changed: false, detail: 'package.json has no scripts' };
        }
        const current = String(pkg.scripts.check || '');
        if (!current) return { ok: false, changed: false, detail: 'package.json has no check script' };
        const problems = testCheckProblems(root, pkg);
        if (!problems.missing.length) return { ok: true, changed: false, detail: 'every test file is syntax-checked by the check script' };
        const extra = problems.missing.map((rel) => 'node --check ' + rel).join(' && ');
        pkg.scripts.check = current + ' && ' + extra;
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
        return { ok: true, changed: true, detail: 'added test syntax checks: ' + problems.missing.length + ' file' + (problems.missing.length === 1 ? '' : 's') };
      },
      dedupe_scripts: () => {
        const pkgPath = path.join(root, 'package.json');
        const raw = readLf(pkgPath);
        if (!raw) return { ok: false, changed: false, detail: 'package.json is missing' };
        let pkg;
        try { pkg = JSON.parse(raw); } catch (_) { return { ok: false, changed: false, detail: 'package.json is not valid JSON' }; }
        if (!pkg || typeof pkg !== 'object' || !pkg.scripts || typeof pkg.scripts !== 'object') {
          return { ok: false, changed: false, detail: 'package.json has no scripts' };
        }
        const before = scriptPathProblems(root, pkg);
        let removed = 0;
        const nextScripts = {};
        for (const name of Object.keys(pkg.scripts)) {
          const parts = String(pkg.scripts[name] || '').split(' && ');
          const seen = new Set();
          const kept = [];
          for (const part of parts) {
            const key = part.trim();
            if (seen.has(key)) { removed += 1; continue; }
            seen.add(key);
            kept.push(part);
          }
          nextScripts[name] = kept.join(' && ');
        }
        if (!removed) {
          if (before.missing.length) return { ok: false, changed: false, detail: 'no duplicate script steps; missing files: ' + before.missing.slice(0, 3).map((item) => item.path).join(', ') };
          return { ok: true, changed: false, detail: 'package scripts have no duplicate steps' };
        }
        pkg.scripts = nextScripts;
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
        const after = scriptPathProblems(root, pkg);
        if (after.missing.length) {
          return { ok: false, changed: true, detail: 'removed ' + removed + ' duplicate script step' + (removed === 1 ? '' : 's') + '; missing files remain: ' + after.missing.slice(0, 3).map((item) => item.path).join(', ') };
        }
        return { ok: true, changed: true, detail: 'removed ' + removed + ' duplicate script step' + (removed === 1 ? '' : 's') };
      },
      repair_memory: () => {
        const dir = path.dirname(memoryPath);
        fs.mkdirSync(dir, { recursive: true });
        let archived = '';
        if (exists(memoryPath)) {
          let parsed = null;
          let valid = false;
          try {
            parsed = JSON.parse(readLf(memoryPath));
            valid = core.validateMemory(parsed).ok;
          } catch (_) {
            valid = false;
          }
          if (valid) return { ok: true, changed: false, detail: 'memory is already valid' };
          archived = uniqueArchivePath(dir, archiveStamp(), 'memory.archive-');
          fs.copyFileSync(memoryPath, archived);
        }
        fs.writeFileSync(memoryPath, JSON.stringify(core.emptyMemory(), null, 2) + '\n');
        return { ok: true, changed: true, detail: archived ? 'memory archived to ' + path.basename(archived) + ' and reset' : 'memory started' };
      },
      compact_memory: () => {
        const raw = readMemory();
        const valid = core.validateMemory(raw);
        if (!valid.ok) return { ok: false, changed: false, detail: 'memory is not valid; repair_memory handles it' };
        const clean = core.sanitizeMemory(raw);
        const notes = [];
        for (const kind of Object.keys(clean.stats)) {
          const stat = clean.stats[kind];
          const tries = stat.wins + stat.losses;
          if (!tries) {
            delete clean.stats[kind];
            notes.push('dropped empty ' + kind);
            continue;
          }
          if (stat.tries !== tries) {
            stat.tries = tries;
            notes.push('fixed tries for ' + kind);
          }
        }
        if ((raw.history || []).length > clean.history.length) notes.push('trimmed history to ' + clean.history.length);
        if ((raw.blocked || []).length > clean.blocked.length) notes.push('removed duplicate blocked entries');
        if (JSON.stringify(clean) === JSON.stringify(raw)) return { ok: true, changed: false, detail: 'memory is already compact' };
        writeMemory(clean);
        return { ok: true, changed: true, detail: notes.length ? 'memory compacted: ' + notes.join(', ') : 'memory compacted' };
      },
      refresh_research_index: () => {
        const rows = listResearchNotes(root);
        const expected = researchIndexText(rows);
        const indexPath = path.join(root, RESEARCH_INDEX);
        const current = readLf(indexPath);
        if (current === expected) return { ok: true, changed: false, detail: 'research index is already current' };
        fs.mkdirSync(path.dirname(indexPath), { recursive: true });
        fs.writeFileSync(indexPath, expected);
        return { ok: true, changed: true, detail: 'research index refreshed with ' + rows.length + ' round note' + (rows.length === 1 ? '' : 's') };
      },
      create_research_note: () => {
        const version = readVersionMarkers(root).headerVersion;
        if (!version) return { ok: false, changed: false, detail: 'src/00-header.js has no @version' };
        const notePath = path.join(root, 'docs', 'research', 'round-' + version + '.md');
        const current = readLf(notePath);
        if (current) {
          if (current.includes(version)) return { ok: true, changed: false, detail: 'research note already names ' + version };
          return { ok: false, changed: false, detail: 'research note exists but does not name ' + version };
        }
        let entry;
        try {
          entry = readmeTool.latestEntry(readLf(path.join(root, 'CHANGELOG.md')));
        } catch (err) {
          return { ok: false, changed: false, detail: err && err.message ? err.message : String(err) };
        }
        if (entry.version !== version) {
          return { ok: false, changed: false, detail: 'CHANGELOG.md is at ' + entry.version + ', userscript is ' + version };
        }
        const bullets = entry.bullets.map((line) => line.replace(/\r\n/g, '\n'));
        const lines = [
          '# Round ' + version + ' - repo agent notes',
          '',
          '## Sources checked (' + entry.date + ')',
          '',
          '- CHANGELOG.md entry for ' + version + ', `src/agent.js`, `tools/agent-cli.mjs` and `.agent/check-report.md`.',
          '',
          '## What changed',
          '',
          ...bullets,
          '',
          '## Verification',
          '',
          '- `node tools/agent-cli.mjs run --offline` observes the repo checks and writes `.agent/check-report.md`.',
          '',
        ];
        fs.mkdirSync(path.dirname(notePath), { recursive: true });
        fs.writeFileSync(notePath, lines.join('\n'));
        return { ok: true, changed: true, detail: 'research note written for ' + version };
      },
      fix_changelog_heading: () => {
        const changelogPath = path.join(root, 'CHANGELOG.md');
        const old = readLf(changelogPath);
        if (!old) return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
        let fixed = 0;
        const next = old.replace(/^## (\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})\s*$/gm, (match, version, date) => {
          fixed += 1;
          return '## ' + version + ' — ' + date;
        });
        if (!fixed) return { ok: false, changed: false, detail: 'no simple changelog heading to fix' };
        if (next === old) return { ok: true, changed: false, detail: 'changelog headings are already fixed' };
        fs.writeFileSync(changelogPath, next);
        return { ok: true, changed: true, detail: 'fixed ' + fixed + ' changelog heading' + (fixed === 1 ? '' : 's') };
      },
      sort_changelog: () => {
        const changelogPath = path.join(root, 'CHANGELOG.md');
        const old = readLf(changelogPath);
        if (!old) return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
        const version = readVersionMarkers(root).headerVersion;
        const res = sortChangelogEntries(old, version);
        if (!res.ok) return { ok: false, changed: false, detail: res.detail };
        if (res.text === old) return { ok: true, changed: false, detail: 'changelog order is already newest first' };
        fs.writeFileSync(changelogPath, res.text);
        return { ok: true, changed: true, detail: 'sorted the changelog entries newest first' };
      },
      write_check_report: (candidate, actionOptions) => {
        const obs = actionOptions && actionOptions.observation;
        if (!obs) return { ok: false, changed: false, detail: 'no observation' };
        const content = checkReportText(obs);
        const current = readLf(reportPath);
        if (current === content) return { ok: true, changed: false, detail: 'check report is already current' };
        fs.mkdirSync(path.dirname(reportPath), { recursive: true });
        fs.writeFileSync(reportPath, content);
        const failing = (Array.isArray(obs.checks) ? obs.checks : []).filter((item) => item && item.name !== 'check_report' && !item.ok).length;
        return { ok: true, changed: true, detail: failing ? 'check report written for ' + failing + ' failing check' + (failing === 1 ? '' : 's') : 'check report refreshed' };
      },
    };
  }

  const agent = core.createAgent({
    now: () => new Date().toISOString(),
    readMemory,
    writeMemory,
    observe,
    rules: ruleList(),
    actions: actionList(),
  });

  return Object.assign({ agent, root, memoryPath }, agent);
}

function archiveMemory(root) {
  const dir = path.join(root, '.agent');
  const memoryPath = path.join(dir, 'memory.json');
  fs.mkdirSync(dir, { recursive: true });
  let archived = '';
  if (exists(memoryPath)) {
    archived = uniqueArchivePath(dir, archiveStamp(), 'memory.archive-');
    fs.copyFileSync(memoryPath, archived);
  }
  fs.writeFileSync(memoryPath, JSON.stringify(core.emptyMemory(), null, 2) + '\n');
  return { archived: archived ? path.relative(root, archived).split(path.sep).join('/') : '', memory: core.emptyMemory() };
}

function pct(value) {
  return Math.round((Number(value) || 0) * 100);
}

function printStatus(summary) {
  console.log('agent: hit rate ' + pct(summary.hit_rate) + '% (' + summary.wins + '/' + summary.tries + ') \u00b7 ' + summary.blocked.length + ' blocked');
  console.log('cooldown: ' + Math.round((Number(summary.cooldown_ms) || 0) / 3600000) + 'h before a blocked action is tried again');
  const kinds = Object.keys(summary.per_kind || {});
  if (!kinds.length) console.log('kinds: none yet');
  else {
    console.log('kinds:');
    for (const kind of kinds) {
      const stat = summary.per_kind[kind];
      const streak = stat.streak ? ', streak ' + stat.streak : '';
      const wins = stat.win_streak ? ', win streak ' + stat.win_streak : '';
      console.log('  ' + kind + ': ' + stat.wins + '/' + stat.tries + ' wins, rate ' + pct(stat.rate) + '%, recent ' + pct(stat.recent_rate) + '%, trend ' + stat.trend + ', learned ' + pct(stat.learned_rate) + '%, confidence ' + pct(stat.confidence) + '% (' + stat.confidence_label + ')' + streak + wins);
      const contexts = Object.keys(stat.contexts || {});
      for (const scope of contexts) {
        const row = stat.contexts[scope];
        const blocked = row.blocked ? ' \u00b7 ' + (row.cooling ? 'cooling until ' + row.retry_at : 'ready to retry') : '';
        console.log('    ' + scope + ': ' + row.wins + '/' + row.tries + ' wins, rate ' + pct(row.rate) + '%, confidence ' + pct(row.confidence) + '% (' + row.confidence_label + ')' + blocked);
      }
    }
  }
  if (summary.last) {
    const row = summary.last;
    console.log('last: ' + row.ts + ' ' + row.kind + ' (' + row.context + ') ' + (row.ok ? 'ok' : 'failed') + ' \u00b7 ' + row.detail);
  } else {
    console.log('last: none yet');
  }
  if (summary.blocked && summary.blocked.length) {
    console.log('blocked:');
    for (const item of summary.blocked) {
      const hours = Math.round((Number(item.cooldown_ms) || 0) / 3600000);
      const state = item.cooling ? ' \u00b7 cooling until ' + item.retry_at : ' \u00b7 ready to retry';
      console.log('  ' + item.kind + ' (' + item.context + ') failed ' + item.failures + ' times since ' + item.since + ' \u00b7 cooldown ' + hours + 'h' + state);
    }
  }
}

function usage() {
  return [
    'usage: node tools/agent-cli.mjs <command> [options]',
    '',
    'commands:',
    '  run [--dry-run] [--json]   one cycle: observe, decide, act, learn',
    '  status [--json]            memory summary: hit rate, per-kind stats, blocked, last result',
    '  reset-memory [--json]      archive memory and start fresh',
    '',
    'options:',
    '  --root <dir>               run against another checkout (tests)',
    '  --no-tests                 skip the unit test run in observe',
    '  --full-tests               run every unit test file in observe',
    '  --offline                  skip the gh CI lookup',
  ].join('\n');
}

function main() {
  const argv = process.argv.slice(2);
  const args = [];
  let rootArg = '';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      rootArg = argv[i + 1] || '';
      i += 1;
    } else if (arg.startsWith('--root=')) {
      rootArg = arg.slice('--root='.length);
    } else {
      args.push(arg);
    }
  }
  const command = args[0] || 'help';
  const json = args.includes('--json');
  const dryRun = args.includes('--dry-run');
  const skipTests = args.includes('--no-tests');
  const fullTests = args.includes('--full-tests');
  const offline = args.includes('--offline');
  const root = rootArg ? path.resolve(process.cwd(), rootArg) : REPO_ROOT;
  if (!exists(root)) {
    console.error('agent: root not found: ' + root);
    process.exit(1);
  }

  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(usage());
    return;
  }
  if (command === 'reset-memory') {
    const res = archiveMemory(root);
    if (json) console.log(JSON.stringify(res, null, 2));
    else console.log(res.archived ? 'agent: memory archived to ' + res.archived + ' and reset' : 'agent: memory reset');
    return;
  }
  if (command === 'status') {
    const node = createNodeAgent(root, { skipTests: true, offline });
    const summary = node.status();
    if (json) console.log(JSON.stringify(summary, null, 2));
    else printStatus(summary);
    return;
  }
  if (command === 'run') {
    const node = createNodeAgent(root, { skipTests, fullTests, offline });
    const report = node.run_cycle({ dryRun, skipTests, fullTests, offline });
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(report.report_line);
      if (report.dry_run) {
        console.log('dry run: no files changed' + (report.chosen ? ' \u00b7 would run ' + report.chosen.kind + ' (' + report.chosen.context + ')' : ' \u00b7 nothing to do'));
      } else if (report.result) {
        console.log('result: ' + (report.result.ok ? 'ok' : 'failed') + ' \u00b7 ' + (report.result.changed ? 'changed' : 'no change') + ' \u00b7 ' + report.result.detail);
      } else {
        console.log('result: nothing to do');
      }
    }
    return;
  }
  console.error('agent: unknown command ' + command);
  console.error(usage());
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === CLI_PATH) {
  main();
}

export { createNodeAgent, core };
