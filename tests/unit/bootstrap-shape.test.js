'use strict';

// The live page bootstrap: `NTBOOTSTRAP()` returns a list of [key, value]
// pairs and the inline script folds that list into `NTGLOBALS`. The season
// reader and the league tier list used to read the pair list as an object, so
// both always fell back to the built-in defaults. These checks use the live
// shape and the folded shape.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const { bootstrapObject, bootstrapValue } = loadFragment('20-utils.js', ['bootstrapObject', 'bootstrapValue']);

const LEVELS = {
  startingLevels: 3,
  experiencePerStartingLevel: 10000,
  experiencePerAchievementLevel: 20000,
  experiencePerExtraLevels: 40000,
  extraLevelReward: 123456,
};

// Values built inside the vm context have their own prototypes, so the
// comparisons go through JSON like the other unit tests do.
const plain = (value) => JSON.parse(JSON.stringify(value));

function seasonBootWith(win) {
  const bootstrap = (key, scope) => bootstrapValue(key, scope || win);
  return loadFragment('80b1-panel-season.js', ['seasonBoot'], { window: win, bootstrapValue: bootstrap }).seasonBoot();
}

function leagueApiWith(win) {
  const bootstrap = (key, scope) => bootstrapValue(key, scope || win);
  return loadFragment('80b3-panel-league.js', ['leagueTierList', 'leagueRules'], { window: win, bootstrapValue: bootstrap });
}

test('bootstrapObject folds the live pair list and accepts a plain object', () => {
  const pairs = [['ACTIVE_SEASONS', [{ seasonID: 75 }]], ['LEAGUES', [{ tier: 1 }]]];
  assert.deepEqual(plain(bootstrapObject(pairs)), {
    ACTIVE_SEASONS: [{ seasonID: 75 }],
    LEAGUES: [{ tier: 1 }],
  });
  assert.deepEqual(plain(bootstrapObject({ LEAGUES: [] })), { LEAGUES: [] });
  assert.equal(bootstrapObject(null), null);
  assert.equal(bootstrapObject('junk'), null);
  assert.equal(bootstrapObject(42), null);
  assert.deepEqual(plain(bootstrapObject([['', 1], ['ONLY_KEY'], null, ['OK', 2]])), { OK: 2 });
});

test('bootstrapValue reads folded NTGLOBALS first and the pair list as fallback', () => {
  const pairs = [['LEAGUES', [{ tier: 1, name: 'Live' }]]];
  const folded = { NTGLOBALS: { LEAGUES: ['folded'] }, NTBOOTSTRAP: () => pairs };
  assert.equal(bootstrapValue('LEAGUES', folded)[0], 'folded');
  const listOnly = { NTBOOTSTRAP: () => pairs };
  assert.equal(bootstrapValue('LEAGUES', listOnly)[0].name, 'Live');
  assert.equal(bootstrapValue('MISSING', { NTGLOBALS: {}, NTBOOTSTRAP: () => pairs }), undefined);
  assert.equal(bootstrapValue('LEAGUES', {}), undefined);
  assert.equal(bootstrapValue('', { NTGLOBALS: { LEAGUES: [] } }), undefined);
  assert.equal(bootstrapValue('LEAGUES', { NTGLOBALS: { LEAGUES: null } }), undefined);
  assert.equal(bootstrapValue('LEAGUES', { NTBOOTSTRAP: () => { throw new Error('boom'); } }), undefined);
});

test('seasonBoot reads the active season and levels from the live pair list', () => {
  const now = Math.floor(Date.now() / 1000);
  const pairs = [
    ['ACTIVE_SEASONS', [
      { seasonID: 74, name: 'Old Season', startStamp: now - 90 * 86400, endStamp: now - 30 * 86400, totalRewards: 35 },
      { seasonID: 75, name: 'Xmaxx 2026', startStamp: now - 20 * 86400, endStamp: now + 12 * 86400, totalRewards: 40 },
    ]],
    ['SEASON_LEVELS', LEVELS],
  ];
  const boot = seasonBootWith({ NTBOOTSTRAP: () => pairs });
  assert.equal(boot.active.seasonID, 75);
  assert.equal(boot.active.name, 'Xmaxx 2026');
  assert.equal(boot.active.totalRewards, 40);
  assert.deepEqual(plain(boot.levels), LEVELS);
});

test('seasonBoot reads the folded NTGLOBALS object and keeps the old object shape', () => {
  const now = Math.floor(Date.now() / 1000);
  const active = { seasonID: 75, name: 'Xmaxx 2026', startStamp: now - 100, endStamp: now + 100, totalRewards: 35 };
  const folded = seasonBootWith({ NTGLOBALS: { ACTIVE_SEASONS: [active], SEASON_LEVELS: LEVELS } });
  assert.equal(folded.active.seasonID, 75);
  assert.equal(folded.active.name, 'Xmaxx 2026');
  assert.deepEqual(plain(folded.levels), LEVELS);
  const objectBoot = seasonBootWith({ NTBOOTSTRAP: () => ({ ACTIVE_SEASONS: [active], SEASON_LEVELS: LEVELS }) });
  assert.equal(objectBoot.active.name, 'Xmaxx 2026');
  assert.deepEqual(plain(objectBoot.levels), LEVELS);
  assert.deepEqual(plain(seasonBootWith({})), { active: null, levels: null });
  assert.deepEqual(plain(seasonBootWith({ NTBOOTSTRAP: () => { throw new Error('boom'); } })), { active: null, levels: null });
});

test('leagueTierList reads the live LEAGUES pair list and leagueRules follows it', () => {
  const live = [
    { tier: 1, name: 'Learner', promotionPlace: 20, demotionPlace: 31 },
    { tier: 3, name: 'Rookie', promotionPlace: 9, demotionPlace: 25 },
    { tier: 13, name: 'Legend', tournamentName: 'Finals', promotionPlace: 14, demotionPlace: 17, final: true },
  ];
  const api = leagueApiWith({ NTBOOTSTRAP: () => [['LEAGUES', live]] });
  assert.deepEqual(plain(api.leagueTierList()), live);
  assert.equal(api.leagueRules(3).promotionPlace, 9);
  assert.equal(api.leagueRules(3).demotionPlace, 25);
  assert.equal(api.leagueRules(13).leagueName, 'Legend League · Finals');
  assert.equal(api.leagueRules(13).final, true);
});

test('leagueTierList reads folded NTGLOBALS and keeps the fallback on empty pages', () => {
  const live = [{ tier: 1, name: 'Learner', promotionPlace: 20, demotionPlace: 31 }];
  const folded = leagueApiWith({ NTGLOBALS: { LEAGUES: live } });
  assert.deepEqual(plain(folded.leagueTierList()), live);
  const empty = leagueApiWith({});
  assert.equal(empty.leagueTierList().length, 13);
  assert.equal(empty.leagueRules(3).promotionPlace, 10);
  const junk = leagueApiWith({ NTGLOBALS: { LEAGUES: 'junk' } });
  assert.equal(junk.leagueTierList().length, 13);
});

test('the shipped readers use the shared bootstrap helpers', () => {
  const utils = source('src/20-utils.js');
  const season = source('src/80b1-panel-season.js');
  const league = source('src/80b3-panel-league.js');
  const queue = source('src/90-queue.js');
  const built = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  assert.match(utils, /function bootstrapObject\(data\)/);
  assert.match(utils, /function bootstrapValue\(key, win\)/);
  assert.match(season, /bootstrapValue\('ACTIVE_SEASONS'\)/);
  assert.match(season, /bootstrapValue\('SEASON_LEVELS'\)/);
  assert.match(season, /function seasonLiveName\(/);
  assert.ok(!season.includes('data.ACTIVE_SEASONS'));
  assert.match(league, /bootstrapValue\('LEAGUES'\)/);
  assert.ok(!league.includes('data.LEAGUES'));
  assert.match(league, /function leagueRules\(tier, tiers = leagueTierList\(\)\)/);
  assert.match(queue, /bootstrapValue\('CARS'\)/);
  assert.ok(!queue.includes('window.NTGLOBALS && window.NTGLOBALS.CARS'));
  assert.match(built, /function bootstrapObject\(data\)/);
  assert.match(built, /function bootstrapValue\(key, win\)/);
  assert.match(built, /bootstrapValue\('ACTIVE_SEASONS'\)/);
  assert.match(built, /bootstrapValue\('LEAGUES'\)/);
  assert.match(built, /bootstrapValue\('CARS'\)/);
  for (const key of ['test', 'test:unit', 'check']) {
    assert.ok(String(pkg.scripts[key]).includes('tests/unit/bootstrap-shape.test.js'), key);
  }
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.match(built, new RegExp("const VERSION = '" + version + "';"));
});

summary('bootstrap shape');
