'use strict';

// One-click presets are built from the same feature list the TUNE view edits.
// These checks load the shipped fragment, apply every preset against stub
// setters, and fail when a preset names a missing feature or a value the real
// control cannot hold.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, summary } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8').replace(/\r\n?/g, '\n');
const src = (name) => read(path.join('src', name));

const state = {
  pace: 'balanced',
  raceLimit: 25,
  timeLimit: 30,
  xpLimit: 0,
  dailyGoal: 0,
  goalStop: false,
  dailyRaceLimit: 0,
  dailyMinuteLimit: 0,
  nitro: true,
  strategy: 'longest',
  challenges: true,
  notifications: false,
  breaks: true,
  motion: 'full',
  humanPauses: true,
  mysteryBox: true,
  achievements: true,
  stickers: true,
  announce: '',
  disk: {},
  logs: [],
  saved: 0,
};

const sandbox = {
  PACE_ORDER: ['soft', 'balanced', 'fast'],
  LIMIT_STEPS: [0, 25, 50, 100],
  TIME_LIMIT_STEPS: [0, 15, 30, 60, 90, 120],
  XP_LIMIT_STEPS: [0, 5000, 10000, 25000, 50000],
  DAILY_RACE_STEPS: [0, 100, 200, 300],
  DAILY_MINUTE_STEPS: [0, 30, 60, 90, 120],
  NITRO_STRATEGIES: ['longest', 'first', 'last'],
  PANEL_MOTIONS: ['calm', 'standard', 'full'],
  get paceProfile() { return state.pace; },
  set paceProfile(value) { state.pace = value; },
  session: state,
  CONFIG: {
    get useNitro() { return state.nitro; },
    set useNitro(value) { state.nitro = value; },
    get nitroStrategy() { return state.strategy; },
    set nitroStrategy(value) { state.strategy = value; },
    challenges: {
      get enabled() { return state.challenges; },
      set enabled(value) { state.challenges = value; },
    },
    notifications: {
      get enabled() { return state.notifications; },
      set enabled(value) { state.notifications = value; },
    },
    breaks: {
      get enabled() { return state.breaks; },
      set enabled(value) { state.breaks = value; },
    },
    humanize: {
      get pauses() { return state.humanPauses; },
      set pauses(value) { state.humanPauses = value !== false; },
    },
    mysteryBox: {
      get enabled() { return state.mysteryBox; },
      set enabled(value) { state.mysteryBox = value !== false; },
    },
    achievements: {
      get enabled() { return state.achievements; },
      set enabled(value) { state.achievements = value !== false; },
    },
    stickers: {
      get enabled() { return state.stickers; },
      set enabled(value) { state.stickers = value !== false; },
    },
  },
  visualPrefs: state,
  normalizeNitroStrategy: (value) => (['longest', 'first', 'last'].includes(value) ? value : 'longest'),
  goalValue: () => state.dailyGoal,
  goalWrite: (value) => { state.dailyGoal = value; return value; },
  goalStopValue: () => state.goalStop,
  goalStopWrite: (value) => { state.goalStop = value === true; return state.goalStop; },
  setPaceProfile: (value) => { state.pace = value; },
  setRaceLimit: (value) => { state.raceLimit = value; },
  setTimeLimit: (value) => { state.timeLimit = value; },
  setXpLimit: (value) => { state.xpLimit = value; },
  setDailyRaceLimit: (value) => { state.dailyRaceLimit = value; },
  setDailyTimeLimit: (value) => { state.dailyMinuteLimit = value; },
  setUseNitro: (value) => { state.nitro = value !== false; },
  setNitroStrategy: (value) => { state.strategy = sandbox.normalizeNitroStrategy(value); },
  setVisualPref: (key, value) => { state[key] = value; },
  setHumanPauses: (value) => { state.humanPauses = value !== false; },
  panel: { refs: { focusAnnounce: {} } },
  setText: (node, text) => { state.announce = text; },
  disk: { set: (key, value) => { state.disk[key] = value; } },
  KEYS: { preset: 'autoTyperPreset' },
  log: (message) => state.logs.push(message),
  savePrefs: () => { state.saved += 1; },
  paintConfig: () => {},
  paintPresets: () => {},
  updatePanel: () => {},
  requestGaragePaint: () => {},
  setTitle: () => {},
  document: { getElementById: () => null },
};

const context = vm.createContext(sandbox);
const api = vm.runInContext(
  src('29-presets.js') + '\n;({PRESET_ORDER, PRESET_FEATURES, PRESETS, presetProblems, presetFeatureValues, presetCurrentId, applyPreset, cyclePreset, presetLabel, presetButtonsHtml, paintPresets, presetForShortcut});',
  context,
  { filename: '29-presets.js' },
);

test('every preset names only real features and valid values', () => {
  assert.equal(api.presetProblems().length, 0);
  assert.equal(api.PRESET_ORDER.length, 5);
  for (const id of api.PRESET_ORDER) {
    const preset = api.PRESETS[id];
    assert.ok(preset && preset.name && preset.hint, `${id} has a name and hint`);
    for (const key of Object.keys(preset.values)) {
      assert.ok(api.PRESET_FEATURES[key], `${id} uses ${key}`);
      assert.ok(api.presetFeatureValues(key).includes(preset.values[key]), `${id} ${key} is a real value`);
    }
  }
});

test('presetProblems catches an unknown feature and a bad value', () => {
  api.PRESETS.warmup.values.unknownSetting = true;
  let problems = api.presetProblems();
  assert.ok(problems.some((line) => line.includes('unknown feature unknownSetting')), 'unknown feature fails');
  delete api.PRESETS.warmup.values.unknownSetting;

  api.PRESETS.daily.values.timeLimit = 7;
  problems = api.presetProblems();
  assert.ok(problems.some((line) => line.includes('timeLimit=7 is not a valid value')), 'bad value fails');
  api.PRESETS.daily.values.timeLimit = 30;

  const saved = api.PRESET_FEATURES.motion;
  delete api.PRESET_FEATURES.motion;
  problems = api.presetProblems();
  assert.ok(problems.some((line) => line.includes('unknown feature motion')), 'missing feature fails');
  api.PRESET_FEATURES.motion = saved;
  assert.equal(api.presetProblems().length, 0);
});

test('each preset feature maps to a real setting in the app source', () => {
  const text = [
    src('10-config.js'), src('20-utils.js'), src('30-profile.js'), src('36-queue-policy.js'),
    src('70-session.js'), src('75-panel-config.js'), src('80-panel.js'), src('85-queue-helpers.js'),
  ].join('\n');
  const real = {
    pace: ['const PACE_ORDER', 'function setPaceProfile'],
    raceLimit: ['const LIMIT_STEPS', 'function setRaceLimit'],
    timeLimit: ['const TIME_LIMIT_STEPS', 'function setTimeLimit'],
    xpLimit: ['const XP_LIMIT_STEPS', 'function setXpLimit'],
    dailyGoal: ['const GOAL_STEPS', 'function goalValue', 'function goalWrite'],
    goalStop: ['function goalStopValue', 'function goalStopWrite'],
    dailyRaceLimit: ['const DAILY_RACE_STEPS', 'function setDailyRaceLimit'],
    dailyMinuteLimit: ['const DAILY_MINUTE_STEPS', 'function setDailyTimeLimit'],
    useNitro: ['function setUseNitro'],
    nitroStrategy: ['const NITRO_STRATEGIES', 'function normalizeNitroStrategy', 'function setNitroStrategy'],
    challenges: ['challenges:'],
    notifications: ['notifications:'],
    breaks: ['breaks:'],
    motion: ['const PANEL_MOTIONS', 'function setVisualPref'],
    humanPauses: ['humanPauses:', 'function setHumanPauses'],
    mysteryBox: ['mysteryBox:'],
    achievements: ['achievements:'],
    stickers: ['stickers:'],
  };
  for (const key of Object.keys(api.PRESET_FEATURES)) {
    assert.ok(real[key], `the test knows the real setting for ${key}`);
    for (const token of real[key]) assert.ok(text.includes(token), `${key} maps to ${token}`);
  }
});

test('applyPreset sets every value, saves prefs and persists the preset id', () => {
  for (const id of api.PRESET_ORDER) {
    state.logs.length = 0;
    assert.equal(api.applyPreset(id), true);
    const preset = api.PRESETS[id];
    assert.equal(state.pace, preset.values.pace, `${id} pace`);
    assert.equal(state.raceLimit, preset.values.raceLimit, `${id} raceLimit`);
    assert.equal(state.timeLimit, preset.values.timeLimit, `${id} timeLimit`);
    assert.equal(state.dailyGoal, preset.values.dailyGoal, `${id} dailyGoal`);
    assert.equal(state.goalStop, preset.values.goalStop, `${id} goalStop`);
    assert.equal(state.dailyRaceLimit, preset.values.dailyRaceLimit, `${id} dailyRaceLimit`);
    assert.equal(state.dailyMinuteLimit, preset.values.dailyMinuteLimit, `${id} dailyMinuteLimit`);
    assert.equal(state.nitro, preset.values.useNitro, `${id} useNitro`);
    assert.equal(state.challenges, preset.values.challenges, `${id} challenges`);
    assert.equal(state.notifications, preset.values.notifications, `${id} notifications`);
    assert.equal(state.breaks, preset.values.breaks, `${id} breaks`);
    assert.equal(state.motion, preset.values.motion, `${id} motion`);
    assert.equal(state.humanPauses, preset.values.humanPauses, `${id} humanPauses`);
    assert.equal(state.mysteryBox, preset.values.mysteryBox, `${id} mysteryBox`);
    assert.equal(state.achievements, preset.values.achievements, `${id} achievements`);
    assert.equal(state.stickers, preset.values.stickers, `${id} stickers`);
    assert.equal(state.disk.autoTyperPreset, id, `${id} persisted`);
    assert.equal(state.announce, `Preset ${preset.name} applied.`, `${id} announces`);
    assert.equal(api.presetCurrentId(), id, `${id} is detected as current`);
    assert.ok(state.logs.some((line) => line.startsWith(`Preset: ${preset.name}`)), `${id} logs once`);
  }
  assert.ok(state.saved >= 5, 'savePrefs runs for each preset');
  state.dailyGoal += 1;
  assert.equal(api.presetCurrentId(), 'custom', 'a changed value shows Custom');
  assert.equal(api.cyclePreset(), 'warmup', 'cycling from Custom starts at Warm-up');
  assert.equal(api.presetLabel('warmup'), 'Warm-up');
  assert.equal(api.presetLabel('custom'), 'Custom');
});

test('Alt+Shift+1..5 maps to the five presets and the buttons name the key', () => {
  assert.equal(api.presetForShortcut('Digit1'), 'warmup');
  assert.equal(api.presetForShortcut('Digit2'), 'daily');
  assert.equal(api.presetForShortcut('Digit3'), 'ranked');
  assert.equal(api.presetForShortcut('Digit4'), 'marathon');
  assert.equal(api.presetForShortcut('Digit5'), 'lowend');
  assert.equal(api.presetForShortcut('Digit6'), '');
  assert.equal(api.presetForShortcut('KeyT'), '');
  const html = api.presetButtonsHtml();
  for (let i = 0; i < api.PRESET_ORDER.length; i += 1) {
    assert.ok(html.includes(`aria-keyshortcuts="Alt+Shift+${i + 1}"`), `shortcut ${i + 1}`);
    assert.ok(html.includes(`Shortcut Alt+Shift+${i + 1}.`), `title ${i + 1}`);
  }
  const session = src('70-session.js');
  const queue = src('90-queue.js');
  const panel = src('83-panel-html.js');
  assert.ok(session.includes('presetForShortcut(info.code)') && session.includes('applyPreset(presetId)'), 'race frame handles the preset key');
  assert.ok(session.includes('shiftKey: data.shiftKey === true'), 'forwarded key carries shift');
  assert.ok(queue.includes('presetForShortcut(event.code)') && queue.includes('applyPreset(presetId)'), 'top window handles the preset key');
  assert.ok(queue.includes('!event.shiftKey ? themeForShortcut(event.code)'), 'Shift+digit does not steal a theme key');
  assert.ok(panel.includes('Alt+Shift+1..5'), 'Info lists the preset keys');
});

test('preset buttons carry every id, a hint and the pressed state', () => {
  const html = api.presetButtonsHtml();
  for (const id of api.PRESET_ORDER) {
    assert.ok(html.includes(`data-preset="${id}"`), `${id} button`);
    assert.ok(html.includes(`>${api.PRESETS[id].name}<`), `${id} label`);
    assert.ok(html.includes(`${api.PRESETS[id].name}: ${api.PRESETS[id].hint}`), `${id} hint`);
  }
  assert.ok(html.includes('aria-pressed="false"'));
  assert.equal((html.match(/data-preset=/g) || []).length, 5);
});

test('panel, garage, config and storage bridges all wire the presets', () => {
  const panel = src('83-panel-html.js');
  const garage = src('89-queue-garage-html.js');
  const actions = src('80a0-panel-actions.js');
  const refs = src('80a0-panel-refs.js');
  const update = src('80c1-panel-update.js');
  const config = src('75-panel-config.js');
  const challenges = src('77-panel-challenges.js');
  const theme = src('81-panel-theme.js');
  const queue = src('90-queue.js');
  const css = src('79-panel-css.js');
  const build = read('tools/build.js');
  assert.ok(build.includes("'29-presets.js'"), 'the build includes 29-presets.js');
  assert.ok(panel.includes('data-field="presets"') && panel.includes('${presetButtonsHtml()}'), 'panel preset row');
  assert.ok(panel.includes('data-field="presetCard"'), 'TUNE preset card');
  assert.ok(garage.includes('data-field="presets"') || garage.includes('data-f="presets"'), 'garage preset row');
  assert.ok(garage.includes('data-f="presetRow"') && garage.includes('${presetLabel(presetCurrentId())}'), 'garage preset row');
  assert.ok(garage.includes('${presetButtonsHtml()}'), 'garage preset buttons');
  assert.ok(actions.includes("closest('[data-preset]')") && actions.includes('applyPreset(button.dataset.preset)'), 'panel click applies');
  assert.ok(refs.includes('presets: pick') && refs.includes('presetCard: pick'), 'panel refs');
  assert.ok(update.includes('paintPresets();'), 'updatePanel paints presets');
  assert.ok(config.includes('paintPresets();'), 'paintConfig paints presets');
  assert.ok(config.includes('preset: presetCurrentId()'), 'config export carries the preset');
  assert.ok(challenges.includes("data.preset === presetCurrentId()"), 'config import reads the preset');
  assert.ok(queue.includes('refs.preset.addEventListener') && queue.includes('refs.presets.addEventListener'), 'garage clicks');
  assert.ok(queue.includes('cyclePreset();') && queue.includes('applyPreset(button.dataset.preset);'), 'garage applies');
  assert.ok(queue.includes("paintPresets();"), 'garage paint updates the preset');
  for (const token of ['saved.useNitro', 'saved.challenges', 'saved.breaks', 'saved.notifications', 'saved.nitroStrategy']) {
    assert.ok(theme.includes(token), `race frame syncs ${token}`);
    assert.ok(queue.includes(token), `garage syncs ${token}`);
  }
  assert.ok(css.includes('.panel .presets') && css.includes('.panel .preset'), 'panel preset styles');
  assert.ok(css.includes('.preset[aria-pressed="true"]'), 'active preset style');
  assert.ok(garage.includes('.p .preset') && garage.includes('.p .garage-presets'), 'garage preset styles');
  const readme = read('README.md');
  for (const label of ['Mystery Box', 'achievements', 'stickers']) assert.ok(readme.includes(label), `README names ${label} in the presets`);
});

summary('presets');
