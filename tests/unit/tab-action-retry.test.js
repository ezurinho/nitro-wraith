'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const guard = fs.readFileSync(path.join(ROOT, 'src', '96-guard.js'), 'utf8');

// `runTabAction` vive dentro del IIFE concatenado, asi que se extrae la funcion
// real y se ejecuta con los globals que usa. La prueba ejercita la espera del
// lock de accion, no una copia de la logica.
function extractFunction(source, name) {
  const start = source.indexOf(`async function ${name}`);
  if (start < 0) throw new Error(`function not found: ${name}`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    else if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`unclosed function: ${name}`);
}

function loadRunTabAction(overrides = {}) {
  const sandbox = {
    TAB_ACTION_LOCK: 'nta:tab-action',
    TAB_ACTION_LOCK_WAIT_MS: 60,
    TAB_ACTION_LOCK_RETRY_MS: 20,
    TAB_ACTION_LOCK_PASSES: 3,
    typingLocksAvailable: () => true,
    claimTabLeaseAtomic: async () => true,
    sleep: async () => {},
    ...overrides,
  };
  const source = `${extractFunction(guard, 'runTabAction')}\n;runTabAction;`;
  return vm.runInNewContext(source, sandbox, { filename: '96-guard.js' });
}

let total = 0;
let failed = 0;
async function check(name, fn) {
  total += 1;
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    process.exitCode = 1;
    console.error(`FAIL  ${name}`);
    console.error(`      ${String((error && error.message) || error).split('\n')[0]}`);
  }
}

(async () => {
  await check('a briefly held action lock is retried instead of dropping the action', async () => {
    let attempts = 0;
    let acted = 0;
    const run = loadRunTabAction({
      navigator: {
        locks: {
          request: async (name, options, callback) => {
            attempts += 1;
            assert.equal(name, 'nta:tab-action');
            assert.equal(options.ifAvailable, true);
            return callback(attempts < 3 ? null : { name });
          },
        },
      },
    });
    const result = await run('queue action', () => { acted += 1; return true; });
    assert.equal(result, true);
    assert.equal(acted, 1);
    assert.equal(attempts, 3);
  });

  await check('a held action that never frees gives up after the bounded wait', async () => {
    let attempts = 0;
    let slept = 0;
    const run = loadRunTabAction({
      navigator: {
        locks: {
          request: async (name, options, callback) => {
            attempts += 1;
            return callback(null);
          },
        },
      },
      sleep: async () => { slept += 1; },
    });
    const result = await run('queue action', () => { throw new Error('must not run'); });
    assert.equal(result, false);
    assert.equal(attempts, 3);
    assert.equal(slept, 2);
  });

  await check('a lease that stays busy drops the action without running it', async () => {
    let acted = 0;
    let claims = 0;
    const run = loadRunTabAction({
      navigator: {
        locks: {
          request: async (name, options, callback) => callback({ name }),
        },
      },
      claimTabLeaseAtomic: async () => { claims += 1; return false; },
    });
    const result = await run('queue action', () => { acted += 1; return true; });
    assert.equal(result, false);
    assert.equal(acted, 0);
    assert.equal(claims, 3);
  });

  await check('an action that throws returns false after the lock is acquired', async () => {
    const run = loadRunTabAction({
      navigator: {
        locks: {
          request: async (name, options, callback) => callback({ name }),
        },
      },
    });
    const result = await run('queue action', () => { throw new Error('boom'); });
    assert.equal(result, false);
  });

  console.log(`tab action retry: ${total - failed}/${total} checks passed`);
})().catch((error) => {
  process.exitCode = 1;
  console.error(error);
});
