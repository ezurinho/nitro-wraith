'use strict';

/*
 * Unit test bench for the userscript, with no browser.
 *
 * The fragments in `src/` are not modules: they are pieces of one IIFE that the
 * build concatenates. Loading them in Node with `require` does not work, so each
 * test runs the real text of the fragment inside a `vm` context with
 * the globals that fragment uses (CONFIG, clamp...) and gets back the
 * requested names. What is tested is the code that ships, not a copy.
 *
 * Rule: only fragments with no DOM state at top-level evaluation
 * enter here. If a fragment touches `document` when loaded, it is not a candidate.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', '..', 'src');

function read(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8').replace(/\r\n?/g, '\n');
}

// Runs the fragment and returns `{ name: value }` for the requested
// functions. `sandbox` is shared with the context as is: what the fragment
// declares at top level does not leak out.
function loadFragment(name, names, sandbox = {}) {
  const source = read(name);
  const epilogue = `\n;({${names.join(', ')}});`;
  return vm.runInNewContext(source + epilogue, { ...sandbox }, { filename: name });
}

let total = 0;
const failures = [];

function test(name, fn) {
  total += 1;
  try {
    fn();
  } catch (error) {
    failures.push({ name, error });
    const detail = String((error && error.message) || error).split('\n').slice(0, 6).join('\n     ');
    console.error(`FAIL ${name}`);
    console.error(`     ${detail}`);
  }
}

function summary(label = 'unit') {
  if (failures.length) {
    console.error(`${label}: ${total - failures.length}/${total} checks passed`);
    process.exitCode = 1;
    return false;
  }
  console.log(`${label}: ${total}/${total} checks passed`);
  return true;
}

module.exports = { loadFragment, test, summary };
