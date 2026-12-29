'use strict';

// League page fallback: the live /leagues page renders two tables with the
// same row markup. The player table has racer and speed cells; the team table
// has team and members cells. The reader keeps watching while the page is
// open, routes team rows to the team key, hides a snapshot from an old team
// tag and reads the tier from the page header when it is there.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const parser = loadFragment('80b3-panel-league.js', [
  'leagueParsePage', 'leagueTierFromLabel', 'leagueTierFromPage',
  'leagueSnapshotFromActivity', 'leagueTeamMatches', 'leagueApplyPageActivity',
]);

function cell(text) {
  return { textContent: text };
}

function row(cells, self = false) {
  return {
    classList: { contains: (name) => name === 'is-self' && self === true },
    querySelector(selector) {
      const key = String(selector).replace('.leagues--standings--', '');
      return Object.prototype.hasOwnProperty.call(cells, key) ? cell(cells[key]) : null;
    },
  };
}

function teamRow(tag, name, members, played, xp, self = false) {
  return row({
    team: `[${tag}]${name}`,
    members: String(members),
    played: String(played),
    experience: Number(xp).toLocaleString('en-US'),
  }, self);
}

function playerRow(xp, played, speed, self = false) {
  return row({
    experience: Number(xp).toLocaleString('en-US'),
    played: String(played),
    speed: String(speed),
  }, self);
}

function table(rows) {
  return { querySelectorAll: () => rows };
}

test('the /leagues team table parser rebuilds team standings from the page rows', () => {
  const rows = [
    teamRow('AAA', 'Alpha', 12, 40, 90000),
    teamRow('WRTH', 'Wraith', 12, 40, 58000, true),
    teamRow('BBB', 'Beta', 9, 31, 40000),
    { classList: { contains: () => false }, querySelector: (selector) => (selector === '.leagues--standings--team' ? cell('[JUNK]Junk') : null) },
  ];
  const activity = parser.leagueParsePage(table(rows), 1);
  assert.equal(activity.team, true);
  assert.equal(activity.tier, 1);
  assert.equal(activity.endStamp, 0);
  assert.equal(activity.standings.length, 3);
  assert.equal(activity.standings[1].tag, 'WRTH');
  assert.equal(activity.standings[1].name, 'Wraith');
  assert.equal(activity.standings[1].members, 12);
  assert.equal(activity.standings[1].played, 40);
  assert.equal(activity.standings[1].experience, 58000);
  assert.equal(activity.standings[1].self, true);
  const snap = parser.leagueSnapshotFromActivity(activity, {
    at: 1700000000000, team: true, selfTag: 'wrth',
  });
  assert.equal(snap.team, true);
  assert.equal(snap.joined, true);
  assert.equal(snap.tag, 'WRTH');
  assert.equal(snap.teamName, 'Wraith');
  assert.equal(snap.members, 12);
  assert.equal(snap.place, 2);
  assert.equal(snap.total, 3);
  assert.equal(snap.leagueName, 'Learner League');
  assert.equal(snap.zone, 'promote');
  assert.equal(snap.xp, 58000);
  assert.equal(snap.played, 40);
  assert.equal(snap.xpPerRace, 1450);
});

test('the team cell reads the tag and name with or without whitespace', () => {
  const spaced = row({
    team: ' [TAG] Team Name ',
    members: '1,234',
    played: '2,000',
    experience: '12,345',
  }, true);
  const bare = row({
    team: 'No Tag Team',
    members: '5',
    played: '7',
    experience: '100',
  });
  const activity = parser.leagueParsePage(table([spaced, bare]), 3);
  assert.equal(activity.team, true);
  assert.equal(activity.standings[0].tag, 'TAG');
  assert.equal(activity.standings[0].name, 'Team Name');
  assert.equal(activity.standings[0].members, 1234);
  assert.equal(activity.standings[0].played, 2000);
  assert.equal(activity.standings[0].experience, 12345);
  assert.equal(activity.standings[0].self, true);
  assert.equal(activity.standings[1].tag, '');
  assert.equal(activity.standings[1].name, 'No Tag Team');
});

test('the player table still parses when no team cell is on the rows', () => {
  const activity = parser.leagueParsePage(table([
    playerRow(15000, 20, 105),
    playerRow(12340, 34, 110, true),
  ]), 9);
  assert.equal(activity.team, undefined);
  assert.equal(activity.tier, 9);
  assert.equal(activity.standings.length, 2);
  assert.equal(activity.standings[1].experience, 12340);
  assert.equal(activity.standings[1].played, 34);
  assert.equal(activity.standings[1].speed, 110);
  assert.equal(activity.standings[1].self, true);

  const mixed = parser.leagueParsePage(table([
    playerRow(100, 1, 90),
    teamRow('T1', 'One', 1, 1, 200),
  ]), 3);
  assert.equal(mixed.team, true);
  assert.equal(mixed.standings.length, 1);
  assert.equal(mixed.standings[0].tag, 'T1');
  assert.equal(parser.leagueParsePage(null, 9), null);
  assert.equal(parser.leagueParsePage(table([]), 9), null);
});

test('the page header names the league tier of the visible table', () => {
  const root = (name, round, rows) => ({
    querySelectorAll: () => rows,
    querySelector(selector) {
      if (selector === '.leagues--overview--name') return name == null ? null : cell(name);
      if (selector === '.leagues--overview--round-name') return round == null ? null : cell(round);
      return null;
    },
  });
  const rookie = parser.leagueParsePage(root('Rookie League', null, [teamRow('T1', 'One', 3, 4, 5000)]), 1);
  assert.equal(rookie.tier, 3);
  const finals = parser.leagueParsePage(root('Legend League', 'Finals', [teamRow('T1', 'One', 3, 4, 5000)]), 1);
  assert.equal(finals.tier, 13);
  const tournament = parser.leagueParsePage(root('Legend League', 'Tournament', [teamRow('T1', 'One', 3, 4, 5000)]), 1);
  assert.equal(tournament.tier, 11);
  const plainLegend = parser.leagueParsePage(root('Legend League', null, [teamRow('T1', 'One', 3, 4, 5000)]), 1);
  assert.equal(plainLegend.tier, 10);
  const unknown = parser.leagueParsePage(root('Mystery League', null, [teamRow('T1', 'One', 3, 4, 5000)]), 4);
  assert.equal(unknown.tier, 4);
  const tournamentRoot = {
    querySelectorAll: () => [teamRow('T1', 'One', 3, 4, 5000)],
    querySelector(selector) {
      if (selector === '.leagues--tournament--details h2') return cell('Legend League');
      if (selector === '.leagues--tournament--details h1') return cell('Semifinals');
      return null;
    },
  };
  assert.equal(parser.leagueParsePage(tournamentRoot, 1).tier, 12);
  assert.equal(parser.leagueTierFromLabel('Rookie League'), 3);
  assert.equal(parser.leagueTierFromLabel('', ''), 0);
  assert.equal(parser.leagueTierFromLabel('Rookie League', '', []), 3);
  assert.equal(parser.leagueTierFromPage(null, 5), 5);
});

test('leagueTeamMatches checks the saved tag against the current tag', () => {
  assert.equal(parser.leagueTeamMatches({ tag: 'WRTH' }, 'wrth'), true);
  assert.equal(parser.leagueTeamMatches({ tag: 'wrth' }, 'WRTH'), true);
  assert.equal(parser.leagueTeamMatches({ tag: ' WRTH ' }, 'wrth'), true);
  assert.equal(parser.leagueTeamMatches({ tag: 'WRTH' }, 'OTHER'), false);
  assert.equal(parser.leagueTeamMatches({ tag: '' }, 'WRTH'), false);
  assert.equal(parser.leagueTeamMatches({}, 'WRTH'), false);
  assert.equal(parser.leagueTeamMatches(null, 'WRTH'), false);
  assert.equal(parser.leagueTeamMatches('junk', 'WRTH'), false);
  assert.equal(parser.leagueTeamMatches({ tag: 'WRTH' }, ''), false);
  assert.equal(parser.leagueTeamMatches({ tag: 'WRTH' }, null), false);
});

function storageEnv(user = { userID: 42, username: 'ezur', tag: 'WRTH', leagueTier: 3 }) {
  const store = {};
  const disk = {
    get(key, fallback = null) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback;
    },
    set(key, value) {
      store[key] = String(value);
      return true;
    },
  };
  const mod = loadFragment('80b3-panel-league.js', [
    'leagueApplyActivity', 'leagueApplyTeamActivity', 'leagueApplyPageActivity',
    'leagueRead', 'leagueReadTeam',
  ], {
    KEYS: { league: 'autoTyperLeague', leagueTeam: 'autoTyperLeagueTeam' },
    disk,
    CONFIG: { league: { refreshMs: 300000, retryMs: 120000, timeoutMs: 8000 } },
    siteUser: () => user,
    log: () => {},
    schedulePanelRefresh: () => {},
  });
  return { mod, store };
}

test('page reads route team rows to the team key and keep the user snapshot', () => {
  const env = storageEnv();
  const userActivity = {
    tier: 3,
    standings: [
      { userID: 42, username: 'ezur', experience: 10000, played: 10, score: 1000, seconds: 100 },
      { userID: 7, username: 'other', experience: 12000, played: 10, score: 1000, seconds: 100 },
    ],
  };
  const teamActivity = {
    team: true,
    tier: 3,
    standings: [
      { tag: 'AAA', name: 'Alpha', members: 5, experience: 90000, played: 20 },
      { tag: 'WRTH', name: 'Wraith', members: 12, experience: 58000, played: 40, self: true },
    ],
  };
  const userSnap = env.mod.leagueApplyPageActivity(userActivity, { at: 1700000000000 });
  assert.equal(userSnap.joined, true);
  assert.equal(env.mod.leagueRead().xp, 10000);
  assert.equal(env.mod.leagueReadTeam(), null);
  const teamSnap = env.mod.leagueApplyPageActivity(teamActivity, { at: 1700000001000, selfTag: 'WRTH' });
  assert.equal(teamSnap.team, true);
  assert.equal(teamSnap.tag, 'WRTH');
  assert.equal(teamSnap.place, 2);
  assert.equal(env.mod.leagueReadTeam().tag, 'WRTH');
  assert.equal(env.mod.leagueRead().xp, 10000);
  assert.equal(env.mod.leagueRead().at, 1700000000000);
  assert.equal(env.mod.leagueApplyPageActivity({ team: true, tier: 0, standings: teamActivity.standings }), null);
  assert.equal(env.mod.leagueReadTeam().tag, 'WRTH');
  assert.equal(env.mod.leagueApplyPageActivity(null), null);
  assert.equal(env.mod.leagueApplyPageActivity({}), null);
});

function captureEnv() {
  const store = {};
  const disk = {
    get(key, fallback = null) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback;
    },
    set(key, value) {
      store[key] = String(value);
      return true;
    },
  };
  const state = {
    pathname: '/leagues',
    user: { userID: 42, username: 'ezur', tag: 'WRTH', leagueTier: 3 },
    rows: [],
    timers: new Map(),
    nextTimer: 1,
  };
  const location = {
    hostname: 'www.nitrotype.com',
    get pathname() { return state.pathname; },
  };
  const document = { querySelectorAll: () => state.rows, querySelector: () => null };
  const mod = loadFragment('80b3-panel-league.js', [
    'leagueOnRoute', 'leagueCapturePage', 'leagueRead', 'leagueReadTeam', 'leagueStopCapture',
  ], {
    KEYS: { league: 'autoTyperLeague', leagueTeam: 'autoTyperLeagueTeam' },
    disk,
    location,
    document,
    siteUser: () => state.user,
    setInterval: (fn, ms) => {
      const id = state.nextTimer;
      state.nextTimer += 1;
      state.timers.set(id, { fn, ms });
      return id;
    },
    clearInterval: (id) => { state.timers.delete(id); },
    log: () => {},
    schedulePanelRefresh: () => {},
    CONFIG: { league: { refreshMs: 300000, retryMs: 120000, timeoutMs: 8000 } },
  });
  return { mod, state, store };
}

test('the route watcher captures both tables and stops after leaving /leagues', () => {
  const env = captureEnv();
  env.state.rows = [
    playerRow(15000, 20, 105),
    playerRow(12340, 34, 110, true),
  ];
  env.mod.leagueOnRoute();
  assert.equal(env.mod.leagueRead().joined, true);
  assert.equal(env.mod.leagueRead().place, 2);
  assert.equal(env.mod.leagueReadTeam(), null);
  assert.equal(env.state.timers.size, 1);
  const timer = env.state.timers.values().next().value;
  assert.equal(timer.ms, 1000);

  const before = env.store.autoTyperLeague;
  timer.fn();
  assert.equal(env.store.autoTyperLeague, before);

  env.state.rows = [
    teamRow('AAA', 'Alpha', 12, 40, 90000),
    teamRow('WRTH', 'Wraith', 12, 40, 58000, true),
  ];
  timer.fn();
  assert.equal(env.mod.leagueReadTeam().tag, 'WRTH');
  assert.equal(env.mod.leagueReadTeam().place, 2);
  assert.equal(env.mod.leagueRead().place, 2);
  assert.equal(env.state.timers.size, 1);

  env.state.rows = [
    playerRow(15000, 20, 105),
    playerRow(12340, 34, 110, true),
  ];
  timer.fn();
  assert.equal(env.mod.leagueRead().place, 2);

  env.state.pathname = '/garage';
  timer.fn();
  assert.equal(env.state.timers.size, 0);
  env.mod.leagueOnRoute();
  assert.equal(env.state.timers.size, 0);

  env.state.pathname = '/leagues';
  env.state.rows = [teamRow('WRTH', 'Wraith', 12, 40, 58000, true)];
  env.mod.leagueOnRoute();
  assert.equal(env.state.timers.size, 1);
  assert.equal(env.mod.leagueReadTeam().place, 1);
});

function paintEnv(user, snaps) {
  const store = {};
  const disk = {
    get(key, fallback = null) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback;
    },
    set(key, value) {
      store[key] = String(value);
      return true;
    },
  };
  const refs = {};
  for (const name of [
    'leagueWrap', 'leagueTag', 'leagueName', 'leagueRows', 'leagueAlert', 'leagueNote',
    'leaguePlace', 'leagueZone', 'leagueGap', 'leagueXp', 'leagueRaces', 'leagueEnds',
    'leagueTeamRow', 'leagueTeam', 'leaguePlaceRow', 'leagueZoneRow', 'leagueGapRow', 'leagueEndsRow',
  ]) {
    refs[name] = { style: {}, dataset: {}, textContent: '', title: '' };
  }
  store.autoTyperLeague = JSON.stringify({
    v: 1, at: Date.now(), joined: true, tier: 3, name: 'Rookie League', leagueName: 'Rookie League',
    endsAt: Date.now() + 3600000, place: 5, total: 30, xp: 12000, played: 20, xpPerRace: 600,
    promoPlace: 10, demotePlace: 24, zone: 'safe', gap: 1000, racesToPromote: 2,
  });
  if (snaps.team) store.autoTyperLeagueTeam = JSON.stringify(snaps.team);
  const mod = loadFragment('80b3-panel-league.js', ['leagueRead', 'leagueReadTeam', 'paintLeague'], {
    KEYS: { league: 'autoTyperLeague', leagueTeam: 'autoTyperLeagueTeam' },
    disk,
    panel: { refs },
    location: { hostname: 'example.com', pathname: '/race' },
    siteUser: () => user,
    setHidden: (el, hidden) => { el.hidden = Boolean(hidden); },
    setText: (el, text) => { if (el) el.textContent = String(text); },
    setTitle: (el, text) => { if (el) el.title = String(text); },
    elapsedText: () => 'now',
    log: () => {},
    schedulePanelRefresh: () => {},
    CONFIG: { league: { refreshMs: 300000, retryMs: 120000, timeoutMs: 8000 } },
  });
  return { mod, refs, store };
}

test('the League card hides a team snapshot from an old team tag', () => {
  const base = {
    v: 1, at: Date.now(), joined: true, team: true, tag: 'OLD', teamName: 'Old Team',
    members: 5, tier: 3, place: 2, total: 30, xp: 58000, played: 40,
    leagueName: 'Rookie League', zone: 'promote', cushion: 1000, cushionPlace: 11,
  };
  const old = paintEnv({ userID: 42, username: 'ezur', tag: 'NEW', leagueTier: 3 }, { team: base });
  old.mod.paintLeague();
  assert.equal(old.refs.leagueTeamRow.style.display, 'none');
  assert.equal(old.refs.leagueWrap.hidden, false);

  const matching = paintEnv({ userID: 42, username: 'ezur', tag: 'new', leagueTier: 3 }, {
    team: { ...base, tag: 'NEW', teamName: 'New Team' },
  });
  matching.mod.paintLeague();
  assert.equal(matching.refs.leagueTeamRow.style.display, '');
  assert.equal(matching.refs.leagueTeam.textContent, '[NEW] #2 of 30 · promote');
  assert.match(matching.refs.leagueTeamRow.title, /^\[NEW\] New Team: #2 of 30 in Rookie League/);

  const unranked = paintEnv({ userID: 42, username: 'ezur', tag: 'NEW', leagueTier: 3 }, {
    team: { v: 1, at: Date.now(), joined: false, team: true, tag: 'NEW', tier: 3, leagueName: 'Rookie League' },
  });
  unranked.mod.paintLeague();
  assert.equal(unranked.refs.leagueTeamRow.style.display, '');
  assert.equal(unranked.refs.leagueTeam.textContent, 'unranked');
  assert.equal(
    unranked.refs.leagueTeamRow.title,
    'Team league: your team is not on the board yet this week. Race once to put it there.',
  );

  const noTeam = paintEnv({ userID: 42, username: 'ezur', tag: '', leagueTier: 3 }, { team: base });
  noTeam.mod.paintLeague();
  assert.equal(noTeam.refs.leagueTeamRow.style.display, 'none');
});

test('the shipped code wires the page fallback, route hook and tag match', () => {
  const module = source('src/80b3-panel-league.js');
  const queue = source('src/90-queue.js');
  const boot = source('src/97-boot.js');
  const built = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  assert.ok(module.includes('function leagueParsePage('));
  assert.ok(module.includes('.leagues--standings--team'));
  assert.ok(module.includes('function leagueTierFromPage('));
  assert.ok(module.includes('function leagueApplyPageActivity('));
  assert.ok(module.includes('function leagueTeamMatches('));
  assert.ok(module.includes('function leagueOnRoute('));
  assert.ok(module.includes('function leagueStopCapture('));
  assert.ok(module.includes('leagueApplyPageActivity(activity'));
  assert.ok(module.includes("teamSnap.joined === false ? 'unranked'"));
  assert.ok(module.includes('leagueOnRoute();'));
  assert.ok(queue.includes('if (typeof leagueOnRoute === \'function\') leagueOnRoute();'));
  assert.ok(queue.includes('leagueTeamMatches(leagueTeamSnap, leagueTeamTag)'));
  assert.ok(boot.includes('leagueBoot();'));
  assert.match(built, /function leagueApplyPageActivity\(/);
  assert.match(built, /function leagueTeamMatches\(/);
  assert.match(built, /function leagueOnRoute\(/);
  assert.match(built, /leagues--standings--team/);
  for (const key of ['test', 'test:unit', 'check']) {
    assert.ok(String(pkg.scripts[key]).includes('tests/unit/league-page.test.js'), key);
  }
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.match(built, new RegExp("const VERSION = '" + version + "';"));
});

summary('league page');
