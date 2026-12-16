  // The Auto nitro switch reads CONFIG on every key. It also saves it to prefs
  // so a reload does not accidentally turn it back on.
  function setUseNitro(on, options = {}) {
    const next = on !== false;
    if (CONFIG.useNitro === next) return false;

    const saved = applyPersistedToggle(
      'Auto nitro', CONFIG.useNitro, next, (value) => { CONFIG.useNitro = value; },
      options.persist === false ? null : savePrefs, paintConfig);
    if (!saved) return false;
    paintConfig();
    log(next
      ? `Auto nitro: on (one word per race; strategy ${CONFIG.nitroStrategy}).`
      : 'Auto nitro: off.');
    return true;
  }

  function setNitroStrategy(value, options = {}) {
    const next = normalizeNitroStrategy(value);
    if (CONFIG.nitroStrategy === next) return false;

    nitroPreview = null;
    const saved = applyPersistedToggle(
      'Nitro strategy', CONFIG.nitroStrategy, next, (choice) => { CONFIG.nitroStrategy = choice; },
      options.persist === false ? null : savePrefs, paintConfig);
    if (!saved) return false;
    paintConfig();
    log(`Nitro strategy: ${next}.`);
    return true;
  }


  // Natural pauses: the word-start, hesitation and punctuation gaps the pacer
  // adds on top of the cadence. Off keeps the same target WPM with a flat
  // rhythm; the typing budget subtracts their average either way.
  function setHumanPauses(on, options = {}) {
    const next = on !== false;
    const previous = CONFIG.humanize.pauses !== false;
    if (previous === next) return false;

    const saved = applyPersistedToggle(
      'Natural pauses', previous, next, (value) => { CONFIG.humanize.pauses = value; },
      options.persist === false ? null : savePrefs, paintConfig);
    if (!saved) return false;
    if (typeof refreshPauseModel === 'function') refreshPauseModel();
    paintConfig();
    log(next
      ? 'Natural pauses: on (word, comma and thinking gaps).'
      : 'Natural pauses: off (flat cadence, same target WPM).');
    return true;
  }

  // The public names stay in this fragment: tests and callers read them here.
  // The bodies live in the layout and refresh fragments below.
  function createPanel() {
    return createPanelImpl();
  }

  function updatePanel(force = false) {
    return updatePanelImpl(force);
  }

  function parseNtUserXp(raw) {
    let root;
    try { root = JSON.parse(raw); } catch { return null; }

    const seen = new Set();
    const queue = [root];
    while (queue.length) {
      const value = queue.shift();
      if (!value) continue;
      if (typeof value === 'string') {
        if (!/^[\[{]/.test(value.trim())) continue;
        try { queue.push(JSON.parse(value)); } catch { /* was not JSON */ }
        continue;
      }
      if (typeof value !== 'object' || seen.has(value)) continue;
      seen.add(value);

      // Just a number or a numeric string. A boolean, a list or an empty object
      // becomes 0 with `Number` and would stop the search at the first node that has
      // one, leaving the season at 0 XP with real data below.
      const experience = value.experience;
      const xp = typeof experience === 'number' ? experience
        : (typeof experience === 'string' && experience.trim() !== '' ? Number(experience) : NaN);
      if (Number.isFinite(xp)) return Math.max(0, Math.round(xp));
      for (const child of Object.values(value)) {
        if (child && typeof child === 'object') queue.push(child);
        else if (typeof child === 'string' && /^[\[{]/.test(child.trim())) queue.push(child);
      }
    }
    return null;
  }

