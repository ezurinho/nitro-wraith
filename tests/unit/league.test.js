'use strict';

// League tracker: pure helpers for the weekly Leagues read, the zone and gap
// text, the page fallback parser and the shipped wiring.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragment, test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const source = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const league = loadFragment('80b3-panel-league.js', [
  'LEAGUE_TIERS_DEFAULT', 'leagueRules', 'leagueRacesFor', 'leagueSnapshotFromActivity',
  'leaguePlaceText', 'leagueZoneText', 'leagueGapText', 'leagueEndsText',
  'leagueAlertText', 'leagueParsePage',
]);

function rows(xps) {
  return xps.map((xp, index) => ({
    userID: index + 1,
    username: `racer${index + 1}`,
    experience: xp,
    played: 10 + index,
    score: 1000,
    seconds: 100,
  }));
}

test('league rules read the live tier table', () => {
  const learner = league.leagueRules(1);
  assert.equal(learner.name, 'Learner');
  assert.equal(learner.leagueName, 'Learner League');
  assert.equal(learner.promotionPlace, 20);
  assert.equal(learner.demotionPlace, 31);
  assert.equal(league.leagueRules(3).promotionPlace, 10);
  assert.equal(league.leagueRules(3).demotionPlace, 24);
  assert.equal(league.leagueRules(8).promotionPlace, 7);
  assert.equal(league.leagueRules(9).promotionPlace, 5);
  assert.equal(league.leagueRules(10).promotionPlace, 10);
  const tournament = league.leagueRules(11);
  assert.equal(tournament.label, 'Legend Tournament');
  assert.equal(tournament.leagueName, 'Legend League · Tournament');
  assert.equal(tournament.promotionPlace, 10);
  assert.equal(tournament.demotionPlace, 11);
  const finals = league.leagueRules(13);
  assert.equal(finals.leagueName, 'Legend League · Finals');
  assert.equal(finals.final, true);
  assert.equal(finals.promotionPlace, 15);
  assert.equal(finals.demotionPlace, 16);
  assert.equal(league.leagueRules(99), null);
  const custom = [{ tier: 3, name: 'Test', promotionPlace: 4, demotionPlace: 8 }];
  assert.equal(league.leagueRules(3, custom).promotionPlace, 4);
});

test('safe place: gap to the promotion line and races at the weekly pace', () => {
  const xps = Array.from({ length: 30 }, (_, index) => 50000 - index * 1000);
  const list = rows(xps);
  list[11].played = 30;
  const endsAt = 1800000000;
  const snap = league.leagueSnapshotFromActivity(
    { tier: 3, endStamp: endsAt, standings: list },
    { at: 1700000000000, selfId: 12 },
  );
  assert.equal(snap.joined, true);
  assert.equal(snap.leagueName, 'Rookie League');
  assert.equal(snap.place, 12);
  assert.equal(snap.total, 30);
  assert.equal(snap.zone, 'safe');
  assert.equal(snap.xp, 39000);
  assert.equal(snap.played, 30);
  assert.equal(snap.xpPerRace, 1300);
  assert.equal(snap.gap, 2000);
  assert.equal(snap.racesToPromote, 2);
  assert.equal(snap.endsAt, endsAt * 1000);
  assert.equal(league.leaguePlaceText(snap), '#12 of 30');
  assert.equal(league.leagueZoneText(snap), 'safe');
  assert.equal(league.leagueGapText(snap), '2,000 xp · ≈2 races');
  const left = 2 * 86400000 + 5 * 3600000;
  assert.equal(league.leagueEndsText(snap.endsAt, snap.endsAt - left), 'in 2d 5h');
});

test('promotion and demotion zones pick the right reference row', () => {
  const xps = Array.from({ length: 30 }, (_, index) => 50000 - index * 1000);
  const promoted = league.leagueSnapshotFromActivity(
    { tier: 3, standings: rows(xps) },
    { selfId: 8 },
  );
  assert.equal(promoted.place, 8);
  assert.equal(promoted.zone, 'promote');
  assert.equal(promoted.cushion, 3000);
  assert.equal(promoted.cushionPlace, 11);
  assert.equal(league.leagueGapText(promoted), '+3,000 xp cushion');

  const demoteRows = rows(xps);
  demoteRows[25].played = 10;
  const demoted = league.leagueSnapshotFromActivity(
    { tier: 3, standings: demoteRows },
    { selfId: 26 },
  );
  assert.equal(demoted.place, 26);
  assert.equal(demoted.zone, 'demote');
  assert.equal(demoted.stayPlace, 23);
  assert.equal(demoted.stayXp, 3001);
  assert.equal(demoted.xpPerRace, 2500);
  assert.equal(demoted.racesToStay, 2);
  assert.equal(league.leagueGapText(demoted), '3,001 xp to stay · ≈2 races');
  const alerts = league.leagueAlertText(demoted, 5000);
  assert.ok(alerts.some((line) => /Demotion zone: 3,001 XP to pass #23 \(≈2 races\)\./.test(line)), JSON.stringify(alerts));

  const learnerLast = league.leagueSnapshotFromActivity(
    { tier: 1, standings: rows(xps) },
    { selfId: 30 },
  );
  assert.equal(learnerLast.place, 30);
  assert.equal(learnerLast.zone, 'safe');

  const tournamentCut = league.leagueSnapshotFromActivity(
    { tier: 11, standings: rows(xps.slice(0, 10).concat(xps.slice(10))) },
    { selfId: 11 },
  );
  assert.equal(tournamentCut.zone, 'demote');
});

test('ties sort by speed like the site, and self can be flagged or named', () => {
  const list = [
    { userID: 1, username: 'slow', experience: 5000, played: 10, score: 900, seconds: 100 },
    { userID: 2, username: 'fast', experience: 5000, played: 10, score: 1200, seconds: 100 },
    { userID: 3, username: 'top', experience: 9000, played: 10, score: 1500, seconds: 100 },
  ];
  const slow = league.leagueSnapshotFromActivity(
    { tier: 3, standings: list },
    { selfId: 1 },
  );
  assert.equal(slow.place, 3);
  const fast = league.leagueSnapshotFromActivity(
    { tier: 3, standings: list },
    { selfId: 2 },
  );
  assert.equal(fast.place, 2);
  const flagged = league.leagueSnapshotFromActivity(
    { tier: 3, standings: [{ experience: 7000, played: 5, self: true }, { experience: 9000, played: 5 }] },
    {},
  );
  assert.equal(flagged.joined, true);
  assert.equal(flagged.place, 2);
  const named = league.leagueSnapshotFromActivity(
    { tier: 3, standings: list },
    { username: 'TOP' },
  );
  assert.equal(named.place, 1);
  assert.equal(named.zone, 'promote');
  assert.equal(league.leagueGapText(named), 'in the zone');
});

test('empty, not joined and junk reads never invent a place', () => {
  assert.equal(league.leagueSnapshotFromActivity(null), null);
  const junk = league.leagueSnapshotFromActivity({});
  assert.equal(junk.joined, false);
  assert.equal(junk.tier, 0);
  const empty = league.leagueSnapshotFromActivity({ tier: 3, standings: [] });
  assert.equal(empty.joined, false);
  assert.equal(empty.tier, 3);
  const missing = league.leagueSnapshotFromActivity(
    { tier: 3, standings: rows([5000, 4000]) },
    { selfId: 99 },
  );
  assert.equal(missing.joined, false);
  assert.equal(missing.leagueName, 'Rookie League');
  assert.equal(league.leaguePlaceText(missing), '');
  const missingAlerts = league.leagueAlertText(missing);
  assert.equal(missingAlerts.length, 1);
  assert.equal(missingAlerts[0], 'Race once this week to join a league.');
  assert.equal(league.leagueAlertText(null).length, 0);
});

test('ends text and alerts cover the last day and the zone', () => {
  const now = 1700000000000;
  assert.equal(league.leagueEndsText(0, now), '—');
  assert.equal(league.leagueEndsText('junk', now), '—');
  assert.equal(league.leagueEndsText(now - 1, now), 'ended');
  assert.equal(league.leagueEndsText(now + 30000, now), 'ends now');
  assert.equal(league.leagueEndsText(now + 45 * 60000, now), 'in 45m');
  assert.equal(league.leagueEndsText(now + 5 * 3600000 + 12 * 60000, now), 'in 5h 12m');
  assert.equal(league.leagueEndsText(now + 2 * 86400000, now), 'in 2d');
  assert.equal(league.leagueEndsText(now + 2 * 86400000 + 5 * 3600000, now), 'in 2d 5h');

  const snapshot = {
    joined: true, zone: 'safe', gap: 1250, xp: 10000, place: 12, total: 30,
    promoPlace: 10, demotePlace: 24, endsAt: now + 5 * 3600000,
  };
  const safeAlerts = league.leagueAlertText(snapshot, now);
  assert.ok(safeAlerts.includes('League ends in 5h: 1,250 XP to the promotion line.'), JSON.stringify(safeAlerts));
  const promoteAlerts = league.leagueAlertText({ ...snapshot, zone: 'promote', gap: null }, now);
  assert.ok(promoteAlerts.includes('League ends in 5h: you are in the promotion zone.'), JSON.stringify(promoteAlerts));
  const endedAlerts = league.leagueAlertText({ ...snapshot, endsAt: now - 1 }, now);
  assert.equal(endedAlerts.length, 1);
  assert.equal(endedAlerts[0], 'This league week ended. The next read shows the new league.');
  assert.equal(league.leagueAlertText({ ...snapshot, endsAt: 0 }, now).length, 0);

  assert.equal(league.leagueGapText({ joined: true, zone: 'safe', gap: 0, xpPerRace: 500, racesToPromote: 1 }), 'even on xp');
  assert.equal(league.leagueGapText({ joined: true, zone: 'safe', gap: 1250, xpPerRace: null, racesToPromote: null }), '1,250 xp');
  assert.equal(league.leagueGapText({ joined: true, zone: 'promote', cushion: 0 }), 'tied at the cut');
  assert.equal(league.leagueGapText({ joined: true, zone: 'demote', stayXp: 0 }), '—');
  assert.equal(league.leagueRacesFor(0, 500), 1);
  assert.equal(league.leagueRacesFor(1001, 500), 3);
  assert.equal(league.leagueRacesFor(100, 0), null);
  assert.equal(league.leagueRacesFor('x', 500), null);
});

test('the /leagues table parser rebuilds standings from the page rows', () => {
  const cell = (text) => ({ textContent: text });
  const makeRow = (xp, played, speed, self) => ({
    classList: { contains: (name) => name === 'is-self' && self === true },
    querySelector: (selector) => {
      if (selector === '.leagues--standings--experience') return cell(xp);
      if (selector === '.leagues--standings--played') return cell(played);
      if (selector === '.leagues--standings--speed') return cell(speed);
      return null;
    },
  });
  const root = {
    querySelectorAll: () => [
      makeRow('15,000', '20', '105', false),
      makeRow('14,500', '21', '104', false),
      makeRow('14,000', '22', '103', false),
      makeRow('13,500', '23', '102', false),
      makeRow('13,000', '24', '101', false),
      makeRow('12,340', '34', '110', true),
      { classList: { contains: () => false }, querySelector: () => null },
    ],
  };
  const activity = league.leagueParsePage(root, 9);
  assert.equal(activity.tier, 9);
  assert.equal(activity.standings.length, 6);
  assert.equal(activity.standings[5].experience, 12340);
  assert.equal(activity.standings[5].played, 34);
  assert.equal(activity.standings[5].self, true);
  assert.equal(activity.standings[0].self, false);
  const snap = league.leagueSnapshotFromActivity(activity, {});
  assert.equal(snap.joined, true);
  assert.equal(snap.place, 6);
  assert.equal(snap.zone, 'safe');
  assert.equal(snap.xpPerRace, 363);
  assert.equal(snap.gap, 660);
  assert.equal(snap.racesToPromote, 2);
  assert.equal(league.leagueParsePage(null, 9), null);
  assert.equal(league.leagueParsePage({ querySelectorAll: () => [] }, 9), null);
});

test('the shipped panel, refs, boot and garage wire the league tracker', () => {
  const html = source('src/83-panel-html.js');
  const refs = source('src/80a0-panel-refs.js');
  const update = source('src/80c1-panel-update.js');
  const module = source('src/80b3-panel-league.js');
  const config = source('src/10-config.js');
  const boot = source('src/97-boot.js');
  const garage = source('src/89-queue-garage-html.js');
  const queue = source('src/90-queue.js');
  const build = source('tools/build.js');
  const css = source('src/79-panel-css.js');
  assert.ok(html.includes('data-field="leagueWrap" hidden'), 'League card starts hidden');
  assert.ok(html.includes('data-field="leaguePlace"'));
  assert.ok(html.includes('data-field="leagueGap"'));
  assert.ok(html.includes('data-field="leagueRefresh"'));
  assert.ok(refs.includes("leagueWrap: pick('[data-field=\"leagueWrap\"]')"));
  assert.ok(refs.includes("leagueGap: pick('[data-field=\"leagueGap\"]')"));
  assert.ok(update.includes('paintLeague();'));
  assert.ok(module.includes("'/api/v2/leagues/user/activity'"));
  assert.ok(module.includes('function leagueSnapshotFromActivity('));
  assert.ok(module.includes('function leagueBoot('));
  assert.ok(config.includes("league: 'autoTyperLeague'"));
  assert.ok(boot.includes('leagueBoot();'));
  assert.ok(garage.includes('data-f="leagueRow"'));
  assert.ok(queue.includes('const league = leagueRead();'));
  assert.ok(build.includes("'80b3-panel-league.js'"));
  assert.ok(css.includes('.league-wrap[hidden]'));
  const pkg = JSON.parse(source('package.json'));
  assert.ok(String(pkg.scripts.test).includes('tests/unit/league.test.js'));
  assert.ok(String(pkg.scripts['test:unit']).includes('tests/unit/league.test.js'));
  const version = pkg.version.replace(/\./g, '\\.');
  assert.match(source('nitro-wraith.user.js'), new RegExp('// @version\\s+' + version));
  assert.match(source('nitro-wraith.user.js'), /function leagueSnapshotFromActivity\(/);
  assert.match(source('nitro-wraith.user.js'), /function paintLeague\(/);
});

summary('league');
