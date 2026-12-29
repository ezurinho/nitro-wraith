'use strict';

// Team league tracker: the weekly Leagues page also ranks teams by team XP.
// These checks cover the team snapshot, its own storage key and the shipped
// panel, fetch and garage wiring.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const league = loadFragment('80b3-panel-league.js', [
  'leagueSnapshotFromActivity', 'leaguePlaceText', 'leagueZoneText', 'leagueGapText',
  'leagueTeamText', 'leagueTeamTitle', 'leagueAlertText',
]);

function teams(count = 30) {
  return Array.from({ length: count }, (_, index) => ({
    tag: `T${String(index + 1).padStart(2, '0')}`,
    name: `Team ${index + 1}`,
    members: 10 + index,
    experience: 80000 - index * 2000,
    played: 100 + index,
    score: 5000,
    seconds: 100,
  }));
}

test('team snapshot reads place, zone, gap and the team fields', () => {
  const list = teams();
  list[11].played = 40;
  const endsAt = 1800000000;
  const snap = league.leagueSnapshotFromActivity(
    { tier: 3, endStamp: endsAt, standings: list },
    { at: 1700000000000, team: true, selfTag: 'T12' },
  );
  assert.equal(snap.team, true);
  assert.equal(snap.joined, true);
  assert.equal(snap.tag, 'T12');
  assert.equal(snap.teamName, 'Team 12');
  assert.equal(snap.members, 21);
  assert.equal(snap.leagueName, 'Rookie League');
  assert.equal(snap.place, 12);
  assert.equal(snap.total, 30);
  assert.equal(snap.zone, 'safe');
  assert.equal(snap.xp, 58000);
  assert.equal(snap.played, 40);
  assert.equal(snap.xpPerRace, 1450);
  assert.equal(snap.gap, 4000);
  assert.equal(snap.racesToPromote, 3);
  assert.equal(snap.endsAt, endsAt * 1000);
  assert.equal(league.leagueTeamText(snap), '[T12] #12 of 30 · safe');
  assert.equal(
    league.leagueTeamTitle(snap),
    '[T12] Team 12: #12 of 30 in Rookie League · 21 members · safe · 4,000 xp · ≈3 races.',
  );
  const alerts = league.leagueAlertText(snap, snap.endsAt - 5 * 3600000);
  assert.ok(alerts.includes('League ends in 5h: 4,000 XP to the promotion line.'), JSON.stringify(alerts));
});

test('team self tag ignores case, ties sort by speed and flags still work', () => {
  const list = teams();
  list[9].experience = 60000;
  list[9].score = 900;
  list[10].experience = 60000;
  list[10].score = 1200;
  const faster = league.leagueSnapshotFromActivity(
    { tier: 3, standings: list },
    { team: true, selfTag: list[10].tag.toLowerCase() },
  );
  assert.equal(faster.place, 10);
  assert.equal(faster.tag, list[10].tag);
  assert.equal(faster.teamName, list[10].name);
  assert.equal(faster.members, list[10].members);
  assert.equal(faster.zone, 'promote');
  assert.equal(faster.cushion, 0);
  assert.equal(league.leagueGapText(faster), 'tied at the cut');
  assert.equal(league.leagueTeamText(faster), `[${list[10].tag}] #10 of 30 · promote`);

  const slower = league.leagueSnapshotFromActivity(
    { tier: 3, standings: list },
    { team: true, selfTag: list[9].tag },
  );
  assert.equal(slower.place, 11);
  assert.equal(slower.zone, 'safe');
  assert.equal(slower.gap, 0);
  assert.equal(league.leagueGapText(slower), 'even on xp');
  assert.equal(league.leagueTeamText(slower), `[${list[9].tag}] #11 of 30 · safe`);

  const flagged = league.leagueSnapshotFromActivity(
    { tier: 3, standings: [{ tag: 'ZZZ', name: 'Zed', experience: 7000, played: 5, self: true }, { tag: 'YYY', name: 'Why', experience: 9000, played: 5 }] },
    { team: true },
  );
  assert.equal(flagged.joined, true);
  assert.equal(flagged.place, 2);
  assert.equal(flagged.tag, 'ZZZ');
});

test('team reads without a match never invent a place', () => {
  const missing = league.leagueSnapshotFromActivity(
    { tier: 3, standings: teams(4) },
    { team: true, selfTag: 'NOPE' },
  );
  assert.equal(missing.team, true);
  assert.equal(missing.joined, false);
  assert.equal(missing.tag, 'NOPE');
  assert.equal(missing.leagueName, 'Rookie League');
  assert.equal(league.leagueTeamText(missing), '');
  assert.equal(
    league.leagueTeamTitle(missing),
    'Team league: your team is not on the board yet this week. Race once to put it there.',
  );

  const soloFields = league.leagueSnapshotFromActivity(
    { tier: 3, standings: teams(4) },
    { team: true, selfId: 1, username: 'Team 1' },
  );
  assert.equal(soloFields.joined, false);

  assert.equal(league.leagueSnapshotFromActivity(null), null);
  const junk = league.leagueSnapshotFromActivity({}, { team: true });
  assert.equal(junk.joined, false);
  assert.equal(junk.tier, 0);
  assert.equal(junk.team, true);
  const empty = league.leagueSnapshotFromActivity({ tier: 3, standings: [] }, { team: true, selfTag: 'T01' });
  assert.equal(empty.joined, false);
  assert.equal(empty.tier, 3);
  assert.equal(empty.tag, 'T01');
  assert.equal(league.leagueTeamText(null), '');
  assert.equal(league.leagueTeamText({ joined: true }), '');
  assert.equal(league.leagueTeamTitle(null), '');
  assert.equal(league.leagueTeamTitle({ joined: true }), 'Team league');
});

test('team snapshots keep their own storage key and carry the end time', () => {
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
  const KEYS = { league: 'autoTyperLeague', leagueTeam: 'autoTyperLeagueTeam' };
  const storage = loadFragment('80b3-panel-league.js', [
    'leagueRead', 'leagueReadTeam', 'leagueSaveSnapshot', 'leagueSaveTeamSnapshot',
  ], { KEYS, disk });
  const endsAt = Date.now() + 3600000;
  storage.leagueSaveSnapshot({
    v: 1, at: 1000, joined: true, tier: 3, place: 5, total: 30, zone: 'promote', endsAt,
  });
  storage.leagueSaveTeamSnapshot({
    v: 1, at: 2000, joined: true, team: true, tag: 'WRTH', teamName: 'Wraith',
    members: 12, tier: 3, place: 2, total: 30, zone: 'promote', endsAt,
  });
  assert.ok(store.autoTyperLeague);
  assert.ok(store.autoTyperLeagueTeam);
  assert.equal(storage.leagueRead().place, 5);
  assert.equal(storage.leagueReadTeam().place, 2);
  assert.equal(storage.leagueReadTeam().tag, 'WRTH');

  storage.leagueSaveTeamSnapshot({
    v: 1, at: 3000, joined: true, team: true, tag: 'WRTH', teamName: 'Wraith',
    members: 12, tier: 3, place: 1, total: 30, zone: 'promote',
  });
  assert.equal(storage.leagueReadTeam().endsAt, endsAt);

  store.autoTyperLeagueTeam = 'junk';
  assert.equal(storage.leagueReadTeam(), null);
  assert.equal(storage.leagueRead().place, 5);
});

test('the shipped panel, refs, fetch and garage wire the team league', () => {
  const html = source('src/83-panel-html.js');
  const refs = source('src/80a0-panel-refs.js');
  const module = source('src/80b3-panel-league.js');
  const config = source('src/10-config.js');
  const queue = source('src/90-queue.js');
  const built = source('nitro-wraith.user.js');
  const pkg = JSON.parse(source('package.json'));
  assert.ok(html.includes('data-field="leagueTeamRow"'));
  assert.ok(html.includes('data-field="leagueTeam"'));
  assert.ok(html.includes('data-field="leagueTeamRow" title="Team league place and zone" hidden'));
  assert.ok(refs.includes("leagueTeamRow: pick('[data-field=\"leagueTeamRow\"]')"));
  assert.ok(refs.includes("leagueTeam: pick('[data-field=\"leagueTeam\"]')"));
  assert.ok(module.includes("'/api/v2/leagues/team/activity'"));
  assert.ok(module.includes('function leagueSelfTag('));
  assert.ok(module.includes('function leagueReadTeam('));
  assert.ok(module.includes('function leagueApplyTeamActivity('));
  assert.ok(module.includes('function leagueTeamText('));
  assert.ok(module.includes('function leagueTeamTitle('));
  assert.ok(module.includes('refs.leagueTeamRow.style.display'));
  assert.ok(config.includes("leagueTeam: 'autoTyperLeagueTeam'"));
  assert.ok(queue.includes('const leagueTeamTag = leagueSelfTag();'));
  assert.ok(queue.includes('const leagueTeamSnap = leagueTeamTag ? leagueReadTeam() : null;'));
  assert.ok(queue.includes('const leagueTeam = leagueTeamMatches(leagueTeamSnap, leagueTeamTag) ? leagueTeamSnap : null;'));
  assert.ok(queue.includes('leagueTeamText(leagueTeam)'));
  assert.match(built, /function leagueTeamText\(/);
  assert.match(built, /function leagueApplyTeamActivity\(/);
  assert.match(built, /\/api\/v2\/leagues\/team\/activity/);
  for (const key of ['test', 'test:unit', 'check']) {
    assert.ok(String(pkg.scripts[key]).includes('tests/unit/league-team.test.js'), key);
  }
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(built, new RegExp('// @version\\s+' + version));
  assert.match(built, new RegExp("const VERSION = '" + version + "';"));
});

summary('league team');
