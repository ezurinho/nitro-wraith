  /* ==========================================================================
   * 2c. ONE-CLICK PRESETS
   * ========================================================================== */
  // Presets are built from the same feature list the TUNE view edits. Each
  // feature names how to read its live value, how to apply a new one and which
  // values are valid. A preset that names a missing feature, or a value the
  // real control cannot reach, fails presetProblems() before it touches state.
  const PRESET_ORDER = ['warmup', 'daily', 'ranked', 'marathon', 'lowend'];
  const PRESET_GOAL_STEPS = [0, 5, 10, 15, 20, 25];
  const PRESET_FEATURES = {
    pace: {
      label: 'Pace',
      values: () => PACE_ORDER,
      read: () => paceProfile,
      apply: (value) => { setPaceProfile(value); },
    },
    raceLimit: {
      label: 'Session races',
      values: () => LIMIT_STEPS,
      read: () => session.raceLimit,
      apply: (value) => { setRaceLimit(value); },
    },
    timeLimit: {
      label: 'Session time',
      values: () => TIME_LIMIT_STEPS,
      read: () => session.timeLimit,
      apply: (value) => { setTimeLimit(value); },
    },
    xpLimit: {
      label: 'Session XP',
      values: () => XP_LIMIT_STEPS,
      read: () => session.xpLimit,
      apply: (value) => { setXpLimit(value); },
    },
    dailyGoal: {
      label: 'Daily goal',
      values: () => PRESET_GOAL_STEPS,
      read: () => goalValue(),
      apply: (value) => { goalWrite(value); },
    },
    goalStop: {
      label: 'Stop at goal',
      values: () => [false, true],
      read: () => goalStopValue(),
      apply: (value) => { goalStopWrite(value); },
    },
    dailyRaceLimit: {
      label: 'Daily races',
      values: () => DAILY_RACE_STEPS,
      read: () => session.dailyRaceLimit,
      apply: (value) => { setDailyRaceLimit(value); },
    },
    dailyMinuteLimit: {
      label: 'Daily minutes',
      values: () => DAILY_MINUTE_STEPS,
      read: () => session.dailyMinuteLimit,
      apply: (value) => { setDailyTimeLimit(value); },
    },
    useNitro: {
      label: 'Auto nitro',
      values: () => [false, true],
      read: () => CONFIG.useNitro !== false,
      apply: (value) => { if ((CONFIG.useNitro !== false) !== value) setUseNitro(value); },
    },
    nitroStrategy: {
      label: 'Nitro strategy',
      values: () => NITRO_STRATEGIES,
      read: () => normalizeNitroStrategy(CONFIG.nitroStrategy),
      apply: (value) => { if (normalizeNitroStrategy(CONFIG.nitroStrategy) !== value) setNitroStrategy(value); },
    },
    challenges: {
      label: 'Daily challenges',
      values: () => [false, true],
      read: () => CONFIG.challenges.enabled !== false,
      apply: (value) => { CONFIG.challenges.enabled = value; },
    },
    notifications: {
      label: 'Desktop alerts',
      values: () => [false, true],
      read: () => CONFIG.notifications.enabled === true,
      apply: (value) => { CONFIG.notifications.enabled = value; },
    },
    breaks: {
      label: 'Breaks',
      values: () => [false, true],
      read: () => CONFIG.breaks.enabled !== false,
      apply: (value) => { CONFIG.breaks.enabled = value; },
    },
    motion: {
      label: 'Motion',
      values: () => PANEL_MOTIONS,
      read: () => visualPrefs.motion,
      apply: (value) => { if (visualPrefs.motion !== value) setVisualPref('motion', value); },
    },
    humanPauses: {
      label: 'Natural pauses',
      values: () => [false, true],
      read: () => CONFIG.humanize.pauses !== false,
      apply: (value) => { if ((CONFIG.humanize.pauses !== false) !== value) setHumanPauses(value); },
    },
    mysteryBox: {
      label: 'Mystery Box',
      values: () => [false, true],
      read: () => CONFIG.mysteryBox.enabled !== false,
      apply: (value) => { CONFIG.mysteryBox.enabled = value; },
    },
    achievements: {
      label: 'Achievements',
      values: () => [false, true],
      read: () => CONFIG.achievements.enabled !== false,
      apply: (value) => { CONFIG.achievements.enabled = value; },
    },
    stickers: {
      label: 'Stickers',
      values: () => [false, true],
      read: () => CONFIG.stickers.enabled !== false,
      apply: (value) => { CONFIG.stickers.enabled = value; },
    },
  };

  const PRESETS = {
    warmup: {
      name: 'Warm-up',
      hint: 'Soft pace, one short block, no nitro, calm motion',
      values: {
        pace: 'soft',
        raceLimit: 25,
        timeLimit: 15,
        xpLimit: 0,
        dailyGoal: 0,
        goalStop: false,
        dailyRaceLimit: 0,
        dailyMinuteLimit: 30,
        useNitro: false,
        nitroStrategy: 'longest',
        challenges: true,
        notifications: false,
        breaks: true,
        motion: 'calm',
        humanPauses: true,
        mysteryBox: true,
        achievements: true,
        stickers: true,
      },
    },
    daily: {
      name: 'Daily',
      hint: 'Balanced pace, 25 races or 30 min, goal 10, nitro and full motion',
      values: {
        pace: 'balanced',
        raceLimit: 25,
        timeLimit: 30,
        xpLimit: 0,
        dailyGoal: 10,
        goalStop: false,
        dailyRaceLimit: 100,
        dailyMinuteLimit: 60,
        useNitro: true,
        nitroStrategy: 'longest',
        challenges: true,
        notifications: false,
        breaks: true,
        motion: 'full',
        humanPauses: true,
        mysteryBox: true,
        achievements: true,
        stickers: true,
      },
    },
    ranked: {
      name: 'Ranked',
      hint: 'Fast pace, 50 races or 60 min, goal 20, alerts on',
      values: {
        pace: 'fast',
        raceLimit: 50,
        timeLimit: 60,
        xpLimit: 0,
        dailyGoal: 20,
        goalStop: false,
        dailyRaceLimit: 100,
        dailyMinuteLimit: 90,
        useNitro: true,
        nitroStrategy: 'longest',
        challenges: true,
        notifications: true,
        breaks: true,
        motion: 'full',
        humanPauses: true,
        mysteryBox: true,
        achievements: true,
        stickers: true,
      },
    },
    marathon: {
      name: 'Marathon',
      hint: 'Long block, goal 25, 200 races or 2 h a day, standard motion',
      values: {
        pace: 'balanced',
        raceLimit: 100,
        timeLimit: 120,
        xpLimit: 0,
        dailyGoal: 25,
        goalStop: false,
        dailyRaceLimit: 200,
        dailyMinuteLimit: 120,
        useNitro: true,
        nitroStrategy: 'longest',
        challenges: true,
        notifications: true,
        breaks: true,
        motion: 'standard',
        humanPauses: true,
        mysteryBox: true,
        achievements: true,
        stickers: true,
      },
    },
    lowend: {
      name: 'Low-end',
      hint: 'Soft pace, light CPU: calm motion, no nitro, no alerts, no extras',
      values: {
        pace: 'soft',
        raceLimit: 25,
        timeLimit: 30,
        xpLimit: 0,
        dailyGoal: 0,
        goalStop: false,
        dailyRaceLimit: 0,
        dailyMinuteLimit: 30,
        useNitro: false,
        nitroStrategy: 'longest',
        challenges: true,
        notifications: false,
        breaks: false,
        motion: 'calm',
        humanPauses: true,
        mysteryBox: false,
        achievements: false,
        stickers: false,
      },
    },
  };

  function presetFeatureValues(key) {
    const feature = PRESET_FEATURES[key];
    if (!feature) return [];
    return typeof feature.values === 'function' ? feature.values() : feature.values;
  }

  // Returns a list of problems; an empty list means every preset maps to a
  // real setting and every value is one the real control can hold.
  function presetProblems() {
    const problems = [];
    for (const id of PRESET_ORDER) {
      const preset = PRESETS[id];
      if (!preset) {
        problems.push(`${id}: missing preset`);
        continue;
      }
      if (!preset.name) problems.push(`${id}: missing name`);
      for (const [key, value] of Object.entries(preset.values || {})) {
        if (!PRESET_FEATURES[key]) {
          problems.push(`${id}: unknown feature ${key}`);
          continue;
        }
        const allowed = presetFeatureValues(key);
        if (!allowed.includes(value)) {
          problems.push(`${id}: ${key}=${String(value)} is not a valid value`);
        }
      }
    }
    for (const id of Object.keys(PRESETS)) {
      if (!PRESET_ORDER.includes(id)) problems.push(`${id}: not in PRESET_ORDER`);
    }
    return problems;
  }

  function presetValueMatches(key, expected) {
    const feature = PRESET_FEATURES[key];
    if (!feature) return false;
    try {
      return feature.read() === expected;
    } catch {
      return false;
    }
  }

  // Which preset the current settings match, or 'custom' when they match none.
  function presetCurrentId() {
    for (const id of PRESET_ORDER) {
      const preset = PRESETS[id];
      if (!preset) continue;
      const keys = Object.keys(preset.values);
      if (keys.length && keys.every((key) => presetValueMatches(key, preset.values[key]))) return id;
    }
    return 'custom';
  }

  function applyPreset(id) {
    const preset = PRESETS[id];
    if (!preset) return false;
    const problems = presetProblems();
    if (problems.length) {
      log(`Preset ${id} skipped: ${problems[0]}.`);
      return false;
    }
    for (const [key, value] of Object.entries(preset.values)) {
      try {
        PRESET_FEATURES[key].apply(value);
      } catch { /* one control refused; the rest still apply */ }
    }
    savePrefs();
    if (typeof disk !== 'undefined' && disk && KEYS.preset) disk.set(KEYS.preset, id);
    if (typeof paintConfig === 'function') paintConfig();
    if (typeof paintPresets === 'function') paintPresets();
    if (typeof updatePanel === 'function') updatePanel();
    if (typeof requestGaragePaint === 'function') requestGaragePaint();
    try {
      if (typeof panel !== 'undefined' && panel && panel.refs && panel.refs.focusAnnounce) {
        setText(panel.refs.focusAnnounce, `Preset ${preset.name} applied.`);
      }
    } catch { /* live region is optional */ }
    log(`Preset: ${preset.name} applied (${Object.keys(preset.values).length} settings).`);
    return true;
  }

  function cyclePreset() {
    const current = presetCurrentId();
    const index = PRESET_ORDER.indexOf(current);
    const next = PRESET_ORDER[(index + 1) % PRESET_ORDER.length];
    applyPreset(next);
    return next;
  }

  function presetLabel(id) {
    const preset = PRESETS[id];
    return preset ? preset.name : 'Custom';
  }

  function presetForShortcut(code) {
    const match = /^Digit([1-5])$/.exec(String(code || ''));
    if (!match) return '';
    return PRESET_ORDER[Number(match[1]) - 1] || '';
  }

  function presetButtonsHtml() {
    return PRESET_ORDER.map((id, index) => {
      const preset = PRESETS[id];
      const pressed = false;
      const key = `Alt+Shift+${index + 1}`;
      return `<button class="preset" type="button" data-preset="${id}" aria-pressed="${pressed ? 'true' : 'false'}" aria-keyshortcuts="${key}" title="${preset.name}: ${preset.hint}. One click sets every value and saves it. Shortcut ${key}.">${preset.name}</button>`;
    }).join('');
  }

  function paintPresets() {
    const current = presetCurrentId();
    const containers = [];
    if (typeof panel !== 'undefined' && panel && panel.refs) {
      if (panel.refs.presets) containers.push(panel.refs.presets);
      if (panel.refs.presetCard) containers.push(panel.refs.presetCard);
    }
    for (const box of containers) {
      for (const button of box.querySelectorAll('[data-preset]')) {
        const id = button.dataset.preset;
        const active = id === current;
        const pressed = active ? 'true' : 'false';
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
        const preset = PRESETS[id];
        if (preset) setTitle(button, `${preset.name}: ${preset.hint}.${active ? ' Active preset.' : ' One click sets every value and saves it.'}`);
      }
    }
    try {
      const host = document.getElementById('nt-queue-panel');
      const root = host && host.shadowRoot;
      if (root) {
        for (const button of root.querySelectorAll('[data-preset]')) {
          const id = button.dataset.preset;
          const pressed = id === current ? 'true' : 'false';
          if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
        }
        const row = root.querySelector('[data-f="preset"]');
        if (row) setText(row, presetLabel(current));
      }
    } catch { /* the garage panel does not exist yet */ }
  }
