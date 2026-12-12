
  /* ==========================================================================
   * 12. FLOATING PANEL
   * ========================================================================== */
  const PANEL_ID = 'nt-autotyper-panel';
  const panel = {
    root: null, refs: null, host: null, historySig: '', logSig: '', noticeSig: '',
    weekSig: '', chSig: '', seasonSig: '', seasonBaseSig: '',
    calSig: '', accSig: null, updateHealthAt: 0, mountedViews: new Set(['stats']),
  };

  function setText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  // Live figure titles were rewritten four times per second even when the text
  // was the same. The expando lives on the node, so a new panel starts without
  // a cache and does not inherit values from the previous one.
  function setTitle(el, text) {
    if (!el || el.__ntaTitle === text) return;
    el.__ntaTitle = text;
    el.title = text;
  }

  // Rows that appear and disappear are updated on every beat. Writing the same
  // display value invalidates style even when the value does not change, so only
  // write when it really changes.
  function setDisplay(el, show) {
    if (!el) return;
    const value = show ? 'flex' : 'none';
    if (el.style.display !== value) el.style.display = value;
  }

  function setColor(el, value) {
    if (el && el.style.color !== value) el.style.color = value;
  }

  function setGood(el, good) {
    if (!el) return;
    if (good === null) {
      if (el.dataset.good) delete el.dataset.good;
      return;
    }
    const value = good ? '1' : '0';
    if (el.dataset.good !== value) el.dataset.good = value;
  }

  // `hidden` and `data-warn` are repainted for the panel and the garage on every
  // beat with the value that comes out of the state. Comparing before writing
  // keeps the beat idle without touching the DOM.
  function setHidden(el, hide) {
    if (el && el.hidden !== hide) el.hidden = hide;
  }

  function setWarn(el, value) {
    if (el && el.dataset.warn !== value) el.dataset.warn = value;
  }

  /* --------------------------------------------------------------------------
   * Panel settings (⚙ button)
   * ------------------------------------------------------------------------ */
  // What the export JSON carries: profile, session limit, warnings and switches.
  // The version is included so the format can change later without guessing
  // which script produced the text.
  function configSnapshot() {
    return {
      app: 'nitro-wraith',
      version: 2,
      prefsSchema: PREFS_SCHEMA,
      paceProfile,
      visuals: { ...visualPrefs },
      raceLimit: session.raceLimit,
      xpLimit: session.xpLimit,
      timeLimit: session.timeLimit,
      activeHours: {
        on: session.activeOn === true,
        start: session.activeStart,
        end: session.activeEnd,
      },
      sound: sfxOn === true,
      breaks: CONFIG.breaks.enabled !== false,
      mysteryBox: CONFIG.mysteryBox.enabled !== false,
      stickers: CONFIG.stickers.enabled !== false,
      autoSticker: CONFIG.stickers.autoSticker === true,
      guard: CONFIG.guard.enabled !== false,
      backgroundFarm: CONFIG.queue.backgroundFarm === true,
      keepAlive: CONFIG.queue.keepAlive === true,
      afkRequireKeepAlive: CONFIG.queue.afkRequireKeepAlive === true,
      afkFreezeGuard: CONFIG.queue.afkFreezeGuard !== false,
      notifications: CONFIG.notifications.enabled === true,
      useNitro: CONFIG.useNitro !== false,
      nitroStrategy: normalizeNitroStrategy(CONFIG.nitroStrategy),
      customWpm: customWpm(),
      customAccuracy: customAccuracy(),
    };
  }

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

  function setConfigNote(text) {
    if (panel.refs && panel.refs.cfgNote) setText(panel.refs.cfgNote, text);
  }

  // The TUNE row that says which word Enter will skip. It does not invent a
  // target outside the race: without a lesson it shows a placeholder.
  function paintNitroPreview() {
    const node = panel.refs && panel.refs.nitroPreview;
    if (!node) return;

    if (session.nitroDone) {
      nitroPreview = null;
      setText(node, 'used');
      setGood(node, null);
      setTitle(node, 'Nitro target: the one nitro of this race was already spent.');
      return;
    }

    if (session.nitroTries >= 3) {
      nitroPreview = null;
      setText(node, 'blocked');
      setGood(node, false);
      setTitle(node, 'Nitro target: Auto nitro tried three times this race; it will wait for the next race.');
      return;
    }

    if (!nitroPreview) {
      setText(node, '—');
      setGood(node, null);
      setTitle(node, 'Nitro target: waiting for a race with a word of at least 4 letters that leaves enough lesson to pay it back.');
      return;
    }

    setText(node, `${nitroPreview.word} · ${nitroPreview.chars} ch`);
    setGood(node, CONFIG.useNitro ? true : null);
    setTitle(node, `${CONFIG.useNitro ? 'Auto nitro will press Enter on' : 'Auto nitro is off; Enter would skip'}`
      + ` "${nitroPreview.word}" (${nitroPreview.chars} characters).`
      + ` Strategy: ${CONFIG.nitroStrategy}.`
      + ' The saved time is paid back over the rest of the lesson, so WPM does not jump.');
  }

  function tuneFilterText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function setTuneSectionOpen(section, open) {
    if (!section) return;
    const value = open ? 'true' : 'false';
    if (section.dataset.open !== value) section.dataset.open = value;
    const button = section.querySelector('[data-tune-disclosure]');
    if (button && button.getAttribute('aria-expanded') !== value) {
      button.setAttribute('aria-expanded', value);
    }
  }

  // TUNE filter: a card stays if its text or its block title contains the query.
  // It does not erase settings or change values; it only hides what does not
  // match so you do not have to scan a long list. Sections with matches open
  // even if folded, and recover their state when the filter is cleared.
  function filterTune() {
    const input = panel.refs && panel.refs.tuneSearch;
    const cfg = panel.refs && panel.refs.cfg;
    if (!cfg) return;
    const query = tuneFilterText(input ? input.value : '');
    const cards = Array.from(cfg.querySelectorAll('.tune-sec .card'));
    let visible = 0;

    for (const card of cards) {
      const section = card.closest('.tune-sec');
      const title = section && section.querySelector('.tune-sec-h');
      const haystack = tuneFilterText(`${card.textContent} ${title ? title.textContent : ''}`);
      const show = !query || haystack.includes(query);
      if (card.hidden !== !show) card.hidden = !show;
      if (show) visible += 1;
    }

    for (const section of cfg.querySelectorAll('.tune-sec')) {
      const show = Array.from(section.querySelectorAll('.card')).some((card) => !card.hidden);
      if (section.hidden !== !show) section.hidden = !show;
      if (query && show) {
        if (section.dataset.searchReveal !== '1') {
          section.dataset.beforeSearchOpen = section.dataset.open || 'true';
          section.dataset.searchReveal = '1';
        }
        setTuneSectionOpen(section, true);
      } else if (!query && section.dataset.searchReveal === '1') {
        setTuneSectionOpen(section, section.dataset.beforeSearchOpen !== 'false');
        delete section.dataset.beforeSearchOpen;
        delete section.dataset.searchReveal;
      }
    }

    setText(panel.refs.tuneCount, query ? `${visible}/${cards.length}` : `${cards.length} settings`);
    if (panel.refs.tuneClear && panel.refs.tuneClear.hidden !== !query) panel.refs.tuneClear.hidden = !query;
    if (panel.refs.tuneEmpty) {
      const empty = Boolean(query && visible === 0);
      if (panel.refs.tuneEmpty.hidden !== !empty) panel.refs.tuneEmpty.hidden = !empty;
      if (empty) setText(panel.refs.tuneEmpty, `No setting matches “${input.value.trim()}”.`);
    }
  }

  function filterLog() {
    const input = panel.refs && panel.refs.logSearch;
    const view = panel.root && panel.root.querySelector('.v-log');
    if (!input || !view) return;
    const query = tuneFilterText(input.value);
    const items = Array.from(view.querySelectorAll('.log-item, .notice-item'));
    let visible = 0;
    for (const item of items) {
      const show = !query || tuneFilterText(item.textContent).includes(query);
      if (item.hidden !== !show) item.hidden = !show;
      if (show) visible += 1;
    }
    if (panel.refs.logClear && panel.refs.logClear.hidden !== !query) panel.refs.logClear.hidden = !query;
    setText(panel.refs.logCountFiltered, query ? `${visible}/${items.length}` : `${items.length} entries`);
    if (panel.refs.logEmpty) {
      const empty = Boolean(query && visible === 0);
      if (panel.refs.logEmpty.hidden !== !empty) panel.refs.logEmpty.hidden = !empty;
      if (empty) setText(panel.refs.logEmpty, `No log entry matches “${input.value.trim()}”.`);
    }
  }

  // Health center: a summary that says WHAT to review without forcing you to
  // read all of TUNE. It does not create a "healthy" state if calibration or
  // the update is missing.
  function paintHealthCenter() {
    if (!panel.refs || !panel.refs.healthSummary) return;
    const up = updateHealth();
    const freeze = refreshAfkFreezeStats();
    const keep = keepAliveInfo();
    const afk = afkHealthInfo();
    const account = accountStats
      ? `${accountStats.wpm || '?'} avg${accountStats.races ? ` · ${accountStats.races} races` : ''}`
      : calibratedRange ? `${calibratedRange.min}-${calibratedRange.max} wpm` : 'no data';
    const afkGate = !backgroundFarm()
      ? 'visible-only'
      : CONFIG.queue.afkRequireKeepAlive === true
        ? `strict · ${keep.label}`
        : `open · ${keep.label}`;
    const freezeText = freeze.count
      ? `${freeze.count}${freeze.lastAt ? ` · ${Math.max(0, Math.round((Date.now() - freeze.lastAt) / 60000))}m` : ''}`
      : 'none';

    setText(panel.refs.healthAccount, account);
    setText(panel.refs.healthAfk, afkGate);
    setText(panel.refs.healthUpdate, up.text);
    setText(panel.refs.healthFreeze, freezeText);

    const issues = [];
    if (!accountStats && !calibratedRange) issues.push('account');
    if (up.good === false) issues.push('update');
    if (backgroundFarm() && afk.state === 'blocked') issues.push('AFK');
    if (backgroundFarm() && CONFIG.queue.afkRequireKeepAlive === true && keep.label !== 'on') issues.push('keep-alive');
    const summary = issues.length ? `${issues.length} to review` : 'all clear';
    setText(panel.refs.healthSummary, summary);
    if (panel.refs.healthSummary.dataset.state !== (issues.length ? 'warn' : 'ok')) {
      panel.refs.healthSummary.dataset.state = issues.length ? 'warn' : 'ok';
    }
    const note = !accountStats && !calibratedRange
      ? 'First run: open the garage and let calibration read this account. AFK stays off until you enable it; the report has the full state.'
      : issues.length
        ? `Review: ${[...new Set(issues)].join(', ')}. The report includes the flight recorder and the exact AFK state.`
        : `Account ${account}; AFK ${afkGate}; update ${up.text}; freezes ${freezeText}.`;
    setText(panel.refs.healthNote, note);
    setTitle(panel.refs.healthNote, `${note} Copy report puts the full diagnostic on the clipboard.`);
  }

  function paintVisualControls() {
    if (!panel.refs || !panel.refs.rgbLab) return;
    if (panel.refs.rgbColorA) panel.refs.rgbColorA.value = visualPrefs.rgbColorA;
    if (panel.refs.rgbColorB) panel.refs.rgbColorB.value = visualPrefs.rgbColorB;
    if (panel.refs.rgbIntensity) panel.refs.rgbIntensity.value = String(visualPrefs.rgbIntensity);
    if (panel.refs.rgbRaceMode) panel.refs.rgbRaceMode.value = visualPrefs.rgbRaceMode;
    setText(panel.refs.rgbIntensityValue, `${visualPrefs.rgbIntensity}%`);
    for (const button of panel.refs.rgbLab.querySelectorAll('[data-rgb-speed]')) {
      const selected = Number(button.dataset.rgbSpeed) === visualPrefs.rgbSpeed;
      const pressed = selected ? 'true' : 'false';
      const active = selected ? '1' : '0';
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      if (button.dataset.active !== active) button.dataset.active = active;
    }

    // Motion level: same segmented control as the rhythm profile. The index moves
    // the slider; the text on each button is informational.
    const motionSeg = panel.refs.motionSeg;
    if (motionSeg) {
      const index = Math.max(0, PANEL_MOTIONS.indexOf(visualPrefs.motion));
      const value = String(index);
      if (motionSeg.dataset.index !== value) motionSeg.dataset.index = value;
      for (const button of motionSeg.querySelectorAll('[data-motion-btn]')) {
        const pressed = button.dataset.motionBtn === visualPrefs.motion ? 'true' : 'false';
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      }
    }

    // Screen: density, scale, contrast and race focus. The two selects and the two
    // switches share the same model as the RGB Lab.
    if (panel.refs.panelDensity) panel.refs.panelDensity.value = visualPrefs.density;
    if (panel.refs.panelScale) panel.refs.panelScale.value = String(visualPrefs.scale);
    if (panel.refs.cfg) {
      for (const button of panel.refs.cfg.querySelectorAll('[data-visual-toggle]')) {
        const on = button.dataset.visualToggle === 'highContrast'
          ? visualPrefs.highContrast === true
          : visualPrefs.raceFocus !== false;
        const value = on ? '1' : '0';
        if (button.dataset.on !== value) button.dataset.on = value;
        const checked = on ? 'true' : 'false';
        if (button.getAttribute('aria-checked') !== checked) button.setAttribute('aria-checked', checked);
      }
    }
  }

  function paintConfig() {
    if (!panel.refs || !panel.refs.cfg) return;

    paintVisualControls();
    // Rhythm profile: the three segment buttons and the slider that says which
    // control is active (the index, not the text: that is what moves the
    // spring-loaded CSS).
    for (const button of panel.refs.cfg.querySelectorAll('[data-pace]')) {
      const active = button.dataset.pace === paceProfile ? '1' : '0';
      if (button.dataset.active !== active) button.dataset.active = active;
    }
    if (panel.refs.seg) {
      const index = Math.max(0, PACE_ORDER.indexOf(paceProfile));
      if (panel.refs.seg.dataset.index !== String(index)) panel.refs.seg.dataset.index = String(index);
    }

    // Switches: the knob position (data-on) is what animates the ball; the text
    // next to it is informational. Sound joins the same bag even though it does
    // not live in CONFIG: it is another switch in the settings view.
    const toggles = {
      breaks: CONFIG.breaks.enabled !== false,
      mysteryBox: CONFIG.mysteryBox.enabled !== false,
      stickers: CONFIG.stickers.enabled !== false,
      autoSticker: CONFIG.stickers.autoSticker === true,
      guard: CONFIG.guard.enabled !== false,
      backgroundFarm: CONFIG.queue.backgroundFarm === true,
      keepAlive: CONFIG.queue.keepAlive === true,
      afkRequireKeepAlive: CONFIG.queue.afkRequireKeepAlive === true,
      afkFreezeGuard: CONFIG.queue.afkFreezeGuard !== false,
      notifications: CONFIG.notifications.enabled === true,
      useNitro: CONFIG.useNitro !== false,
      sound: sfxOn === true,
    };
    const keepAlive = keepAliveInfo();
    const notifications = notificationInfo();
    const afkHealth = afkHealthInfo();
    const afkHealthNode = panel.refs.cfg.querySelector('[data-field="afkHealth"]');
    if (afkHealthNode) {
      setText(afkHealthNode, afkHealth.text);
      if (afkHealthNode.dataset.state !== afkHealth.state) afkHealthNode.dataset.state = afkHealth.state;
      if (afkHealthNode.title !== afkHealth.title) afkHealthNode.title = afkHealth.title;
    }

    for (const button of panel.refs.cfg.querySelectorAll('[data-toggle]')) {
      const key = button.dataset.toggle;
      const on = toggles[key] !== false;
      const value = on ? '1' : '0';
      if (button.dataset.on !== value) button.dataset.on = value;
      const checked = on ? 'true' : 'false';
      if (button.getAttribute('aria-checked') !== checked) button.setAttribute('aria-checked', checked);

      const label = panel.refs.cfg.querySelector(`[data-sw-txt="${key}"]`);
      if (label) {
        // Keep-alive has real states (`ready`, `blocked`): the text cannot say "on"
        // while the audio is still suspended.
        const text = key === 'keepAlive'
          ? keepAlive.label
          : key === 'notifications' ? notifications.label : (on ? 'on' : 'off');
        setText(label, text);
        if (label.dataset.on !== value) label.dataset.on = value;
        if (label.dataset.state !== text) label.dataset.state = text;
      }
      if (key === 'keepAlive') {
        setTitle(button, keepAlive.title);
        if (button.dataset.state !== keepAlive.label) button.dataset.state = keepAlive.label;
        if (label) setTitle(label, keepAlive.title);
      }
      if (key === 'notifications') {
        setTitle(button, notifications.title);
        if (button.dataset.state !== notifications.label) button.dataset.state = notifications.label;
        if (label) setTitle(label, notifications.title);
      }
    }

    // Theme and range of the active profile, on the rhythm card and on the guard card.
    const tier = paceRange();
    const hasRange = Boolean(calibratedRange && tier.max > 0);
    setText(panel.refs.tuneCap, hasRange && Number.isFinite(CONFIG.wpm.hardCap) ? `≤ ${CONFIG.wpm.hardCap} wpm` : 'no cap');
    setText(panel.refs.tuneRange, hasRange ? `${tier.min}-${tier.max}` : '—');
    setText(panel.refs.infoCap, hasRange ? String(CONFIG.wpm.hardCap) : '—');
    paintHealthCenter();

    // Manual overrides are not pressed while the user is typing.
    const setNumberValue = (el, value) => {
      if (!el || (el.ownerDocument && el.ownerDocument.activeElement === el)) return;
      const next = Number(value) > 0 ? String(Math.round(Number(value))) : '';
      if (el.value !== next) el.value = next;
      const title = next
        ? `Manual override active: ${next}. Empty or 0 returns to automatic calibration.`
        : 'Empty/auto: calibration follows the account average, with the top stretching it at most 8% and only bounding the hard ceiling.';
      if (el.title !== title) el.title = title;
    };
    // The field shows the EFFECTIVE override, not the stored one: if the
    // account ceiling trims 196 to 128, the field cannot keep saying 196.
    const manualCeiling = clampManualTarget(
      Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 1),
      accountStats && accountStats.bestWpm
    );
    setNumberValue(panel.refs.customWpm, customWpm() ? manualCeiling && Math.min(customWpm(), manualCeiling) : 0);
    setNumberValue(panel.refs.customAcc, CONFIG.calibration.customAccuracy);
    // The field maximum follows the ceiling: with a 230 top the input cannot keep
    // saying the manual target is 119.
    if (panel.refs.customWpm) {
      const max = String(manualCeiling);
      if (panel.refs.customWpm.max !== max) panel.refs.customWpm.max = max;
      const asked = wpmInt(Number(CONFIG.calibration.customWpm)) || 0;
      setTitle(panel.refs.customWpm, asked > Number(max)
        ? `The manual ${asked} WPM is capped to ${max} by the ${wpmInt(CONFIG.wpm.hardCap)} WPM account ceiling. Empty or 0 returns to automatic calibration.`
        : `Manual WPM target, 15-${max}. Empty or 0 returns to automatic calibration (the account average stretched by at most 8% and bounded by its top).`);
    }

    if (panel.refs.nitroStrategy) {
      const strategy = normalizeNitroStrategy(CONFIG.nitroStrategy);
      if (panel.refs.nitroStrategy.value !== strategy) panel.refs.nitroStrategy.value = strategy;
      setTitle(panel.refs.nitroStrategy, `Nitro strategy: ${strategy}. longest fills the most characters; first spends it as soon as a word fits; last waits for the last word that fits. The saved time is paid back over the rest of the lesson.`);
    }

    paintPace();
    paintTheme();
    paintUpdateHealth();
    paintNitroPreview();
  }


  // Log view lists: the last closed sessions and the latest notices. They are
  // built node by node, not with innerHTML: anything in localStorage could have
  // written the content.
  /* --------------------------------------------------------------------------
   * Accuracy model delta
   * ------------------------------------------------------------------------ */
  const ACC_DELTA_KEY = 'autoTyperAccDeltas';
  let accDeltas = (() => {
    try {
      const raw = JSON.parse(disk.get(ACC_DELTA_KEY, '[]'));
      return Array.isArray(raw) ? raw.filter((n) => Number.isFinite(n)).slice(-20) : [];
    } catch { return []; }
  })();
  // Race already sampled for model Δ. The game emits several `update` events per
  // race; without this key only one filled the 20 samples.
  let accSampleKey = '';
  let accFieldWarned = false;
  // Only notify when the meta package has no clock: the field list is what lets
  // you confirm live that the game protocol changed.
  let serverWpmWarned = false;

  // Draw the last samples of model Δ as a mini-plot: zero is
  // the dotted line and the scale adapts to the greatest deviation, so that a
  // sample of 0.1 pts does not look like a mountain.
  function paintAccuracySpark() {
    if (!panel.refs || !panel.refs.accSpark) return;
    const spark = panel.refs.accSpark;
    const line = panel.refs.accSparkLine;
    const area = panel.refs.accSparkArea;
    const values = accDeltas.slice(-20);

    if (values.length < 2) {
      if (spark.dataset.empty !== '1') spark.dataset.empty = '1';
      if (line.getAttribute('points') !== '') line.setAttribute('points', '');
      if (area.getAttribute('d') !== '') area.setAttribute('d', '');
      const label = values.length
        ? `Accuracy model delta: one sample, ${signedPts(values[0])} pts.`
        : 'Accuracy model delta history: no samples yet.';
      if (spark.getAttribute('aria-label') !== label) spark.setAttribute('aria-label', label);
      return;
    }

    if (spark.dataset.empty !== '0') spark.dataset.empty = '0';
    const top = Math.max(1, ...values.map((value) => Math.abs(value)));
    const width = 100;
    const height = 24;
    const middle = height / 2;
    const points = values.map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = middle - (value / top) * (middle - 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const pointsAttr = points.join(' ');
    if (line.getAttribute('points') !== pointsAttr) line.setAttribute('points', pointsAttr);
    const areaAttr = `M0,${height} L${points.join(' L')} L${width},${height} Z`;
    if (area.getAttribute('d') !== areaAttr) area.setAttribute('d', areaAttr);
    const label = `Accuracy model delta history: ${values.map((value) => signedPts(value)).join(', ')} pts.`;
    if (spark.getAttribute('aria-label') !== label) spark.setAttribute('aria-label', label);
  }

  function paintAccuracyDelta() {
    const sig = accDeltas.join(',');
    if (panel.accSig === sig) return;
    panel.accSig = sig;
    paintAccuracySpark();
    if (!panel.refs || !panel.refs.calDelta) return;

    if (!accDeltas.length) {
      setText(panel.refs.calDelta, '—');
      setTitle(panel.refs.calDelta, 'No model Δ samples yet: the first race with a server result fills this row. Alt+Shift+C clears it.');
      return;
    }

    const avg = accDeltas.reduce((sum, n) => sum + n, 0) / accDeltas.length;
    const last = accDeltas.slice(-5).map((n) => `${n >= 0 ? '+' : ''}${Math.round(n)}`).join(' ');
    const range = accDeltas.length > 1 ? Math.max(...accDeltas) - Math.min(...accDeltas) : 0;
    setText(panel.refs.calDelta, `${avg >= 0 ? '+' : ''}${Math.round(avg)} pts · n=${accDeltas.length}`);

    // The tooltip carries what the row cannot fit: where the average comes from
    // and how it moves. That way a short streak is not mistaken for a trend.
    setTitle(panel.refs.calDelta, `Model Δ (ours − game): avg ${avg >= 0 ? '+' : ''}${Math.round(avg)} pts`
      + ` over ${accDeltas.length} race${accDeltas.length === 1 ? '' : 's'}`
      + ` · last ${last}`
      + `${accDeltas.length > 1 ? ` · range ${Math.round(range)}` : ''}`
      + ' · Alt+Shift+C clears the trend.');
  }

  // The trend accumulates between sessions on purpose, but after a change of
  // model (or account) old samples can mask a new regression:
  // Alt+Shift+C starts it from scratch without touching the race history.
  function resetAccuracyTrend(silent = false) {
    accDeltas = [];
    accSampleKey = '';
    try { disk.remove(ACC_DELTA_KEY); } catch { /* private mode */ }
    paintAccuracyDelta();
    if (!silent) log('Accuracy model delta cleared; the trend starts fresh.');
  }

  // ours = correct/total; game = what the game prints. A systematic difference
  // means the accuracy model is wrong, not the race.
  function noteAccuracyDelta(gameAcc, source = 'server', sampleKey = '') {
    if (sampleKey && sampleKey === accSampleKey) return;
    if (!Number.isFinite(gameAcc) || gameAcc <= 0 || gameAcc > 100) return;
    if (!session || !(session.correct > 0)) return;
    const ours = accuracyNow();
    if (!ours) return;
    if (sampleKey) accSampleKey = sampleKey;

    const delta = Math.round((ours - gameAcc) * 10) / 10;
    accDeltas.push(delta);
    if (accDeltas.length > 20) accDeltas.shift();
    try { disk.set(ACC_DELTA_KEY, JSON.stringify(accDeltas)); } catch { /* private mode */ }
    paintAccuracyDelta();
    log(`Accuracy model (${source}): ours ${accInt(ours)}% vs game ${accInt(gameAcc)}% -> ${delta >= 0 ? '+' : ''}${Math.round(delta)} pts.`);
  }

  // Test hook (inert in normal flow). The harness seeds
  // counters of a race and hooks the fake server without typing, to
  // try sampling model Δ by the same path as the game.
  window.__ntaDebug = window.__ntaDebug || {};
  // The asset bank calls the real loop, not a model of it. This hook is inert
  // unless a harness invokes it.
  window.__ntaDebug.raceOnce = () => raceOnce();
  window.__ntaDebug.seedRaceCounters = (patch = {}) => {
    for (const key of ['chars', 'errors', 'correct', 'nitroChars', 'nitroWords', 'startedAt']) {
      const value = Number(patch[key]);
      if (Number.isFinite(value)) session[key] = Math.max(0, value);
    }
  };
  window.__ntaDebug.watchRaceResults = () => watchRaceResults();
  // Daily Goal: The shortcut sets the same value as the garage line (one
  // single persistent key), and the garage paints it instantly.
  window.__ntaDebug.setRaceGoal = (value) => {
    const goal = goalWrite(value);
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return goal;
  };
  // For the garage test: mount or unmount the attachment and repaint, the same
  // as Alt+A, without depending on a live race. isArmed() reads armedAt.
  window.__ntaDebug.setArmed = (on) => {
    try {
      sessionStorage.setItem('ntQueue:armedAt', on ? JSON.stringify(Date.now()) : '0');
    } catch { /* blocked */ }
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return Boolean(on);
  };
  window.__ntaDebug.todayReset = () => { todayCache = null; return true; };
  window.__ntaDebug.versionNewer = (candidate, current) => versionNewer(candidate, current || VERSION);
  window.__ntaDebug.readCount = (key) => {
    const name = String(key || '');
    countReadCache.delete(name);
    return readCount(name);
  };
  window.__ntaDebug.accuracyTrend = () => ({
    n: accDeltas.length,
    avg: accDeltas.length ? accDeltas.reduce((sum, n) => sum + n, 0) / accDeltas.length : null,
    deltas: accDeltas.slice(),
  });
  window.__ntaDebug.noteAccuracyDelta = (gameAcc, key = '') =>
    noteAccuracyDelta(Number(gameAcc), 'harness', String(key || ''));
  window.__ntaDebug.resetAccuracy = () => { resetAccuracyTrend(true); return true; };
  window.__ntaDebug.diagnostic = () => diagnosticReport();
  window.__ntaDebug.accuracyTitle = () =>
    (panel.refs && panel.refs.calDelta ? panel.refs.calDelta.title : null);
  window.__ntaDebug.paceProfile = () => paceProfile;
  window.__ntaDebug.paceSignature = () => disk.get(`${KEYS.wpmSeries}:signature`, '');
  // The account card target (the row the user reported) is seeded so the
  // ceiling check sees it drop.
  // Seed a whole account read in a fixture: the same path a real fetch uses.
  window.__ntaDebug.setAccountRead = (wpm, top) => {
    // A fixture that installs a read also installs its target: clear the lock
    // so applyCalibration adopts the new account pair.
    session.paceTargetWpm = 0;
    session.paceLockAverage = 0;
    session.paceLockTop = 0;
    session.pageWpm = 0;
    session.pageTop = 0;
    const result = applyCalibration({
      wpm: Number(wpm), bestWpm: Number(top), accuracy: 97, source: 'debug', races: 0,
    });
    updatePanel(true);
    return result;
  };
  // Fixture hook: a fresh session adopts the next good read as its fixed
  // target. Production never clears the lock while a session runs.
  window.__ntaDebug.clearPaceLock = () => {
    session.paceTargetWpm = 0;
    session.paceStartWpm = 0;
    session.paceLockAverage = 0;
    session.paceLockTop = 0;
    session.pageWpm = 0;
    session.pageTop = 0;
    return true;
  };
  window.__ntaDebug.setAccountTarget = (wpm) => {
    // A fixture that pins the card target: seed the row if no read happened.
    if (!accountStats) accountStats = { wpm: 0, targetWpm: 0, source: 'debug' };
    if (!accountStats) return null;
    accountStats.targetWpm = Math.max(0, wpmInt(Number(wpm)) || 0);
    return accountStats.targetWpm;
  };
  window.__ntaDebug.setPaceProfile = (name) => setPaceProfile(String(name || ''), { persist: false });
  window.__ntaDebug.paceRangeFor = (wpm) => wpmRangeFor(wpm);
  window.__ntaDebug.autoPace = () => ({
    range: paceRange(),
    account: accountStats ? { ...accountStats } : null,
    calibrated: calibratedRange ? { ...calibratedRange } : null,
    accuracy: calibratedAccuracy ? { ...calibratedAccuracy } : null,
    custom: { wpm: customWpm(), accuracy: customAccuracy() },
  });
  window.__ntaDebug.setCustomWpm = (value) => setCustomWpm(value);
  // Set the series of targets for a reproducible photo: without this, the target
  // of each capture depends on the random position of the series.
  window.__ntaDebug.pinTarget = (wpm, accuracy) => {
    const targetWpm = clamp(Math.round(Number(wpm) || 0), CONFIG.wpm.min, CONFIG.wpm.max);
    const targetAcc = clamp(Math.round(Number(accuracy) || 0), CONFIG.accuracy.min, CONFIG.accuracy.max);
    pinRaceTarget(targetWpm, targetAcc);
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return { wpm: raceWpm(), accuracy: raceAccuracyGoal() };
  };
  window.__ntaDebug.clearPinTarget = () => {
    pinRaceTarget(null, null);
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return true;
  };
  // The two large numbers take their colour from the PROFILE series, which is
  // sorted when created: without fixing it, the same screenshot appears in
  // accent or amber depending on the profile in play. For screenshots only: it
  // does not write to disk, and clearProfileGoal restores the original strings
  // when the shot ends.
  let savedProfileGoal = null;
  window.__ntaDebug.pinProfileGoal = (wpm, accuracy) => {
    // A screenshot fixture, not a calibrated plan: pin the exact values the
    // baseline was captured with, whatever the account range is today.
    const goalWpm = clamp(Math.round(Number(wpm) || 0), 15, Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 1));
    const goalAcc = clamp(Math.round(Number(accuracy) || 0), 88, 98);
    if (!savedProfileGoal) {
      // The LIVE card compares against the session snapshot, so a screenshot
      // needs both pinned: the series the panel reads and the target the race
      // was opened with.
      savedProfileGoal = {
        wpm: profile.wpm,
        accuracy: profile.accuracy,
        sessionWpm: session.paceTargetWpm,
        sessionAccuracy: session.paceAccuracy,
      };
    }
    profile.wpm = Array(CONFIG.sessions).fill(goalWpm);
    profile.accuracy = Array(CONFIG.sessions).fill(goalAcc);
    session.paceTargetWpm = goalWpm;
    session.paceAccuracy = goalAcc;
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return { wpm: profile.targetWPM, accuracy: profile.accuracyGoal };
  };
  window.__ntaDebug.clearProfileGoal = () => {
    if (!savedProfileGoal) return false;
    profile.wpm = savedProfileGoal.wpm;
    profile.accuracy = savedProfileGoal.accuracy;
    session.paceTargetWpm = savedProfileGoal.sessionWpm;
    session.paceAccuracy = savedProfileGoal.sessionAccuracy;
    savedProfileGoal = null;
    if (window.__ntaDebug.paint) window.__ntaDebug.paint(true);
    return true;
  };
  window.__ntaDebug.setCustomAccuracy = (value) => setCustomAccuracy(value);
  window.__ntaDebug.paceCenter = (stats) => effectivePaceCenter(stats || {});
  // The raw profile and the fields the reader picks, so a bad number can be
  // traced to the exact field that produced it.
  window.__ntaDebug.parseStats = (text) => statsFromText(String(text || ''), 'debug');
  window.__ntaDebug.navigationGuard = () => ({
    frame: window !== window.top,
    path: location.pathname,
    pageFrames: document.querySelectorAll('iframe').length,
    pageRead: 'dom only',
    storedPair: session.pageName === ((readPersistedUser() || {}).username || '')
      ? [Number(session.pageWpm) || 0, Number(session.pageTop) || 0] : [0, 0],
  });
  window.__ntaDebug.accountDump = () => {
    let user = null;
    try {
      const raw = JSON.parse(persistRaw());
      user = raw && raw.user ? JSON.parse(raw.user) : null;
    } catch { /* unreadable profile */ }
    const picked = readPersistedUser();
    // Every candidate carries why it was used or refused, so a failed read can
    // be diagnosed from the console without seeing the page.
    const candidate = (key) => {
      const value = user[key];
      const number = Number(value);
      if (!/wpm|speed/i.test(key)) return { field: key, value, verdict: 'not a speed field; ignored' };
      if (!Number.isFinite(number)) return { field: key, value, verdict: 'not a number; ignored' };
      if (number < 15 || number > 400) return { field: key, value, verdict: 'outside 15-400; ignored' };
      if (picked && key === picked.avgKey) return { field: key, value, verdict: 'picked as the average' };
      if (picked && key === picked.topKey) return { field: key, value, verdict: 'picked as the top' };
      if (picked && picked.wpm && picked.bestWpm && picked.bestWpm <= picked.wpm) return { field: key, value, verdict: 'top is not above the average; no target' };
      return { field: key, value, verdict: 'valid but another field was picked' };
    };
    return {
      user,
      picked,
      stats: accountStats ? { ...accountStats } : null,
      read: {
        at: accountReadAt, source: accountReadSource,
        average: accountPaceAverage, top: accountPaceTop, ok: hasAccountRead(),
      },
      attempts: lastAccountAttempts.slice(),
      page: pageStatCandidates.slice(),
      pageAttempts: pageStatAttempts.slice(),
      api: lastApiDump ? { ...lastApiDump } : null,
      candidates: user
        ? Object.keys(user).filter((key) => /wpm|speed|acc|race/i.test(key)).map(candidate)
        : [],
      target: {
        painted: sessionTargetWpm(),
        band: calibratedRange ? { ...calibratedRange } : null,
        profileTarget: profile.targetWPM,
      },
      known: readKnownPace(),
      rejected: rejectedRead || readRejected(),
    };
  };
  // The pure ceiling and the one that results from a top, so that the harness checks the
  // formula without having to read a real account.
  window.__ntaDebug.ceilingFor = (top) => ceilingFor(top);
  window.__ntaDebug.applyCeiling = (top) => applyCeiling(top);
  window.__ntaDebug.topPaceTarget = (top, average) => topPaceTarget(top, average);
  window.__ntaDebug.accountIdentity = () => readAccountIdentity();
  window.__ntaDebug.calibrationAccount = () => disk.get(KEYS.calibrationAccount, '');
  window.__ntaDebug.ensureCalibrationAccount = () => ensureCalibrationAccount();
  window.__ntaDebug.needsAccountRead = () => calibrationNeedsAccountRead;
  window.__ntaDebug.fetchAccountStats = () => fetchAccountStats();
  window.__ntaDebug.stickerChance = () => CONFIG.stickers.chance;
  window.__ntaDebug.progressWpm = (progress) => progressWpm(progress);
  window.__ntaDebug.lastProgress = () => session.lastProgress || null;
  window.__ntaDebug.liveCompareCsv = () => {
    const pair = livePickPair();
    return pair ? liveCompareCsv(pair) : null;
  };

  // Nitro: the harness checks the word choice and the two paths of
  // key (handleKeyPress and the actual Enter) without a real stroke.
  window.__ntaDebug.nitroTarget = (content, from, strategy) =>
    nitroTarget(String(content || ''), Number(from), strategy);
  window.__ntaDebug.shouldUseNitro = (content, index) => shouldUseNitro(String(content || ''), Number(index));
  window.__ntaDebug.autoNitro = () => CONFIG.useNitro !== false;
  window.__ntaDebug.setAutoNitro = (on) => setUseNitro(Boolean(on));
  window.__ntaDebug.backgroundFarm = () => backgroundFarm();
  window.__ntaDebug.setBackgroundFarm = (on) => setBackgroundFarm(Boolean(on));
  window.__ntaDebug.keepAlive = () => keepAliveDebug();
  window.__ntaDebug.setKeepAlive = (on) => setKeepAlive(Boolean(on));
  window.__ntaDebug.afkRequireKeepAlive = () => CONFIG.queue.afkRequireKeepAlive === true;
  window.__ntaDebug.setAfkRequireKeepAlive = (on) => setAfkRequireKeepAlive(Boolean(on));
  window.__ntaDebug.afkKeepAliveConfirmed = () => afkKeepAliveConfirmed();
  window.__ntaDebug.hiddenBlocked = () => hiddenBlocked();
  window.__ntaDebug.afkHiddenBlocked = (hidden) => afkHiddenBlocked(hidden !== false);
  window.__ntaDebug.prefs = () => readPrefs();
  window.__ntaDebug.afkFreezeGuard = () => CONFIG.queue.afkFreezeGuard !== false;
  window.__ntaDebug.setAfkFreezeGuard = (on) => setAfkFreezeGuard(on !== false);
  window.__ntaDebug.afkGuardDecision = () => afkFreezeGuardDecision();
  window.__ntaDebug.afkFreeze = () => ({ ...afkFreezeStats });
  window.__ntaDebug.resetAfkFreeze = () => resetAfkFreezeStats();
  window.__ntaDebug.notifications = () => ({ ...notificationInfo(), enabled: CONFIG.notifications.enabled === true });
  window.__ntaDebug.setNotifications = (on) => setNotifications(Boolean(on));
  window.__ntaDebug.flight = (limit) => flightEvents(limit);
  window.__ntaDebug.clearFlight = () => clearFlight();
  window.__ntaDebug.noteFlight = (kind, detail) => { noteFlight(String(kind || 'event'), String(detail || '')); return true; };
  window.__ntaDebug.flushFlight = () => { saveFlightNow(); return flightRing.length; };
  window.__ntaDebug.noteDq = () => { noteDisqualification(); return { streak: session.dqStreak, count: session.dqCount }; };
  window.__ntaDebug.nitroStrategy = () => CONFIG.nitroStrategy;
  window.__ntaDebug.setNitroStrategy = (value) => setNitroStrategy(String(value || ''));
  window.__ntaDebug.useNitro = (app) => useNitro(app);
  window.__ntaDebug.pressNitroKey = () => pressNitroKey();
  window.__ntaDebug.nitroPreview = () => (nitroPreview ? { ...nitroPreview } : null);
  window.__ntaDebug.updateState = () => updateState();
  window.__ntaDebug.updateBusy = () => updateChecking;
  window.__ntaDebug.checkForUpdate = (force) => checkForUpdate(Boolean(force));
  window.__ntaDebug.autoUpdate = () => autoUpdateState();
  window.__ntaDebug.setAutoUpdate = (on) => setAutoUpdate(Boolean(on));
  window.__ntaDebug.armAutoUpdate = () => {
    autoUpdateBlockedUntil = 0;
    if (!autoUpdateArm) armAutoUpdate();
    return autoUpdateState();
  };
  window.__ntaDebug.tickAutoUpdate = (advanceMs = 0) => autoUpdateTick(Number(advanceMs) || 0);
  window.__ntaDebug.installAutoUpdateNow = () => installAutoUpdateNow();
  window.__ntaDebug.cancelAutoUpdate = () => cancelAutoUpdate('user');
  window.__ntaDebug.lastAutoUpdate = () => window.__ntaAutoUpdateLast || null;
  window.__ntaDebug.live = () => liveSituation();
  window.__ntaDebug.calibrationAuto = () => CONFIG.calibration.auto === true;
  window.__ntaDebug.calibrationHealth = () => ({
    calibrating,
    error: calibrationError,
    failures: calibrationFailures,
    retryIn: Math.max(0, calibrationRetryAt - Date.now()),
    raceMark: calibrationRaceMark,
  });
  window.__ntaDebug.muteAccountReload = (ms = 2000) => {
    accountReloadMutedUntil = Date.now() + Math.max(0, Number(ms) || 0);
    return accountReloadMutedUntil;
  };
  window.__ntaDebug.refreshCalibration = () => refreshCalibration();
  // The harness tests the refresh cooldown after a failure; the backoff lives
  // only in memory, so the harness clears it instead of waiting 2 or 15 minutes.
  window.__ntaDebug.clearCalibrationBackoff = () => {
    calibrationRetryAt = 0;
    calibrationFailures = 0;
    return true;
  };

  // The harness stops this copy without touching the keyboard: the guard must release the
  // record on the next heartbeat for the other copy to take over.
  window.__ntaDebug.stop = () => panic('debug stop');
  window.__ntaDebug.manualStop = () => panic('manual test stop', 0, true);
  window.__ntaDebug.runAuto = () => runAuto();
  window.__ntaDebug.autoRunning = () => Boolean(session.running);
  window.__ntaDebug.autoStartAllowed = () => autoStartAllowed();
  window.__ntaDebug.manualStopActive = () => manualStopActive();
  window.__ntaDebug.resume = () => resumeAuto();
  // The evidence that seeds history needs a real paint without depending on
  // the tab being visible or the 1.5 s cache.
  window.__ntaDebug.panelRefresh = () => {
    todayCache = null;
    todayCacheAt = 0;
    dayHistCache = null;
    dayHistCacheRaw = '';
    dayHistCacheAt = 0;
    updatePanel(true);
    return true;
  };

  // Panel refs map with one identity per node. The harness verifies that
  // two refs do not share an element and that a ref with a data-field points to its own;
  // This is how you hunt for a wide selector that steals the row of another card.
  window.__ntaDebug.refsAudit = () => {
    if (!panel.refs) return null;

    const ids = new Map();
    const out = {};
    let next = 0;

    for (const [key, el] of Object.entries(panel.refs)) {
      if (!el) {
        out[key] = { id: null, field: null };
        continue;
      }

      if (!ids.has(el)) ids.set(el, `n${++next}`);
      out[key] = {
        id: ids.get(el),
        field: typeof el.getAttribute === 'function' ? el.getAttribute('data-field') : null,
      };
    }

    return out;
  };

  // Pure context matrix: the harness checks precedence and text without touching
  // the engine or waiting for each state to happen.
  window.__ntaDebug.panelContextFor = (patch = {}) => derivePanelContext({
    now: Date.now(),
    ...patch,
  });

  // Status of the three limits and if any have already been reached. The harness uses it to
  // test the edges; in the normal flow no one calls him.
  window.__ntaDebug.session = () => ({
    races: session.races,
    xp: session.xp,
    gaps: session.gapSamples.length,
    nitroRaces: session.nitroRaces,
    nitroCharsTotal: session.nitroCharsTotal,
    dailyRaceLimit: session.dailyRaceLimit,
    dailyXpLimit: session.dailyXpLimit,
    dailyRaces: dailyCaps().races,
    dailyXp: dailyCaps().xp,
    dailyReached: dailyLimitReached(),
    activeOn: session.activeOn,
    activeStart: session.activeStart,
    activeEnd: session.activeEnd,
    activeOpen: activeWindow().open,
    activeNextAt: activeWindow().nextAt,
    tandaStartedAt: session.tandaStartedAt,
    raceLimit: session.raceLimit,
    timeLimit: session.timeLimit,
    xpLimit: session.xpLimit,
    reached: limitReached(),
    reason: capReason(),
    timeLeft: timeLimitLeft(),
    stopped: session.stopped,
    running: session.running,
    typing: session.typing,
    paused: session.paused,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    chars: session.chars,
    correct: session.correct,
    errors: session.errors,
    sentKeys: session.sentKeys,
    siteTargetCap: Number(session.siteTargetCap) || 0,
  });

  // Advance the race counters without waiting for races to arrive. It only
  // writes in memory: it does not save the day summary or history.
  window.__ntaDebug.patchSession = (patch = {}) => {
    for (const key of ['races', 'xp', 'tandaStartedAt', 'raceLimit', 'timeLimit', 'xpLimit', 'dailyRaceLimit', 'dailyXpLimit', 'activeOn', 'activeStart', 'activeEnd', 'nitroRaces', 'nitroCharsTotal', 'lastEndAt', 'sumRaces', 'sumWpm', 'sumTarget', 'sumAcc', 'carefulRaces', 'paceStartWpm', 'paceTargetWpm', 'paceAccuracy', 'siteDelayScale', 'pendingSiteDelayScale', 'siteTargetCap']) {
      const value = Number(patch[key]);
      if (Number.isFinite(value)) session[key] = Math.max(0, value);
    }
    // The harness can also seed the race clock and its samples.
    for (const key of ['startedAt', 'endedAt', 'chars', 'nitroChars', 'correct', 'errors', 'pos', 'total', 'startIndex', 'lastAcceptedAt']) {
      if (patch[key] === undefined) continue;
      const value = Number(patch[key]);
      if (Number.isFinite(value)) session[key] = Math.max(0, value);
    }
    if (patch.clockDone !== undefined) session.clockDone = Boolean(patch.clockDone);
    // Break state is part of the context the harness photographs: without being
    // able to clear it, a previous check leaves the next screenshot with the break
    // header and a different baseline per runner.
    if (patch.breakUntil !== undefined) {
      session.breakUntil = Math.max(0, Number(patch.breakUntil) || 0);
    }
    // The harness can also photograph the panel in racing state without
    // real typing; it does not touch any other part of the flow.
    if (patch.typing !== undefined) session.typing = Boolean(patch.typing);
    if (patch.stopped !== undefined) session.stopped = Boolean(patch.stopped);
    if (patch.closed !== undefined) session.closed = Boolean(patch.closed);
    if (Number.isFinite(Number(patch.raceWpmDrift))) session.raceWpmDrift = Number(patch.raceWpmDrift);
    if (Number.isFinite(Number(patch.raceAccDrift))) session.raceAccDrift = Number(patch.raceAccDrift);
    if (Array.isArray(patch.clockSamples)) {
      session.clockSamples = patch.clockSamples.map(Number).filter(Number.isFinite);
    }
    if (patch.lastHudWpm !== undefined) session.lastHudWpm = Math.max(0, Number(patch.lastHudWpm) || 0);
    // The nitro can also be seeded: the harness tests its choice and its two
    // key paths without waiting for a race to arrive.
    if (patch.trim !== undefined) session.trim = clamp(Number(patch.trim) || 1, 0.9, 1.1);
    if (patch.nitroDone !== undefined) session.nitroDone = Boolean(patch.nitroDone);
    if (patch.nitroTries !== undefined) session.nitroTries = Math.max(0, Number(patch.nitroTries) || 0);
    updatePanel();
  };

  // The harness draws the pace graph without waiting for a race: it empties the
  // samples and adds values in the same way as actual sampling.
  window.__ntaDebug.rhythmReset = () => rhythmReset();
  window.__ntaDebug.rhythmAdd = (value) => rhythmAdd(Number(value));

  // A run recorded by the normal path (recordRace) and the choice state between
  // copies. They test real XP and the guard without typing a real race.
  window.__ntaDebug.recordRace = () => recordRace();
  window.__ntaDebug.clearHistory = () => { clearHistory(); return true; };
  window.__ntaDebug.countRace = () => countRace();
  window.__ntaDebug.freshTanda = (reason) => startFreshTanda(String(reason || ''));
  window.__ntaDebug.tandaSummary = () => tandaSummary();
  // Each key in the real loop goes through noteKeystroke; the harness uses the
  // same path to test the clean streak without typing a race.
  window.__ntaDebug.keyStroke = (ok = true) => noteKeystroke(Boolean(ok));
  window.__ntaDebug.cleanStreak = () => ({
    now: session.cleanStreak,
    best: session.cleanBest,
    pulseAt: session.streakPulseAt,
  });
  window.__ntaDebug.missStreak = () => ({
    now: session.missStreak,
    worst: session.missWorst,
  });

  // The harness applies the official package in the same way as the game and reads
  // the contribution saved to check the correction of the average.
  window.__ntaDebug.serverWpm = (value, key = '') => applyServerWpm(Number(value), String(key || ''));
  // Closing of the race with a prize along the same path as the game event.
  window.__ntaDebug.applyRaceResult = (result = {}) => {
    applyRaceResult({ ...result }, 'debug');
    return raceHistory[raceHistory.length - 1] || null;
  };
  window.__ntaDebug.sessionTotals = () => {
    const avg = tandaAverages();
    return {
      sumRaces: session.sumRaces,
      sumWpm: Math.round(session.sumWpm * 100) / 100,
      sumAcc: Number(session.sumAcc) || 0,
      avg: avg ? Number(avg.wpm.toFixed(2)) : null,
      ledger: Array.isArray(session.sumWpmLedger)
        ? session.sumWpmLedger.map((item) => ({ ...item }))
        : [],
    };
  };
  // The harness verifies that the official redid the rhythm calibration from the
  // same base and that the slope survives the session photo.
  window.__ntaDebug.autocalibrate = (row = null) => {
    autocalibrate(row || raceHistory[raceHistory.length - 1] || null);
    return window.__ntaDebug.trimState();
  };
  window.__ntaDebug.trimState = () => {
    // The target the trim corrects against is the race target (with the day
    // curve), not the session center: it is the number the bot types this race at
    // and the official package is measured against.
    const target = raceWpm();
    return {
      trim: Math.round(session.trim * 10000) / 10000,
      at: session.trimAt,
      base: session.trimBase,
      applied: session.trimApplied,
      target,
      targetAt: session.trimTarget,
      min: Math.max(0.9, target / paceCap()),
    };
  };
  // The queue advances the series just as it closes: the harness reproduces that change of
  // goal before delivering the official package.
  window.__ntaDebug.advanceSessions = () => {
    advanceSessions();
    return window.__ntaDebug.trimState();
  };
  window.__ntaDebug.hudWpm = (force = true) => hudWpm(Boolean(force));
  window.__ntaDebug.hudStats = (force = true) => hudMetrics(Boolean(force));
  window.__ntaDebug.hudAccuracy = (force = true) => hudAccuracy(Boolean(force));
  window.__ntaDebug.hudForGuard = (typed = 60) => hudForGuard(Number(typed) || 0);
  window.__ntaDebug.siteResult = () => siteResultFromDom();
  window.__ntaDebug.applySiteResultToLast = (result) => {
    const row = raceHistory[raceHistory.length - 1];
    return applySiteResult(row, result, 'test');
  };
  window.__ntaDebug.raceState = () => {
    const state = findRaceState();
    return state ? {
      started: Boolean(state.started),
      startStamp: Number(state.startStamp) || 0,
      secs: Number(state.secs) || 0,
      raceStatus: state.raceStatus || '',
    } : null;
  };
  // Per-race acceptance: sent keys against the site's own typed count and the
  // measure the site printed. `allAccepted` is true only when the site counted
  // every key the engine sent.
  window.__ntaDebug.siteAcceptance = () => siteAcceptanceSnapshot();
  window.__ntaDebug.acceptanceWindow = () => acceptanceWindow();
  window.__ntaDebug.acceptanceLimit = () => {
    const best = acceptanceLimit();
    return best || {
      race: null,
      siteWpm: null,
      reason: raceHistory.length ? 'no race has sent and accepted keys with a site result yet' : 'no races recorded',
    };
  };
  window.__ntaDebug.lastComparison = () => {
    const row = raceHistory[raceHistory.length - 1];
    return row ? {
      race: row.raceNumber,
      target: row.plannedTarget ?? row.target,
      engine: row.engineWpm ?? row.modelWpm,
      site: row.siteWpm,
      accuracy: row.siteAccuracy,
      source: row.siteSource,
    } : null;
  };
  // Race server connection notice: the harness checks the
  // detector and the exit (garage) without waiting for a connection to drop.
  window.__ntaDebug.connectionText = (text) => looksLikeConnectionError(String(text || ''));
  window.__ntaDebug.connectionError = () => ({ seen: connErrorSeenAt, exit: lastConnExitAt });
  window.__ntaDebug.connectionExit = () => {
    lastConnExitAt = 0;
    return abandonRaceForConnectionError();
  };
  // The clean-streak penalty is tested without touching the network: the
  // harness injects the warning and checks that no button is pressed and that the
  // wait is saved.
  window.__ntaDebug.recoverDq = () => recoverFromDqModal();
  window.__ntaDebug.terminalBanText = (text) => looksTerminalBan(String(text || ''));
  window.__ntaDebug.terminalBan = (text) => handleTerminalBan(String(text || ''));
  window.__ntaDebug.terminalActive = () => terminalBanActive();
  window.__ntaDebug.resetTerminalBan = () => {
    terminalBanNoted = false;
    return true;
  };
  window.__ntaDebug.siteBlock = () => siteBlockedUntil();
  window.__ntaDebug.clearSiteBlock = () => {
    disk.remove(DQ_BLOCK_UNTIL);
    disk.remove(DQ_BLOCK_STAGE);
    disk.remove(DQ_BLOCK_CHECKED_AT);
    session.breakUntil = 0;
    saveCounters();
    return true;
  };
  window.__ntaDebug.perf = () => ({ ...perfCounters });
  // Measured startup: how long does the IIFE take from its first instruction to
  // the end of boot(), and how many times the CSS and HTML of the panel were armed.
  // In the garage both counters have to remain at zero.
  window.__ntaDebug.boot = () => ({
    startedAt: BOOT_STARTED_AT,
    readyAt: BOOT_READY_AT,
    ms: BOOT_READY_AT ? Math.round(BOOT_READY_AT - BOOT_STARTED_AT) : null,
    cssBuilds: perfCounters.panelCssBuilds,
    htmlBuilds: perfCounters.panelHtmlBuilds,
  });
  window.__ntaDebug.paintEveryMs = () => panelPaintEveryMs();
  window.__ntaDebug.typing = () => Boolean(session.typing);
  // Pure cadence sample: how long the engine takes per key at a given target.
  // Raising the ceiling only changes the panel number if the cadence never gets
  // there, so the harness measures the engine, not the label. It also exposes the
  // current race target and the drift band that can be avoided, so the harness
  // can check that two races are not the same screenshot.
  window.__ntaDebug.raceTarget = () => ({
    wpm: raceWpm(),
    planned: plannedRaceWpm(),
    band: wpmRangeFor(sessionTargetWpm()),
    curve: dayCurveAt(),
    accuracy: raceAccuracyGoal(),
    accuracyBand: { min: CONFIG.accuracy.min, max: CONFIG.accuracy.max },
    sessionWpm: sessionTargetWpm(),
    sessionAccuracy: sessionTargetAccuracy(),
    race: Number(session.races) + 1,
    ramp: sessionRampWpm(),
    rampFrom: sessionPaceStart(),
    rampRaces: CONFIG.calibration.rampRaces,
    // The race row prints planned + drift; report the same integer the panel
    // shows so the two values cannot disagree by one rounding step.
    drift: raceWpm() - plannedRaceWpm(),
    accDrift: Number(session.raceAccDrift) || 0,
  });
  window.__ntaDebug.raceWpmFor = (base, drift) => raceWpmAt(base, drift);
  window.__ntaDebug.paceRampFor = (start, target, race, races) => paceRampTarget(start, target, race, races);
  window.__ntaDebug.accuracyBandFor = (value, history) => accuracyBandFor(value, history);
  // Rhythm with deviation cut to the calibrated band: the harness checks the
  // trim with the floor and ceiling without depending on the actual time.
  window.__ntaDebug.raceWpmInBand = (planned, drift) => raceWpmInBand(Number(planned), Number(drift) || 0);
  // Calendar: diurnal curve. `at` explicit so that the harness can
  // ask for an hour without touching the machine clock.
  window.__ntaDebug.calendar = (at = Date.now()) => ({ curve: dayCurveAt(at) });
  window.__ntaDebug.dayCurve = (hour) => dayCurve(hour);
  window.__ntaDebug.localDayKey = (at) => localDayKey(at);
  window.__ntaDebug.rollRaceDrift = () => rollRaceDrift();
  window.__ntaDebug.paceSample = (target, keys = 2000) => {
    const text = 'the quick brown fox jumps over the lazy dog and then some more words to type ';
    const count = Math.max(2, Math.round(Number(keys) || 2000));
    const wpm = Number(target) > 0 ? Number(target) : sessionTargetWpm();
    // Trim and careful mode are session state, not model state: the sample is
    // taken with both neutralized to measure engine cadence, not what the session
    // asks for today.
    const savedTrim = session.trim;
    const savedCareful = session.carefulRaces;
    const savedSpread = session.nitroSpread;
    const savedFatigue = fatigueAt;
    let total = 0;
    session.trim = 1;
    session.carefulRaces = 0;
    // Nitro debt and fatigue are not the model either: they add fixed milliseconds
    // per key, and a fixed cost weighs more the faster the pace (measured: 3% at
    // 196 WPM, 1% at 110). Measuring the engine means measuring without them.
    session.nitroSpread = 0;
    fatigueAt = 0;
    try {
      for (let i = 1; i < count; i++) total += nextDelay(text, i % (text.length - 1), wpm);
    } finally {
      session.trim = savedTrim;
      session.carefulRaces = savedCareful;
      session.nitroSpread = savedSpread;
      fatigueAt = savedFatigue;
    }
    const msPerChar = total / (count - 1);
    // The game counts accepted characters over the whole race, so an error
    // costs its extra keystroke plus the correction pause. Discounting the raw
    // cadence by the mistake rate alone leaves the correction out and reads the
    // pace high, especially outside the 98-99% band. This is the same budget
    // `baseDelay` uses, measured on the sample cadence.
    const accuracy = clamp(raceAccuracyGoal(), 50, 100);
    const acceptedMsPerChar = acceptedMsForTyping(
      msPerChar,
      accuracy,
      average(CONFIG.humanize.correctionMs)
    );
    return {
      target: wpm,
      keys: count,
      msPerChar: Number(msPerChar.toFixed(2)),
      accuracy,
      rawWpm: Number((60000 / (msPerChar * 5)).toFixed(1)),
      wpm: Number((60000 / (acceptedMsPerChar * 5)).toFixed(1)),
    };
  };
  // A full race of the same rollError path the engine uses. The harness reads
  // the realized accuracy instead of trusting the session label.
  window.__ntaDebug.accuracyTrial = (goal, chars = 2000, trials = 4) => {
    const count = clamp(Math.round(Number(chars) || 2000), 10, 20000);
    const runs = clamp(Math.round(Number(trials) || 4), 1, 20);
    const savedPin = pinnedRaceTarget;
    pinnedRaceTarget = null;
    const saved = {
      paceAccuracy: session.paceAccuracy,
      raceAccDrift: session.raceAccDrift,
      raceAccPhase: session.raceAccPhase,
      chars: session.chars,
      total: session.total,
      errors: session.errors,
      errorBudget: session.errorBudget,
      lastErrorAt: session.lastErrorAt,
    };
    const text = 'x'.repeat(count);
    const requested = clamp(
      Number.isFinite(Number(goal)) ? Number(goal) : 97,
      CONFIG.accuracy.min,
      CONFIG.accuracy.max
    );
    let errors = 0;
    try {
      for (let run = 0; run < runs; run++) {
        session.paceAccuracy = requested;
        session.raceAccDrift = 0;
        session.raceAccPhase = 0;
        session.total = count;
        session.chars = 0;
        session.errors = 0;
        session.errorBudget = 0;
        session.lastErrorAt = 0;
        for (let i = 0; i < count; i++) {
          session.chars = i;
          if (rollError(text)) errors++;
        }
      }
    } finally {
      session.paceAccuracy = saved.paceAccuracy;
      session.raceAccDrift = saved.raceAccDrift;
      session.raceAccPhase = saved.raceAccPhase;
      session.chars = saved.chars;
      session.total = saved.total;
      session.errors = saved.errors;
      session.errorBudget = saved.errorBudget;
      session.lastErrorAt = saved.lastErrorAt;
      pinnedRaceTarget = savedPin;
    }
    const typed = count * runs;
    return {
      goal: Math.round(requested * 10) / 10,
      realized: Math.round((100 * (1 - errors / typed)) * 100) / 100,
      errors,
      typed,
      trials: runs,
    };
  };
  // Pure test of the governor without touching the real race: save and restore
  // the three counters used by paceCapWait. The clock is optional so that the
  // harness can go through an entire race without waiting in real time.
  window.__ntaDebug.paceCapWaitFor = (startedAt, chars, nitroChars = 0, now = Date.now()) => {
    // The harness tests the governor itself. Calling paceCapWait() here would
    // return the policy skip (target under the ceiling) and hide a hold that
    // the pure governor still computes.
    const typed = Math.max(0, (Number(chars) || 0) - (Number(nitroChars) || 0));
    return paceGovernorAt(Number(startedAt) || 0, typed,
                          Number(now) || Date.now()).wait;
  };
  // The pure core, without effects: returns withholding and debt without cutting.
  window.__ntaDebug.paceGovernorFor = (startedAt, typed, now) =>
    paceGovernorAt(Number(startedAt) || 0, Number(typed) || 0, Number(now) || Date.now());
  // Ceiling constants, so that the harness does not repeat the magic numbers.
  window.__ntaDebug.wpmCeiling = () => ({
    cap: CONFIG.wpm.hardCap,
    dqGuardMs: CONFIG.dqGuardMs,
    maxHold: paceGovernorAt(1, 1, 1).maxHold,
    msPerChar: 60000 / ((CONFIG.wpm.hardCap - 1) * 5),
  });
  window.__ntaDebug.startup = () => ({
    nodes: panel.host && panel.host.shadowRoot
      ? panel.host.shadowRoot.querySelectorAll('*').length
      : 0,
    createdNodes: perfCounters.panelNodes,
    views: panel.host && panel.host.shadowRoot
      ? panel.host.shadowRoot.querySelectorAll('.view').length
      : 0,
    storageReads: perfCounters.storageReads,
    storageKeys: perfCounters.storageKeys,
    at: Date.now(),
  });
  window.__ntaDebug.hydrateAllViews = () => {
    for (const name of ['tune', 'log', 'info']) hydrateView(name);
    return window.__ntaDebug.startup();
  };
  window.__ntaDebug.perfReset = () => {
    for (const key of Object.keys(perfCounters)) perfCounters[key] = 0;
    if (window.__ntaResetStorage) window.__ntaResetStorage();
    return { ...perfCounters };
  };
  window.__ntaDebug.paint = (force = false) => {
    updatePanel(Boolean(force));
    return { ...perfCounters };
  };
  // Live reading and formula of the recent rhythm: the harness checks the number and
  // the race prompt is silent without waiting to type an entire race.
  const liveSamples = (samples = []) => (Array.isArray(samples) ? samples : [])
    .map((item) => ({
      at: Number(item && item.at),
      typed: Number(item && item.typed),
      errors: Number(item && item.errors),
    }))
    .filter((item) => Number.isFinite(item.at) && Number.isFinite(item.typed));
  // The 4 Hz tick, for the harness: it must prefer the site exactly like the
  // full repaint does.
  window.__ntaDebug.tickLive = () => {
    updateLiveReadout();
    return true;
  };
  window.__ntaDebug.liveReadout = () => {
    const measured = session.chars > 0;
    const acceptedAt = Number(session.lastAcceptedAt) || 0;
    const age = acceptedAt ? Math.max(0, Date.now() - acceptedAt) : null;
    const recent = liveRecentNow();
    return {
      wpm: measured ? wpmNow() : 0,
      accuracy: measured ? accuracyNow() : 100,
      pace: recent ? recent.pace : null,
      recentAccuracy: recent ? recent.accuracy : null,
      age,
      stale: Boolean(session.typing && !session.endedAt && age !== null && age > 2500),
      typed: Math.max(0, session.chars - session.nitroChars),
    };
  };
  window.__ntaDebug.liveRecentFrom = (samples = []) => liveRecentFrom(liveSamples(samples));
  // The harness seeds the short window to check the painted number without
  // waiting six seconds of real typing.
  window.__ntaDebug.seedLiveRecent = (samples = []) => {
    liveRecentKey = `${session.startedAt}:${session.endedAt}`;
    liveRecentSamples = liveSamples(samples);
  };
  window.__ntaDebug.calibrateClock = () => calibrateRaceClock(
    Date.now(), hudWpm(), Math.max(0, session.chars - session.nitroChars),
  );
  window.__ntaDebug.clock = () => ({
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    done: session.clockDone,
    samples: Array.isArray(session.clockSamples) ? session.clockSamples.slice() : [],
    wpm: wpmNow(),
    hud: Number(session.lastHudWpm) || null,
  });

  // The harness seeds history without typing ten races: it checks the card
  // (time, place, XP, WPM) through the same render the panel uses. Gaps between
  // races: the harness seeds them and measures them on the same path as the game
  // (noteRaceStart), without waiting for two real races.
  window.__ntaDebug.seedGaps = (list = []) => {
    session.gapSamples = (Array.isArray(list) ? list : [])
      .map((ms) => Number(ms))
      .filter((ms) => Number.isFinite(ms) && ms > 0 && ms <= GAP_MAX_MS)
      .slice(-GAP_SAMPLES);
    if (panel.refs) updatePanel();
    return session.gapSamples.length;
  };
  window.__ntaDebug.gaps = () => session.gapSamples.slice();
  window.__ntaDebug.noteRaceStart = (at) => noteRaceStart(Number(at) || Date.now());
  window.__ntaDebug.daily = () => dailyCaps();
  window.__ntaDebug.setDailyCounts = (races, xp) => {
    dailyCountsOverride = {
      races: Math.max(0, Number(races) || 0),
      xp: Math.max(0, Number(xp) || 0),
    };
    updatePanel();
    return dailyCaps();
  };
  window.__ntaDebug.clearDailyCounts = () => {
    dailyCountsOverride = null;
    updatePanel();
  };
  // Without header data the row cannot create an average.
  window.__ntaDebug.parseLiveCsv = (text) => parseLiveCsv(String(text || ''));
  window.__ntaDebug.parseLiveJson = (text) => parseLiveJson(String(text || ''));
  window.__ntaDebug.active = () => activeWindow();
  window.__ntaDebug.activeAt = (start, end, hour, minute = 0, dayOffset = 0) => {
    const at = new Date();
    at.setDate(at.getDate() + dayOffset);
    at.setHours(hour, minute, 0, 0);
    return activeWindowAt({ on: true, start, end }, at.getTime());
  };
  window.__ntaDebug.activeGateAt = (start, end, hour, minute = 0, dayOffset = 0) => {
    const at = new Date();
    at.setDate(at.getDate() + dayOffset);
    at.setHours(hour, minute, 0, 0);
    return gateFromActiveWindow(activeWindowAt({ on: true, start, end }, at.getTime()));
  };
  window.__ntaDebug.seedHistory = (rows = []) => {
    raceHistory = (Array.isArray(rows) ? rows : [])
      .filter((item) => item && Number.isFinite(item.wpm) && Number.isFinite(item.acc))
      .slice(-CONFIG.historySize)
      .map((item) => ({ ...item, at: Number.isFinite(item.at) ? item.at : Date.now() }));
    try { localStorage.setItem(KEYS.history, JSON.stringify(raceHistory)); } catch { /* blocked */ }
    if (panel.refs) {
      panel.historySig = '';
      // Seeding is not closing a race: the result flash does not go off
      // for a photo of the harness.
      panel.resultSig = undefined;
      panel.resultCount = undefined;
      renderHistory();
    }
    return raceHistory.length;
  };
  window.__ntaDebug.seedTandaLog = (rows = []) => {
    tandaLog = (Array.isArray(rows) ? rows : [])
      .filter((item) => item && Number.isFinite(item.at) && Number.isFinite(item.races))
      .slice(-CONFIG.tandaLogSize);
    return tandaLog.length;
  };
  window.__ntaDebug.seedLivePasses = (rows = []) => {
    livePasses = (Array.isArray(rows) ? rows : [])
      .filter((item) => item && item.at)
      .slice(-10);
    return livePasses.length;
  };
  // Read-only view for the account-switch check: the persisted keys are only
  // half of the isolation rule, the in-memory copies must clear too.
  window.__ntaDebug.accountState = () => ({
    history: raceHistory.length,
    tanda: tandaLog.length,
    passes: livePasses.length,
    paceStart: session.paceStartWpm,
    paceTarget: session.paceTargetWpm,
    paceAccuracy: session.paceAccuracy,
  });
  // A Season snapshot can be read, parsed and repainted without opening Season:
  // the harness passes a test DOM and checks the same path as the website.
  window.__ntaDebug.season = () => seasonRead();
  window.__ntaDebug.parseSeason = (root) => parseSeasonPage(root || document);
  window.__ntaDebug.paintSeason = () => {
    panel.seasonSig = '';
    paintSeason(true);
    return seasonRead();
  };
  // The harness forces the repainting of the race panel to check the
  // bridge of the Mystery Box without waiting for the beat.
  window.__ntaDebug.paintPanel = () => {
    updatePanel();
  };
  window.__ntaDebug.captureSeason = () => captureSeasonPage();
  window.__ntaDebug.seasonRefresh = (force = true) => seasonRefreshFromUser(Boolean(force));
  window.__ntaDebug.seasonUserXp = () => seasonUserXp();
  window.__ntaDebug.seasonPace = () => seasonPace(seasonRead());
  window.__ntaDebug.seasonAlerts = () => seasonAlertText(seasonRead());
  window.__ntaDebug.seasonXpPerRace = () => seasonXpPerRace();

  window.__ntaDebug.tabLease = () => tabLeaseInfo();
  window.__ntaDebug.typingLock = () => ({
    supported: typingLocksAvailable(),
    held: typingLockHeld,
  });
  window.__ntaDebug.acquireTypingLock = (options = {}) => acquireTypingLock(options);
  window.__ntaDebug.claimTabLease = (reason = '', force = false) =>
    claimTabLease(String(reason || ''), Boolean(force));
  window.__ntaDebug.claimTabLeaseAtomic = (reason = '', force = false) =>
    claimTabLeaseAtomic(String(reason || ''), Boolean(force));
  window.__ntaDebug.tabAction = (reason, action) => runTabAction(reason, action);
  window.__ntaDebug.dropTabLease = () => releaseTabLease(true);
  // The choice of copy, on a lying record: the harness checks
  // that with six copies the turn does not change only when the record is cut.
  window.__ntaDebug.electInstance = (key, id, since, staleMs) => electInstance(key, id, since, staleMs);
  // Normal release (without force), for the bench: check that a tab releases the
  // lease even if the other copy wrote it.
  window.__ntaDebug.releaseLease = () => releaseTabLease();
  // The copy that does not paint the panel (createPanel reuses the existing one)
  // keeps its own warning ring; the harness reads the real source, not just the
  // DOM of the first copy's panel.
  window.__ntaDebug.notices = () => noticeRing.map((item) => item.text);
  // The visual harness seeds a fixed ring: previous tests leave warnings
  // from other tabs that are not part of the photo being compared.
  window.__ntaDebug.freezeNotices = (on) => {
    noticesFrozen = Boolean(on);
    return noticesFrozen;
  };
  window.__ntaDebug.seedNotices = (rows) => {
    noticeRing.length = 0;
    for (const row of Array.isArray(rows) ? rows.slice(-NOTICE_RING) : []) {
      noticeRing.push({ at: Number(row && row.at) || Date.now(), text: String((row && row.text) || '') });
    }
    // Same length and same mark as the previous ring: without invalidating the
    // signature, paintLogLists is rebuilt from current data and leaves the old DOM
    // in the screenshot.
    if (panel) panel.noticeSig = '';
    return noticeRing.length;
  };
  window.__ntaDebug.role = () => {
    const standby = standbyActive();
    let frame = null;
    try {
      if (window.top !== window) frame = window.top.__ntaFrame || null;
    } catch { frame = null; }
    return {
      id: guardId,
      primary: primaryRole && tabPrimary,
      local: primaryRole,
      peers: peerCount,
      standby,
      tab: tabLeaseInfo(),
      typingLock: typingLockHeld,
      typing: session.typing,
      frame: frame ? { standby: frame.standby, typing: frame.typing } : null,
    };
  };

  /* --------------------------------------------------------------------------
   * Daily Challenges: progreso real
   * ------------------------------------------------------------------------ */
  let chCache = [];
  let chAllCache = [];
  let chReadAt = 0;
  let chResetAt = 0;
  let chKnown = new Set();
  let chDone = new Set();
  let chStamp = -1;

  // One notice per challenge, only once. The first reading of each definition
  // only seeds the state: opening the page with a challenge already done does
  // not generate warnings.
  function noteChallengeState(list) {
    const stamp = chResetAt || 0;
    if (stamp !== chStamp) {
      chStamp = stamp;
      chKnown = new Set();
      chDone = new Set();
    }
    let completed = false;
    for (const item of list) {
      const done = item.goal > 0 && item.progress >= item.goal;
      if (!chKnown.has(item.key)) {
        chKnown.add(item.key);
        if (done) chDone.add(item.key);
        continue;
      }
      if (done && !chDone.has(item.key)) {
        chDone.add(item.key);
        // Reading is forced to see what another window just wrote; the challenge key
        // prevents counting it twice in the same day.
        todayCache = null;
        const day = todayRead();
        if (!Array.isArray(day.chKeys) || !day.chKeys.includes(item.key)) {
          todayBump({ chKey: item.key, at: Date.now() });
        }
        log(`Daily Challenge complete: ${item.title} (${item.goal}/${item.goal}).`);
        completed = true;
      }
    }
    return completed;
  }

  function challengeEntries(active, progress, types) {
    return active.map((challenge) => {
      const entry = progress.find((item) => item && item.challengeID === challenge.challengeID);
      let short = String(challenge.type || 'challenge');
      let title = `Challenge ${challenge.type}`;
      if (types && types[challenge.type]) {
        const [template, field] = types[challenge.type];
        if (typeof field === 'string' && field) short = field;
        if (typeof template === 'string') {
          title = template
            .replace(/\$\{goal\}/g, String(challenge.goal ?? '?'))
            .replace(/\$\{field\}/g, `${field}${Number(challenge.goal) === 1 ? '' : 's'}`);
        }
      }
      return {
        key: String(challenge.challengeID ?? `${challenge.type}:${challenge.goal}`),
        short,
        title,
        progress: Number(entry && entry.progress) || 0,
        goal: Number(challenge.goal) || 0,
      };
    });
  }

  function readChallengeProgress() {
    if (Date.now() - chReadAt < 5000) return chCache;
    chReadAt = Date.now();

    let user = null;
    try {
      const raw = JSON.parse(persistRaw());
      if (raw && raw.user) user = JSON.parse(raw.user);
    } catch { user = null; }

    const progress = user && Array.isArray(user.challenges) ? user.challenges : [];
    // The garage paints the definitions on the parent window; the race is an
    // iframe and `window.NTGLOBALS` may be missing there. Both look at each other's
    // windows (same origin) before running out of titles or goals.
    const windows = [window];
    try {
      if (window.top && window.top !== window) windows.push(window.top);
    } catch { /* cross-origin */ }
    let defs = [];
    let types = null;
    for (const win of windows) {
      try {
        const globals = win.NTGLOBALS;
        if (!defs.length && globals && Array.isArray(globals.CHALLENGES) && globals.CHALLENGES.length) {
          defs = globals.CHALLENGES;
        }
        if (!types && globals && globals.CHALLENGE_TYPES) types = globals.CHALLENGE_TYPES;
      } catch { /* cross-origin */ }
    }
    const now = Math.floor(Date.now() / 1000);

    if (defs.length) {
      const active = defs.filter((challenge) => challenge && Number(challenge.expiration) > now);
      chResetAt = active.reduce((min, challenge) => {
        const at = Number(challenge.expiration) * 1000;
        return at > 0 && (!min || at < min) ? at : min;
      }, 0);
      chAllCache = challengeEntries(active, progress, types);
      chCache = chAllCache.slice(0, 3);
      if (noteChallengeState(chCache)) schedulePanelRefresh();
      return chCache;
    }

    chResetAt = 0;
    chAllCache = progress.map((item, index) => {
      const at = Number(item.expiration) * 1000;
      if (at > 0 && (!chResetAt || at < chResetAt)) chResetAt = at;
      return {
        key: String(item.challengeID ?? `c${index}`),
        short: String(item.type || 'challenge'),
        title: `Challenge ${item.challengeID ?? '?'}`,
        progress: Number(item.progress) || 0,
        goal: Number(item.goal) || 0,
      };
    });
    chCache = chAllCache.slice(0, 3);
    if (noteChallengeState(chCache)) schedulePanelRefresh();
    return chCache;
  }

  function invalidateChallengeProgress() {
    chReadAt = 0;
    clearPersistRaw();
  }

  function challengeProgressAll() {
    readChallengeProgress();
    return chAllCache;
  }

  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.challengeProgress = () => readChallengeProgress();
  window.__ntaDebug.challengeProgressAll = () => challengeProgressAll();
  window.__ntaDebug.challengeReset = () => chResetAt;
  window.__ntaDebug.refreshChallenges = () => {
    invalidateChallengeProgress();
    return readChallengeProgress();
  };

  function paintChallengeList() {
    if (!panel.refs || !panel.refs.chList) return;

    const list = readChallengeProgress();
    const sig = JSON.stringify(list);
    if (panel.chSig === sig) return;
    panel.chSig = sig;

    panel.refs.chList.textContent = '';
    const done = list.filter((item) => item.goal > 0 && item.progress >= item.goal).length;
    setText(panel.refs.chCount, list.length ? `${done}/${list.length}` : 'no data');
    if (panel.refs.chCount) {
      const resetMin = chResetAt > Date.now() ? Math.ceil((chResetAt - Date.now()) / 60000) : 0;
      const resetLeft = resetMin >= 60 ? `${Math.round(resetMin / 60)} h` : (resetMin > 0 ? `${resetMin} min` : '');
      setTitle(panel.refs.chCount, list.length
        ? `${done} of ${list.length} Daily Challenges complete.${resetLeft ? ` Resets in ${resetLeft} (00:00 ET).` : ''}`
        : '');
    }

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'log-empty';
      empty.textContent = 'no challenge data yet';
      panel.refs.chList.appendChild(empty);
      filterLog();
      return;
    }

    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'log-item';
      const label = document.createElement('span');
      label.textContent = item.title;
      const value = document.createElement('b');
      value.textContent = item.goal
        ? `${Math.min(item.progress, item.goal)}/${item.goal}`
        : String(item.progress);
      row.append(label, value);
      panel.refs.chList.appendChild(row);
    }
    filterLog();
  }

  function paintLogLists() {
    const prevSig = `${tandaLog.length}:${tandaLog.length ? tandaLog[tandaLog.length - 1].at : 0}`;
    if (panel.refs.closedList && panel.logSig !== prevSig) {
      panel.logSig = prevSig;
      const recent = tandaLog.slice(-4).reverse();
      panel.refs.closedList.textContent = '';

      if (!recent.length) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'no closed sessions yet';
        panel.refs.closedList.appendChild(empty);
      } else {
        for (const item of recent) {
          const row = document.createElement('div');
          row.className = 'log-item';

          const at = document.createElement('i');
          at.textContent = clockText(item.at) || '—';

          const mid = document.createElement('span');
          const bits = [`${item.races} race${item.races === 1 ? '' : 's'}`];
          if (item.dq) bits.push(`${item.dq} DQ`);
          bits.push(item.reason === 'manual stop' ? 'manual' : (item.reason || 'closed'));
          mid.textContent = bits.join(' · ');
          mid.title = `${item.races} races closed · by ${item.reason || 'hand'}${item.dq ? ` · ${item.dq} DQ` : ''}`;

          const dev = Number.isFinite(item.wpm) && item.target > 0
            ? ((item.wpm - item.target) / item.target) * 100
            : null;
          const val = document.createElement('b');
          val.textContent = Number.isFinite(item.wpm)
            ? `${wpmInt(item.wpm)}${dev === null ? '' : ` ${dev >= 0 ? '+' : ''}${Math.round(dev)}%`}`
            : '—';
          if (dev !== null) val.dataset.good = Math.abs(dev) <= 2 ? '1' : '0';

          row.append(at, mid, val);
          panel.refs.closedList.appendChild(row);
        }
      }

      setText(panel.refs.logCount, tandaLog.length ? `${tandaLog.length} in the log` : 'empty');
    }

    // History of the week: one row per day, newest to oldest. The signature
    // includes everything in the row: if completed challenges change without the
    // races changing, the card still has to be repainted.
    const week = dayHistoryRead();
    const weekSig = week.map((day) => `${day.date}:${day.races}:${day.dq}:${day.boxes}`
      + `:${day.chKeys ? day.chKeys.length : 0}:${day.xp}:${Math.round(day.sumWpm)}`).join('|');
    if (panel.refs.weekList && panel.weekSig !== weekSig) {
      panel.weekSig = weekSig;
      panel.refs.weekList.textContent = '';

      if (!week.length) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'no days recorded yet';
        panel.refs.weekList.appendChild(empty);
      } else {
        for (const day of [...week].reverse()) {
          const row = document.createElement('div');
          row.className = 'log-item';

          const at = document.createElement('i');
          at.textContent = day.date.slice(5);

          const bits = [`${day.races} race${day.races === 1 ? '' : 's'}`];
          if (day.xp) bits.push(`${Number(day.xp).toLocaleString()} XP`);
          if (day.dq) bits.push(`${day.dq} DQ`);
          if (day.boxes) bits.push(`${day.boxes} box${day.boxes === 1 ? '' : 'es'}`);
          if (day.chKeys && day.chKeys.length) {
            bits.push(`${day.chKeys.length} challenge${day.chKeys.length === 1 ? '' : 's'}`);
          }

          const mid = document.createElement('span');
          mid.textContent = bits.join(' · ');

          const avg = day.races > 0 ? day.sumWpm / day.races : null;
          const target = day.races > 0 ? day.sumTarget / day.races : 0;
          mid.title = avg === null
            ? `${day.date}: no measured races`
            : `${day.date}: ${bits.join(', ')} · ${wpmInt(avg)} WPM against ${wpmInt(target)}`;

          const val = document.createElement('b');
          val.textContent = avg === null ? '—' : String(wpmInt(avg));
          if (avg !== null && target > 0) {
            val.dataset.good = Math.abs((avg - target) / target) <= 0.02 ? '1' : '0';
          }

          row.append(at, mid, val);
          panel.refs.weekList.appendChild(row);
        }
      }

      const total = week.reduce((sum, day) => sum + day.races, 0);
      const xpTotal = week.reduce((sum, day) => sum + (day.xp || 0), 0);
      setText(panel.refs.weekTotal, total
        ? `${total} races${xpTotal ? ` · ${xpTotal.toLocaleString()} XP` : ''}`
        : 'empty');
    }

    const noticeSig = `${noticeRing.length}:${noticeRing.length ? noticeRing[noticeRing.length - 1].at : 0}`;
    if (panel.refs.noticeList && panel.noticeSig !== noticeSig) {
      panel.noticeSig = noticeSig;
      const recent = noticeRing.slice(-5).reverse();
      panel.refs.noticeList.textContent = '';

      if (!recent.length) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'nothing to report yet';
        panel.refs.noticeList.appendChild(empty);
      } else {
        for (const item of recent) {
          const row = document.createElement('div');
          row.className = 'notice-item';

          const at = document.createElement('i');
          at.textContent = clockText(item.at) || '—';
          const text = document.createElement('span');
          text.textContent = item.text;
          text.title = item.text;

          row.append(at, text);
          panel.refs.noticeList.appendChild(row);
        }
      }
    }
    filterLog();
  }

  // A changing number gets a short scale pulse, and only when the integer part
  // changes: otherwise the live WPM would flash on every tick.
  function flashValue(el, text) {
    if (!el) return;

    const bucket = String(Math.round(parseFloat(text)));
    if (el.dataset.bucket === bucket) {
      setText(el, text);
      return;
    }

    const had = el.dataset.bucket !== undefined && el.textContent !== '—';
    el.dataset.bucket = bucket;
    setText(el, text);
    if (!had) return;

    // Restarting the animation by reading offsetWidth forces a synchronous layout
    // during the race. The bump can start on the next frame: it looks the same and
    // does not block the thread sending keys.
    el.classList.remove('bump');
    if (typeof requestAnimationFrame === 'function') {
      if (el.__ntaBumpFrame) cancelAnimationFrame(el.__ntaBumpFrame);
      el.__ntaBumpFrame = requestAnimationFrame(() => {
        el.__ntaBumpFrame = 0;
        if (el.isConnected) el.classList.add('bump');
      });
    } else {
      el.classList.add('bump');
    }
  }

  // One-time pulse: removes the class and puts it back on the next frame so the
  // animation restarts without forcing a synchronous layout during the race. CSS
  // decides whether the motion level lets it run; the class only marks the fact.
  function pulseOnce(el, className) {
    if (!el) return;
    if (!el.__ntaPulseCleanup) {
      el.__ntaPulseCleanup = true;
      el.addEventListener('animationend', (event) => {
        if (event.target !== el) return;
        el.classList.remove('nt-pulse', 'nt-flash');
      });
    }
    el.classList.remove(className);
    if (typeof requestAnimationFrame === 'function') {
      if (el.__ntaPulseFrame) cancelAnimationFrame(el.__ntaPulseFrame);
      el.__ntaPulseFrame = requestAnimationFrame(() => {
        el.__ntaPulseFrame = 0;
        if (el.isConnected) el.classList.add(className);
      });
    } else {
      el.classList.add(className);
    }
  }

  // Export: to the clipboard and the text box at the same time. If the clipboard
  // is blocked (permission, unfocused document), the text stays selected so you
  // can copy it by hand.
  function exportConfig() {
    const text = JSON.stringify(configSnapshot(), null, 1);
    const box = panel.refs && panel.refs.cfgText;

    if (box) {
      box.value = text;
      try {
        box.select();
      } catch { /* selection unavailable */ }
    }

    const manual = () => setConfigNote('Clipboard blocked: the config is in the box, copy it by hand.');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => setConfigNote('Config copied to the clipboard.'))
          .catch(manual);
      } else {
        manual();
      }
    } catch {
      manual();
    }
    log('Config exported: pace, limit, sound and the switches.');
  }

  function importConfig() {
    const box = panel.refs && panel.refs.cfgText;
    const raw = box ? box.value.trim() : '';
    if (!raw) return setConfigNote('Paste a config in the box first.');

    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      return setConfigNote('That is not valid JSON.');
    }
    if (!data || typeof data !== 'object') return setConfigNote('That is not a config object.');

    const done = [];

    // A config exported before 7.13.0 brings paceProfile: "normal"; it is read
    // as balanced instead of rejecting the entire import.
    const importedPace = data.paceProfile === 'normal' ? 'balanced' : data.paceProfile;
    if (typeof importedPace === 'string' && PACE_PROFILES[importedPace]) {
      setPaceProfile(importedPace);
      done.push(`pace ${importedPace}`);
    }

    if (data.visuals && typeof data.visuals === 'object') {
      visualPrefs = normalizeVisualPrefs(data.visuals);
      saveVisualPrefs();
      done.push('visuals applied');
    }

    if (data.customWpm !== undefined) {
      setCustomWpm(data.customWpm, { persist: false });
      done.push(customWpm() ? `custom wpm ${customWpm()}` : 'custom wpm auto');
    }
    if (data.customAccuracy !== undefined) {
      setCustomAccuracy(data.customAccuracy, { persist: false });
      done.push(customAccuracy() ? `custom acc ${customAccuracy()}%` : 'custom acc auto');
    }

    if (Number.isFinite(Number(data.raceLimit))) {
      setRaceLimit(clamp(Math.round(Number(data.raceLimit)), 0, 500));
      done.push(session.raceLimit ? `limit ${session.raceLimit}` : 'limit free');
    }

    if (Number.isFinite(Number(data.timeLimit))) {
      setTimeLimit(clamp(Math.round(Number(data.timeLimit)), 0, 1440));
      done.push(session.timeLimit ? `time limit ${limitMinutesText(session.timeLimit)}` : 'time limit free');
    }

    if (Number.isFinite(Number(data.xpLimit))) {
      setXpLimit(clamp(Math.round(Number(data.xpLimit)), 0, 1000000));
      done.push(session.xpLimit ? `xp limit ${limitXpText(session.xpLimit)}` : 'xp limit free');
    }

    if (data.activeHours && typeof data.activeHours === 'object') {
      const hours = data.activeHours;
      if (Number.isFinite(Number(hours.start))) {
        setActiveHour('start', clamp(Math.round(Number(hours.start)), 0, 23), true);
      }
      if (Number.isFinite(Number(hours.end))) {
        setActiveHour('end', clamp(Math.round(Number(hours.end)), 0, 23), true);
      }
      if (typeof hours.on === 'boolean') setActiveOn(hours.on, true);
      done.push(session.activeOn ? `hours ${padHour(session.activeStart)}–${padHour(session.activeEnd)}` : 'hours off');
    }

    for (const key of ['breaks', 'mysteryBox', 'stickers', 'guard']) {
      if (typeof data[key] === 'boolean' && CONFIG[key]) {
        CONFIG[key].enabled = data[key];
        done.push(`${key} ${data[key] ? 'on' : 'off'}`);
      }
    }

    if (typeof data.backgroundFarm === 'boolean') {
      setBackgroundFarm(data.backgroundFarm, { persist: false });
      done.push(`AFK farming ${data.backgroundFarm ? 'on' : 'off'}`);
    }

    if (typeof data.keepAlive === 'boolean') {
      setKeepAlive(data.keepAlive, { persist: false });
      done.push(`AFK keep-alive ${data.keepAlive ? 'on' : 'off'}`);
    }

    if (typeof data.afkRequireKeepAlive === 'boolean') {
      setAfkRequireKeepAlive(data.afkRequireKeepAlive, { persist: false });
      done.push(`AFK interlock ${data.afkRequireKeepAlive ? 'on' : 'off'}`);
    }

    if (typeof data.afkFreezeGuard === 'boolean') {
      setAfkFreezeGuard(data.afkFreezeGuard, { persist: false });
      done.push(`AFK guard ${data.afkFreezeGuard ? 'on' : 'off'}`);
    }

    if (typeof data.notifications === 'boolean') {
      // An import should not trigger a permission prompt: it is applied only if the
      // browser already granted it; otherwise it stays off.
      if (data.notifications === false) {
        if (CONFIG.notifications.enabled) setNotifications(false);
        done.push('notifications off');
      } else if (notificationSupported() && Notification.permission === 'granted') {
        setNotifications(true);
        done.push('notifications on');
      } else {
        done.push('notifications need permission');
      }
    }

    if (typeof data.useNitro === 'boolean') {
      setUseNitro(data.useNitro, { persist: false });
      done.push(`auto nitro ${data.useNitro ? 'on' : 'off'}`);
    }

    if (typeof data.nitroStrategy === 'string'
      && setNitroStrategy(data.nitroStrategy, { persist: false })) {
      done.push(`nitro strategy ${CONFIG.nitroStrategy}`);
    }

    if (typeof data.sound === 'boolean') {
      setSfx(data.sound, true);
      done.push(`sound ${data.sound ? 'on' : 'off'}`);
    }

    savePrefs();
    paintConfig();

    if (!done.length) return setConfigNote('Nothing in there this script understands.');
    setConfigNote(`Applied: ${done.join(' · ')}.`);
    log(`Config imported: ${done.join(', ')}.`);
  }

  // Diagnostic report: everything needed to understand what is happening
  // without opening the console or reconstructing it from memory. It includes
  // the latest notices and their times, which are lost when the panel only paints
  // the last one.
  function siteAcceptanceSnapshot() {
    const row = raceHistory[raceHistory.length - 1] || null;
    const progress = session.lastProgress || {};
    const typed = Number(progress.typed);
    const skipped = Number(progress.skipped) || 0;
    const siteTyped = Number.isFinite(typed) ? Math.max(0, typed - skipped) : null;
    const sent = Number(row && row.sentKeys);
    return {
      race: row ? row.raceNumber : null,
      target: row ? Number(row.plannedTarget ?? row.target) : Number(raceWpm()),
      engineWpm: row ? Number(row.engineWpm ?? row.modelWpm) : Math.round(wpmNow() * 10) / 10,
      siteWpm: row ? Number(row.siteWpm) : Number(session.lastHudWpm) || null,
      siteAccuracy: row ? Number(row.siteAccuracy) : Number(session.lastHudAccuracy) || null,
      siteSource: row ? row.siteSource : 'live',
      sentKeys: Number.isFinite(sent) ? sent : Number(session.sentKeys) || null,
      siteTyped,
      droppedKeys: Number.isFinite(sent) && siteTyped !== null ? Math.max(0, sent - siteTyped) : null,
      allAccepted: Number.isFinite(sent) && siteTyped !== null ? siteTyped >= sent : null,
      peakSiteWpm: Number(session.peakSiteWpm) || null,
      siteClockOffsetMs: Number(session.siteClockOffsetMs) || 0,
    };
  }

  function diagnosticReport() {
    const tier = paceRange();
    const day = todayRead();
    const readJson = (key) => {
      try {
        return JSON.parse(disk.get(key, 'null'));
      } catch {
        return null;
      }
    };

    const queueNotice = readJson('ntQueue:notice');
    const stuck = readJson(STUCK_STATE);
    const boxNext = Number(disk.get(BOX_STATE_NEXT, '0')) || 0;
    const boxLast = Number(disk.get(BOX_STATE_LAST, '0')) || 0;
    const averages = tandaAverages();
    const closed = readJson(KEYS.tandaLog);
    const eta = etaRemaining();
    const previous = Array.isArray(closed) && closed.length ? closed[closed.length - 1] : null;
    const update = updateState();

    return {
      app: 'nitro-wraith',
      version: VERSION,
      channel: CHANNEL,
      at: new Date().toISOString(),
      page: location.pathname,
      mode: MODE,
      profile: { name: paceProfile, min: tier.min, max: tier.max, hardCap: CONFIG.wpm.hardCap },
      calibration: {
        target: calibratedRange ? `${calibratedRange.min}-${calibratedRange.max} WPM` : null,
        accuracy: calibratedAccuracy ? `${calibratedAccuracy.min}-${calibratedAccuracy.max}%` : null,
        at: calibrationStamp() ? new Date(calibrationStamp()).toISOString() : null,
        manual: { wpm: customWpm() || null, accuracy: customAccuracy() || null },
        account: accountStats
          ? {
            wpm: accountStats.wpm || null,
            target: accountStats.targetWpm || null,
            recent: accountStats.currentWpm || null,
            lifetime: accountStats.lifetimeWpm || null,
            accuracy: accountStats.accuracy || null,
            races: accountStats.races || null,
            source: accountStats.source || null,
            recovery: accountStats.recovery || null,
          }
          : null,
        lifetime: accountStats && accountStats.lifetime
          ? {
            wpm: accountStats.lifetime.wpm,
            months: accountStats.lifetime.rows,
            pages: accountStats.lifetime.pages,
            cached: accountStats.lifetime.cached === true,
            stale: accountStats.lifetime.stale === true,
            at: accountStats.lifetime.at ? new Date(accountStats.lifetime.at).toISOString() : null,
          }
          : null,
      },
      site: {
        ...siteAcceptanceSnapshot(),
        fastestAccepted: acceptanceLimit(),
        window: acceptanceWindow(),
        delayScale: Math.round((Number(session.siteDelayScale) || 1) * 1000) / 1000,
        pendingDelayScale: Math.round((Number(session.pendingSiteDelayScale) || 0) * 1000) / 1000,
      },
      target: {
        wpm: sessionTargetWpm(),
        accuracyGoal: accInt(sessionTargetAccuracy()),
        sample: `${profile.wpmSession}/${profile.wpm.length}`,
      },
      typing: {
        live: Number(wpmNow().toFixed(1)),
        accuracy: accInt(accuracyNow()),
        chars: session.chars,
        pos: session.pos,
        total: session.total,
        // Biggest governor cut in the current race: if large, the report shows why a
        // race was slowed without opening the log.
        capHoldMs: Math.round(session.capMaxWait || 0),
        // Debt the NO cut covers: if it exceeds capHoldMs, the governor can no longer
        // hold the ceiling. Zero in a normal race.
        capDebtMs: Math.round(Math.max(0, (session.capDebt || 0) - (session.capMaxWait || 0))),
      },
      flags: {
        paused: session.paused,
        stopped: session.stopped,
        typing: session.typing,
        stopAfterRace: session.stopAfterRace,
        primary: primaryRole,
        copies: peerCount,
        tab: tabLeaseInfo(),
        typingLock: typingLockHeld ? 'held' : (typingLocksAvailable() ? 'free' : 'unsupported'),
        typingRescue: typingRescueUntil > Date.now() ? 'active' : 'off',
        live: liveSituation(),
      },
      switches: {
        breaks: CONFIG.breaks.enabled !== false,
        mysteryBox: CONFIG.mysteryBox.enabled !== false,
        stickers: CONFIG.stickers.enabled !== false,
        autoSticker: CONFIG.stickers.autoSticker === true,
        guard: CONFIG.guard.enabled !== false,
        useNitro: CONFIG.useNitro !== false,
        nitroStrategy: CONFIG.nitroStrategy,
        backgroundFarm: CONFIG.queue.backgroundFarm === true,
        afkRequireKeepAlive: CONFIG.queue.afkRequireKeepAlive === true,
        afkFreezeGuard: CONFIG.queue.afkFreezeGuard !== false,
        notifications: CONFIG.notifications.enabled === true,
        notificationPermission: notificationSupported() ? Notification.permission : 'unsupported',
        sound: sfxOn === true,
      },
      afk: {
        keepAlive: keepAliveInfo().label,
        freeze: (() => {
          const stats = refreshAfkFreezeStats();
          return {
            count: stats.count,
            lastAt: stats.lastAt ? new Date(stats.lastAt).toISOString() : null,
            lastMinutes: stats.lastAt ? Math.round((Date.now() - stats.lastAt) / 60000) : null,
            lastDurationMs: stats.lastDurationMs,
            totalMs: stats.totalMs,
          };
        })(),
      },
      nitro: nitroPreview
        ? { index: nitroPreview.index, word: nitroPreview.word, chars: nitroPreview.chars }
        : null,
      update: update
        ? {
          checkedAt: new Date(update.at).toISOString(),
          ageMin: Math.round(update.ageMs / 60000),
          status: update.status,
          error: update.error,
          latest: update.latest,
        }
        : null,
      model: {
        samples: accDeltas.length,
        average: accDeltas.length
          ? Number((accDeltas.reduce((sum, n) => sum + n, 0) / accDeltas.length).toFixed(1))
          : null,
        last: accDeltas.slice(-5),
        range: accDeltas.length > 1
          ? Number((Math.max(...accDeltas) - Math.min(...accDeltas)).toFixed(1))
          : null,
      },
      session: {
        races: session.races,
        limit: session.raceLimit,
        timeLimit: session.timeLimit,
        xpLimit: session.xpLimit,
        xp: session.xp,
        dayXp: Math.max(0, Math.round(day.xp || 0)),
        dq: session.dqCount,
        dqStreak: session.dqStreak,
        carefulRaces: session.carefulRaces,
        breakLeftMin: session.breakUntil > Date.now() ? Math.round((session.breakUntil - Date.now()) / 60000) : 0,
        average: averages ? Number(averages.wpm.toFixed(1)) : null,
        averageTarget: averages ? Number(averages.target.toFixed(1)) : null,
        averageAccuracy: averages ? accInt(averages.acc) : null,
        closedSessions: Array.isArray(closed) ? closed.length : 0,
        eta: eta
          ? {
            minutes: eta.minutes,
            racesLeft: eta.remaining,
            breaks: eta.breaks,
            cycleS: Math.round(eta.cycleMs / 1000),
            measured: eta.measured,
          }
          : null,
        previousSession: previous
          ? {
            at: clockText(previous.at),
            races: previous.races,
            wpm: Number.isFinite(previous.wpm) ? Number(previous.wpm.toFixed(1)) : null,
            target: Number.isFinite(previous.target) ? Number(previous.target.toFixed(1)) : null,
            dq: previous.dq | 0,
            xp: Number.isFinite(previous.xp) ? Math.max(0, Math.round(previous.xp)) : null,
            reason: previous.reason || null,
          }
          : null,
      },
      // What the browser sees, which answers "why isn't it typing?" half the time:
      // a background tab stops the timers and the bot deliberately waits; with
      // locked storage nothing saved survives a reload.
      env: {
        frame: window === window.top ? 'top' : 'iframe',
        visibility: document.visibilityState,
        // 'worker' = cadence survives a hidden tab; 'page' = the
        // Worker could not be created (CSP) and normal clock is used.
        clock: preciseClockKind,
        focused: typeof document.hasFocus === 'function' ? document.hasFocus() : null,
        online: navigator.onLine !== false,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        ready: document.readyState,
        uptimeMin: Math.round(performance.now() / 60000),
        storage: storageUsable() ? 'ok' : 'blocked',
        audio: sfxCtx ? sfxCtx.state : (sfxOn ? 'armed, no sound yet' : 'off'),
        panel: {
          collapsed: panel.root ? panel.root.dataset.collapsed === 'true' : null,
          drawer: panel.root ? panel.root.dataset.cfg === '1' : null,
          pinned: Boolean(panel.host && panel.host.style.left),
        },
      },
      day,
      lastRaces: raceHistory.slice(-CONFIG.historySize),
      notices: noticeRing.slice(-10).map((item) => `${clockText(item.at)} ${item.text}`),
      flight: flightEvents(80),
      queueNotice: queueNotice && queueNotice.text ? `${clockText(queueNotice.at)} ${queueNotice.text}` : null,
      box: {
        nextInMin: (() => {
          const now = Date.now();
          // Same sanity as the queue: an absurd date is not painted as a century.
          return boxNext > now && boxNext <= now + CONFIG.mysteryBox.retryAfterMs + 3600000
            ? Math.round((boxNext - now) / 60000)
            : null;
        })(),
        lastAt: boxLast ? clockText(boxLast) : null,
        // Last claim attempt as the queue left it: path, HTTP status, `reward`, raw
        // `next` and the scheduled time. Null if there was none yet.
        attempt: (() => {
          const diag = readJson(BOX_STATE_DIAG);
          if (!diag || !Number.isFinite(diag.at)) return null;
          return {
            at: new Date(diag.at).toISOString(),
            via: diag.via || null,
            status: Number.isFinite(diag.status) ? diag.status : null,
            reward: typeof diag.reward === 'boolean' ? diag.reward : null,
            next: diag.next === undefined ? null : diag.next,
            scheduledAt: Number.isFinite(diag.scheduledAt) ? new Date(diag.scheduledAt).toISOString() : null,
            reason: diag.reason || null,
            detail: diag.detail || null,
          };
        })(),
      },
      stuck: stuck && Number.isFinite(stuck.at)
        ? { minutesAgo: Math.round((Date.now() - stuck.at) / 60000), reloads: stuck.reloads }
        : null,
    };
  }

  function exportDiagnostics() {
    const text = JSON.stringify(diagnosticReport(), null, 1);
    const box = panel.refs && panel.refs.cfgText;

    if (box) {
      box.value = text;
      try {
        box.select();
      } catch { /* selection unavailable */ }
    }

    const manual = () => setConfigNote(`Diagnostics are in the box (${text.length} chars): copy it by hand.`);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => setConfigNote(`Diagnostics copied (${text.length} chars).`))
          .catch(manual);
      } else {
        manual();
      }
    } catch {
      manual();
    }

    log(`Diagnostic report ready: v${VERSION}, ${session.races} races, ${session.dqCount} DQ, ${session.dqStreak} in a row.`);
  }

  function placeHost(left, top) {
    if (!panel.host) return;

    const maxLeft = Math.max(0, window.innerWidth - panel.host.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - panel.host.offsetHeight);

    panel.host.style.left = `${clamp(left, 0, maxLeft)}px`;
    panel.host.style.top = `${clamp(top, 0, maxTop)}px`;
    panel.host.style.bottom = 'auto';
  }

  function savePosition() {
    if (!panel.host) return;

    // The already-applied values are read (placeHost leaves them clean) instead
    // of getBoundingClientRect, which would force a layout recalculation.
    const left = Math.round(parseFloat(panel.host.style.left));
    const top = Math.round(parseFloat(panel.host.style.top));
    if (!Number.isFinite(left) || !Number.isFinite(top)) return;

    disk.set(KEYS.panelPosition, JSON.stringify({ left, top }));
  }

  function restorePosition() {
    const raw = disk.get(KEYS.panelPosition);
    if (!raw) return;

    try {
      const saved = JSON.parse(raw);
      if (Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        placeHost(saved.left, saved.top);
      }
    } catch {
      disk.remove(KEYS.panelPosition);
    }
  }

  // Panel size: saved per panel, clamped to the viewport and doubled. Clicking
  // the handle returns to automatic size (no fixed width or height).
  function applyPanelSize(size) {
    if (!panel.root) return;
    panel.root.style.width = size ? `${size.width}px` : '';
    panel.root.style.height = size ? `${size.height}px` : '';
  }

  function savedPanelSize() {
    const saved = panelSizeParse(disk.get(KEYS.panelSize));
    return saved ? panelSizeClamp(saved.width, saved.height, window.innerWidth, window.innerHeight) : null;
  }

  function restorePanelSize() {
    applyPanelSize(savedPanelSize());
  }

  function savePanelSize() {
    if (!panel.root) return;
    const rect = panel.root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const size = panelSizeClamp(rect.width, rect.height, window.innerWidth, window.innerHeight);
    applyPanelSize(size);
    disk.set(KEYS.panelSize, JSON.stringify(size));
  }

  function resetPanelSize() {
    disk.remove(KEYS.panelSize);
    applyPanelSize(null);
  }

  let panelReclampTimer = 0;
  let panelResizeBound = false;
  let updateTickerBound = false;

  // Scale, density, or a window change can leave the panel out of the
  // viewport. It returns to the last saved position (placeHost cuts it to the
  // new size) instead of dragging a position that no longer fits.
  function schedulePanelReclamp() {
    if (panelReclampTimer) return;
    panelReclampTimer = setTimeout(() => {
      panelReclampTimer = 0;
      if (!panel.host) return;
      // The size is always clamped, even if the panel has not been moved; the
      // position only when one is saved.
      restorePanelSize();
      if (!disk.get(KEYS.panelPosition)) return;
      restorePosition();
      savePosition();
      if (disk.get(KEYS.panelSize)) savePanelSize();
    }, 60);
  }

  function makeDraggable(shadow) {
    const handle = shadow.querySelector('.head');
    if (!handle) return;

    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.target.closest('button')) return;

      const rect = panel.host.getBoundingClientRect();
      dragging = true;
      offsetX = event.clientX - rect.left;
      offsetY = event.clientY - rect.top;

      placeHost(rect.left, rect.top);
      handle.setPointerCapture?.(event.pointerId);
      handle.style.cursor = 'grabbing';
      event.preventDefault();
    });

    handle.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      placeHost(event.clientX - offsetX, event.clientY - offsetY);
    });

    const stop = () => {
      if (!dragging) return;
      dragging = false;
      handle.style.cursor = 'grab';
      savePosition();
    };

    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);

    // The header is also a keyboard control: arrows move 8 px, Shift+arrow 24 px
    // and Home returns to the corner. It uses the same path as the pointer
    // (placeHost clamps and savePosition saves), so two positions cannot drift.
    handle.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
      if (event.target !== handle && event.target.closest
        && event.target.closest('button, input, select, textarea')) return;
      event.preventDefault();
      const rect = panel.host.getBoundingClientRect();
      const step = event.shiftKey ? 24 : 8;
      let left = rect.left;
      let top = rect.top;
      if (event.key === 'Home') {
        left = 16;
        top = 16;
      } else if (event.key === 'ArrowLeft') left -= step;
      else if (event.key === 'ArrowRight') left += step;
      else if (event.key === 'ArrowUp') top -= step;
      else top += step;
      // The panel can be taller than the window: the keyboard keeps at least the
      // header (44 px) inside instead of requiring the whole panel, which would leave
      // keyboard mode no room to scroll down.
      const maxLeft = Math.max(0, window.innerWidth - panel.host.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - 44);
      panel.host.style.left = `${clamp(left, 0, maxLeft)}px`;
      panel.host.style.top = `${clamp(top, 0, maxTop)}px`;
      panel.host.style.bottom = 'auto';
      savePosition();
    });
  }

  // The handle is pointer and keyboard control at once: dragging changes width
  // and height, arrows move 8 px (Shift 24), and Home or double-click returns to
  // automatic size. Everything goes through panelSizeClamp, so two sizes cannot
  // escape the viewport.
  function makeResizable(shadow) {
    const grip = shadow.querySelector('.grip');
    if (!grip) return;
    bindPanelResize(grip, {
      panel: () => panel.root,
      apply: applyPanelSize,
      save: savePanelSize,
      reset: resetPanelSize,
    });
  }

  function createPanel() {
    if (document.getElementById(PANEL_ID) || !document.body) return;

    // A new panel brings new nodes: the signatures of the previous one are no longer valid.
    panel.calSig = '';
    panel.accSig = null;
    panel.updateHealthAt = 0;

    registerThemeProperties();

    const host = document.createElement('div');
    host.id = PANEL_ID;
    host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483000;';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = panelHtml();

    // Inactive views live in <template>: their nodes are parsed but do not enter
    // the document tree or layout. `pick` finds them so the code that already
    // paints them keeps working, and `hydrateView` moves them into place the first
    // time the tab is opened.
    const templates = [...shadow.querySelectorAll('template[data-view]')];
    const pick = (selector) => {
      const found = shadow.querySelector(selector);
      if (found) return found;
      for (const template of templates) {
        const node = template.content.querySelector(selector);
        if (node) return node;
      }
      return null;
    };

    document.body.appendChild(host);
    perfCounters.panelNodes = shadow.querySelectorAll('*').length;
    panel.host = host;
    panel.mountedViews = new Set(['stats']);

    panel.root = pick('.panel');
    panel.refs = {
      mode: pick('.mode'),
      pace: pick('.pace'),
      cap: pick('[data-field="cap"]'),
      contextBanner: pick('.context-banner'),
      contextTitle: pick('[data-field="contextTitle"]'),
      contextDetail: pick('[data-field="contextDetail"]'),
      hudRow: pick('.hud-row'),
      hud: pick('[data-field="hud"]'),
      clockRow: pick('.clock-row'),
      clock: pick('[data-field="clock"]'),
      resultRow: pick('.result-row'),
      result: pick('[data-field="result"]'),
      streakRow: pick('.streak-row'),
      streak: pick('[data-field="streak"]'),
      missRow: pick('.miss-row'),
      missStreak: pick('[data-field="missStreak"]'),
      guardRow: pick('.guard-row'),
      guard: pick('[data-field="guard"]'),
      watchRow: pick('.watch-row'),
      watch: pick('[data-field="watch"]'),
      todayRow: pick('[data-field="todayRow"]'),
      today: pick('[data-field="today"]'),
      boxRow: pick('.box-row'),
      box: pick('[data-field="box"]'),
      target: pick('[data-field="target"]'),
      live: pick('[data-field="live"]'),
      acc: pick('[data-field="acc"]'),
      heroLive: pick('[data-field="heroLive"]'),
      heroAvg: pick('[data-field="heroAvg"]'),
      heroTarget: pick('[data-field="heroTarget"]'),
      heroBand: pick('[data-field="heroBand"]'),
      heroAcc: pick('[data-field="heroAcc"]'),
      racesToday: pick('[data-field="racesToday"]'),
      racesWeek: pick('[data-field="racesWeek"]'),
      factTarget: pick('[data-field="factTarget"]'),
      factRaces: pick('[data-field="factRaces"]'),
      factState: pick('[data-field="factState"]'),
      paceSource: pick('[data-field="paceSource"]'),
      session: pick('[data-field="session"]'),
      sessionRow: pick('.session-row'),
      sessionLeft: pick('[data-field="sessionLeft"]'),
      breakLeft: pick('[data-field="break"]'),
      dqRow: pick('.dq-row'),
      dq: pick('[data-field="dq"]'),
      status: pick('[data-field="status"]'),

      history: pick('[data-field="history"]'),
      historyChart: pick('[data-field="historyChart"]'),
      historyChartKey: pick('[data-field="historyChartKey"]'),
      historyTargetSummary: pick('[data-field="historyTargetSummary"]'),
      historySwing: pick('[data-field="historySwing"]'),
      historyCompare: pick('[data-field="historyCompare"]'),
      progress: pick('[data-field="progress"]'),
      progFill: pick('[data-field="progfill"]'),
      races: pick('[data-field="races"]'),
      dayXp: pick('[data-field="dayXp"]'),
      rate: pick('[data-field="rate"]'),
      nitro: pick('[data-field="nitro"]'),
      nitroDelta: pick('[data-field="nitroDelta"]'),
      cycle: pick('[data-field="cycle"]'),
      xpBreak: pick('[data-field="xpBreak"]'),
      tanda: pick('[data-field="tanda"]'),
      raceLimitRow: pick('[data-field="raceLimitRow"]'),
      limit: pick('[data-field="limit"]'),
      prevRow: pick('.prev-row'),
      prevLabel: pick('[data-field="prevLabel"]'),
      prev: pick('[data-field="prev"]'),
      // --- v7 redesign: rail, header, settings and status bar ---
      title: pick('[data-field="title"]'),
      ver: pick('[data-field="ver"]'),
      update: pick('.ghlink'),
      rail: pick('.rail'),
      views: pick('.views'),
      liveTag: pick('[data-field="liveTag"]'),
      liveAge: pick('[data-field="liveAge"]'),
      focusStrip: pick('[data-field="focusStrip"]'),
      focusState: pick('[data-field="focusState"]'),
      focusNext: pick('[data-field="focusNext"]'),
      focusAnnounce: pick('[data-field="focusAnnounce"]'),
      rhythmWrap: pick('[data-field="rhythmWrap"]'),
      rhythmChart: pick('[data-field="rhythmChart"]'),
      rhythmLine: pick('[data-field="rhythmLine"]'),
      rhythmBand: pick('[data-field="rhythmBand"]'),
      rhythmTarget: pick('[data-field="rhythmTarget"]'),
      rhythmNote: pick('[data-field="rhythmNote"]'),
      panelDensity: pick('[data-field="panelDensity"]'),
      panelScale: pick('[data-field="panelScale"]'),
      liveNow: pick('[data-field="liveNow"]'),
      liveNowAcc: pick('[data-field="liveNowAcc"]'),
      footState: pick('[data-field="footState"]'),
      footMode: pick('[data-field="footMode"]'),
      footWpm: pick('[data-field="footWpm"]'),
      footAcc: pick('[data-field="footAcc"]'),
      footClock: pick('[data-field="footClock"]'),
      footCap: pick('[data-field="footCap"]'),
      footHint: pick('[data-field="footHint"]'),
      seg: pick('.seg'),
      themes: pick('[data-field="themes"]'),
      themeName: pick('[data-field="themeName"]'),
      rgbLab: pick('[data-field="rgbLab"]'),
      rgbColorA: pick('[data-field="rgbColorA"]'),
      rgbColorB: pick('[data-field="rgbColorB"]'),
      rgbIntensity: pick('[data-field="rgbIntensity"]'),
      rgbIntensityValue: pick('[data-field="rgbIntensityValue"]'),
      rgbRaceMode: pick('[data-field="rgbRaceMode"]'),
      tuneCap: pick('[data-field="tuneCap"]'),
      tuneRange: pick('[data-field="tuneRange"]'),
      healthSummary: pick('[data-field="healthSummary"]'),
      healthAccount: pick('[data-field="healthAccount"]'),
      healthAfk: pick('[data-field="healthAfk"]'),
      healthUpdate: pick('[data-field="healthUpdate"]'),
      healthFreeze: pick('[data-field="healthFreeze"]'),
      healthNote: pick('[data-field="healthNote"]'),
      tuneSearch: pick('[data-field="tuneSearch"]'),
      tuneClear: pick('[data-field="tuneClear"]'),
      tuneCount: pick('[data-field="tuneCount"]'),
      tuneEmpty: pick('[data-field="tuneEmpty"]'),
      limitSlider: pick('[data-field="limitSlider"]'),
      etaLeft: pick('[data-field="etaLeft"]'),
      timeLimitRow: pick('[data-field="timeLimitRow"]'),
      timeLimit: pick('[data-field="timeLimit"]'),
      timeSlider: pick('[data-field="timeSlider"]'),
      timeLeftRow: pick('[data-field="timeLeftRow"]'),
      timeLeft: pick('[data-field="timeLeft"]'),
      xpLimitRow: pick('[data-field="xpLimitRow"]'),
      xpLimit: pick('[data-field="xpLimit"]'),
      xpSlider: pick('[data-field="xpSlider"]'),
      xpRow: pick('[data-field="xpRow"]'),
      xpTotal: pick('[data-field="xpTotal"]'),
      dailyRaceRow: pick('[data-field="dailyRaceRow"]'),
      dailyRaces: pick('[data-field="dailyRaces"]'),
      dailyRaceSlider: pick('[data-field="dailyRaceSlider"]'),
      dailyXpRow: pick('[data-field="dailyXpRow"]'),
      dailyXp: pick('[data-field="dailyXp"]'),
      dailyXpSlider: pick('[data-field="dailyXpSlider"]'),
      dailyLeft: pick('[data-field="dailyLeft"]'),
      activeRow: pick('[data-field="activeRow"]'),
      activeState: pick('[data-field="activeState"]'),
      activeStartRow: pick('[data-field="activeStartRow"]'),
      activeStart: pick('[data-field="activeStart"]'),
      activeStartSlider: pick('[data-field="activeStartSlider"]'),
      activeEndRow: pick('[data-field="activeEndRow"]'),
      activeEnd: pick('[data-field="activeEnd"]'),
      activeEndSlider: pick('[data-field="activeEndSlider"]'),
      activeNow: pick('[data-field="activeNow"]'),
      calRow: pick('[data-field="calRow"]'),
      cal: pick('[data-field="cal"]'),
      calWpm: pick('[data-field="calWpm"]'),
      calAcc: pick('[data-field="calAcc"]'),
      calAccount: pick('[data-field="calAccount"]'),
      acctId: pick('[data-field="acctId"]'),
      acctState: pick('[data-field="acctState"]'),
      acctAvg: pick('[data-field="acctAvg"]'),
      acctAcc: pick('[data-field="acctAcc"]'),
      acctSource: pick('[data-field="acctSource"]'),
      raceRealised: pick('[data-field="raceRealised"]'),
      raceRealisedNote: pick('[data-field="raceRealisedNote"]'),
      acctTarget: pick('[data-field="acctTarget"]'),
      acctTop: pick('[data-field="acctTop"]'),
      acctHistory: pick('[data-field="acctHistory"]'),
      acctRange: pick('[data-field="acctRange"]'),
      acctHours: pick('[data-field="acctHours"]'),
      acctCurve: pick('[data-field="acctCurve"]'),
      acctRead: pick('[data-field="acctRead"]'),
      acctRefresh: pick('[data-field="acctRefresh"]'),
      customWpm: pick('[data-field="customWpm"]'),
      customAcc: pick('[data-field="customAcc"]'),
      autoStickerChoice: pick('[data-field="autoStickerChoice"]'),
      calDelta: pick('[data-field="calDelta"]'),
      accSpark: pick('[data-field="accSpark"]'),
      accSparkLine: pick('[data-field="accSparkLine"]'),
      accSparkArea: pick('[data-field="accSparkArea"]'),
      liveCount: pick('[data-field="liveCount"]'),
      liveLoad: pick('[data-field="liveLoad"]'),
      liveFile: pick('[data-field="liveFile"]'),
      liveList: pick('[data-field="liveList"]'),
      liveClear: pick('[data-field="liveClear"]'),
      liveDriftRow: pick('[data-field="liveDriftRow"]'),
      liveDrift: pick('[data-field="liveDrift"]'),
      liveCompareRow: pick('[data-field="liveCompareRow"]'),
      liveCompare: pick('[data-field="liveCompare"]'),
      livePickRow: pick('[data-field="livePickRow"]'),
      livePickA: pick('[data-field="livePickA"]'),
      livePickB: pick('[data-field="livePickB"]'),
      livePickResult: pick('[data-field="livePickResult"]'),
      livePickExport: pick('[data-field="livePickExport"]'),
      liveStreakRow: pick('[data-field="liveStreakRow"]'),
      liveStreak: pick('[data-field="liveStreak"]'),
      liveSpreadRow: pick('[data-field="liveSpreadRow"]'),
      liveSpread: pick('[data-field="liveSpread"]'),
      chCount: pick('[data-field="chCount"]'),
      chList: pick('[data-field="chList"]'),
      calLogWhen: pick('[data-field="calLogWhen"]'),
      calLogWpm: pick('[data-field="calLogWpm"]'),
      calLogAcc: pick('[data-field="calLogAcc"]'),
      chRow: pick('[data-field="chRow"]'),
      ch: pick('[data-field="ch"]'),
      weekList: pick('[data-field="weekList"]'),
      weekTotal: pick('[data-field="weekTotal"]'),
      closedList: pick('[data-field="closedList"]'),
      logCount: pick('[data-field="logCount"]'),
      logSearch: pick('[data-field="logSearch"]'),
      logClear: pick('[data-field="logClear"]'),
      logCountFiltered: pick('[data-field="logCountFiltered"]'),
      logEmpty: pick('[data-field="logEmpty"]'),
      noticeList: pick('[data-field="noticeList"]'),
      aboutVer: pick('[data-field="aboutVer"]'),
      infoCap: pick('[data-field="infoCap"]'),
      gear: pick('.gear'),
      cfg: pick('.cfg'),
      cfgText: pick('[data-field="cfgText"]'),
      cfgNote: pick('[data-field="cfgNote"]'),
      up: pick('[data-field="up"]'),
      upInfo: pick('[data-field="upInfo"]'),
      upAuto: pick('[data-field="upAuto"]'),
      updateAuto: pick('[data-update-toggle="auto"]'),
      updateCancel: pick('[data-act="updateCancel"]'),
      motionSeg: pick('[data-field="motionSeg"]'),
      updateCheck: pick('[data-act="updateCheck"]'),
      afkFreezeReset: pick('[data-act="afkFreezeReset"]'),
      nitroStrategy: pick('[data-field="nitroStrategy"]'),
      nitroPreview: pick('[data-field="nitroPreview"]'),
      foot: pick('[data-field="foot"]'),
      avg: pick('[data-field="avg"]'),
      best: pick('[data-field="best"]'),
      toggle: pick('.toggle'),
      stop: pick('.stop'),
      collapse: pick('.collapse'),
      seasonCard: pick('[data-field="seasonCard"]'),
      seasonTag: pick('[data-field="seasonTag"]'),
      seasonName: pick('[data-field="seasonName"]'),
      seasonFill: pick('[data-field="seasonFill"]'),
      seasonTier: pick('[data-field="seasonTier"]'),
      seasonXp: pick('[data-field="seasonXp"]'),
      seasonNext: pick('[data-field="seasonNext"]'),
      seasonRaces: pick('[data-field="seasonRaces"]'),
      seasonPace: pick('[data-field="seasonPace"]'),
      seasonEnds: pick('[data-field="seasonEnds"]'),
      seasonAlert: pick('[data-field="seasonAlert"]'),
      seasonNote: pick('[data-field="seasonNote"]'),
      seasonOpen: pick('[data-field="seasonOpen"]'),
    };

    // The last important notice is painted here from now on: if the panel is
    // created after a DQ, its reason is not lost.
    statusEl = panel.refs.status;
    if (statusEl) setText(statusEl, lastStatus || 'waiting…');

    setTitle(panel.refs.toggle, 'Pause or resume sending keys (inside a race the pause resumes by itself after 6 s)');
    // The rhythm chip is still LEGIT (there is no other type of rhythm) and now
    // cycles the profile: soft, normal, fast, all with the same human cadence.
    paintPace();
    paintTheme();

    // Header: version. It does not change at runtime, so it is painted once.
    const versionLabel = `v${VERSION}${CHANNEL === 'canary' ? ' · canary' : ''}`;
    setText(panel.refs.ver, versionLabel);
    setText(panel.refs.aboutVer, versionLabel);
    if (!panel.mountedViews || panel.mountedViews.has('log')) {
      paintLogLists();
      paintChallengeList();
    } else {
      readChallengeProgress();
    }
    if (panel.refs.cap) {
      const cap = CONFIG.wpm.hardCap;
      setText(panel.refs.cap, Number.isFinite(cap) ? `≤ ${cap} wpm` : 'no cap');
    }

    if (panel.refs.raceLimitRow) {
      panel.refs.raceLimitRow.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = LIMIT_STEPS.find((value) => value > session.raceLimit);
        setRaceLimit(next === undefined ? 0 : next);
      });
    }

    // The time limit row cycles like the races row, with its own steps: free,
    // 15 min, 30 min, 1 h, 2 h.
    if (panel.refs.timeLimitRow) {
      panel.refs.timeLimitRow.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = TIME_LIMIT_STEPS.find((value) => value > session.timeLimit);
        setTimeLimit(next === undefined ? 0 : next);
      });
    }

    // And the third is XP: the same steps shown in sld-ends.
    if (panel.refs.xpLimitRow) {
      panel.refs.xpLimitRow.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = XP_LIMIT_STEPS.find((value) => value > session.xpLimit);
        setXpLimit(next === undefined ? 0 : next);
      });
    }

    // The Season card does not guess: open the official page and let its own tab
    // write the snapshot this panel reads when you return.
    if (panel.refs.afkFreezeReset) {
      panel.refs.afkFreezeReset.addEventListener('click', (event) => {
        event.stopPropagation();
        resetAfkFreezeStats();
        log('AFK freeze history cleared for this browser.');
        paintConfig();
        requestGaragePaint();
      });
    }

    if (panel.refs.updateCheck) {
      panel.refs.updateCheck.addEventListener('click', async (event) => {
        event.stopPropagation();
        const button = panel.refs.updateCheck;
        if (button.disabled) return;
        button.disabled = true;
        setText(button, 'checking…');
        const ok = await checkForUpdate(true);
        setText(button, ok ? 'check now' : 'retry');
        paintUpdateHealth(true);
        setTimeout(() => {
          if (!button.isConnected) return;
          setText(button, 'check now');
          button.disabled = false;
        }, 1400);
      });
    }

    // Self-installation: the switch lives on the Updates card. The countdown is a
    // double button: click = install now, Escape = cancel (the notice stays and
    // the retry is 30 min). No notice becomes an install without going through
    // here.
    if (panel.refs.updateAuto) {
      panel.refs.updateAuto.addEventListener('click', (event) => {
        event.stopPropagation();
        setAutoUpdate(autoUpdateEnabled() !== true);
      });
    }
    if (panel.refs.updateCancel) {
      panel.refs.updateCancel.addEventListener('click', (event) => {
        event.stopPropagation();
        if (autoUpdateState().phase === 'armed') installAutoUpdateNow();
        else cancelAutoUpdate('user');
      });
      panel.refs.updateCancel.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        cancelAutoUpdate('user');
      });
    }

    if (panel.refs.seasonOpen) {
      panel.refs.seasonOpen.addEventListener('click', (event) => {
        event.stopPropagation();
        try {
          window.open('https://www.nitrotype.com/season', '_blank', 'noopener');
          setText(panel.refs.seasonNote, 'Season opened. This card refreshes when that tab finishes loading.');
        } catch {
          location.href = '/season';
        }
      });
    }

    // The row for the last closed session opens the same table as Alt+H: the
    // detail of each session without having to remember the shortcut.
    if (panel.refs.prevRow) {
      panel.refs.prevRow.addEventListener('click', (event) => {
        event.stopPropagation();
        showTandaLog();
      });
    }

    // Rail: each icon opens its view. The green square that travels is moved by
    // data-index of the container, with spring, from CSS.
    if (panel.refs.rail) {
      panel.refs.rail.addEventListener('click', (event) => {
        const btn = event.target && event.target.closest ? event.target.closest('[data-tab-btn]') : null;
        if (!btn) return;
        event.stopPropagation();
        showTab(btn.dataset.tabBtn);
        btn.focus();
      });

      // Tablist pattern: arrows, Home and End move the view and focus. It does not
      // touch the game keyboard because it only activates when focus is inside the
      // rail.
      panel.refs.rail.addEventListener('keydown', (event) => {
        const btn = event.target && event.target.closest ? event.target.closest('[data-tab-btn]') : null;
        if (!btn) return;
        const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        const buttons = Array.from(panel.refs.rail.querySelectorAll('[data-tab-btn]'));
        const current = buttons.indexOf(btn);
        if (current < 0) return;
        let next = current;
        if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % buttons.length;
        else next = (current - 1 + buttons.length) % buttons.length;
        event.preventDefault();
        event.stopPropagation();
        showTab(buttons[next].dataset.tabBtn);
        buttons[next].focus();
      });
    }

    // Session stop with slider: the same steps as the click in the row
    // (free, 10, 20, 50, 100). The green fill is painted by paintLimitSlider.
    if (panel.refs.limitSlider) {
      panel.refs.limitSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        const index = clamp(parseInt(panel.refs.limitSlider.value, 10) || 0, 0, LIMIT_STEPS.length - 1);
        setRaceLimit(LIMIT_STEPS[index]);
      });
      paintLimitSlider();
    }

    // Same slider, different clock: the green fill is painted by paintTimeSlider.
    if (panel.refs.timeSlider) {
      panel.refs.timeSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        const index = clamp(parseInt(panel.refs.timeSlider.value, 10) || 0, 0, TIME_LIMIT_STEPS.length - 1);
        setTimeLimit(TIME_LIMIT_STEPS[index]);
      });
      paintTimeSlider();
    }

    if (panel.refs.xpSlider) {
      panel.refs.xpSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        const index = clamp(parseInt(panel.refs.xpSlider.value, 10) || 0, 0, XP_LIMIT_STEPS.length - 1);
        setXpLimit(XP_LIMIT_STEPS[index]);
      });
      paintXpSlider();
    }

    // Daily budget: same two controls (row + slider) as the
    // session limits, but saved in their own keys.
    if (panel.refs.dailyRaceRow) {
      panel.refs.dailyRaceRow.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = DAILY_RACE_STEPS.find((value) => value > session.dailyRaceLimit);
        setDailyRaceLimit(next === undefined ? 0 : next);
      });
    }
    if (panel.refs.dailyRaceSlider) {
      panel.refs.dailyRaceSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        const index = clamp(parseInt(panel.refs.dailyRaceSlider.value, 10) || 0, 0, DAILY_RACE_STEPS.length - 1);
        setDailyRaceLimit(DAILY_RACE_STEPS[index]);
      });
      paintDailyRaceSlider();
    }
    if (panel.refs.dailyXpRow) {
      panel.refs.dailyXpRow.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = DAILY_XP_STEPS.find((value) => value > session.dailyXpLimit);
        setDailyXpLimit(next === undefined ? 0 : next);
      });
    }
    if (panel.refs.dailyXpSlider) {
      panel.refs.dailyXpSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        const index = clamp(parseInt(panel.refs.dailyXpSlider.value, 10) || 0, 0, DAILY_XP_STEPS.length - 1);
        setDailyXpLimit(DAILY_XP_STEPS[index]);
      });
      paintDailyXpSlider();
    }

    // Active hours: the row turns on/off and the two sliders choose the
    // exact time. Shifting the rows moves backwards (or resets the range).
    if (panel.refs.activeRow) {
      panel.refs.activeRow.addEventListener('click', (event) => {
        event.stopPropagation();
        if (event.shiftKey) {
          setActiveHour('start', 8, true);
          setActiveHour('end', 23, true);
          setActiveOn(true);
          return;
        }
        setActiveOn(!session.activeOn);
      });
    }
    if (panel.refs.activeStartRow) {
      panel.refs.activeStartRow.addEventListener('click', (event) => {
        event.stopPropagation();
        setActiveHour('start', (session.activeStart + (event.shiftKey ? 23 : 1)) % 24);
      });
    }
    if (panel.refs.activeEndRow) {
      panel.refs.activeEndRow.addEventListener('click', (event) => {
        event.stopPropagation();
        setActiveHour('end', (session.activeEnd + (event.shiftKey ? 23 : 1)) % 24);
      });
    }
    if (panel.refs.activeStartSlider) {
      panel.refs.activeStartSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        setActiveHour('start', parseInt(panel.refs.activeStartSlider.value, 10) || 0, true);
        paintActiveSlider('start');
      });
      paintActiveSlider('start');
    }
    if (panel.refs.activeEndSlider) {
      panel.refs.activeEndSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        setActiveHour('end', parseInt(panel.refs.activeEndSlider.value, 10) || 0, true);
        paintActiveSlider('end');
      });
      paintActiveSlider('end');
    }

    // TUNE search engine: filter by card text and card title
    // block. Hidden settings still exist; They just stop taking up space.
    if (panel.refs.tuneSearch) {
      panel.refs.tuneSearch.addEventListener('input', () => filterTune());
      panel.refs.tuneSearch.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          panel.refs.tuneSearch.value = '';
          filterTune();
          return;
        }
        if (event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
      });
    }
    if (panel.refs.tuneClear) {
      panel.refs.tuneClear.addEventListener('click', (event) => {
        event.stopPropagation();
        if (panel.refs.tuneSearch) panel.refs.tuneSearch.value = '';
        filterTune();
        if (panel.refs.tuneSearch) panel.refs.tuneSearch.focus();
      });
    }
    if (panel.refs.logSearch) {
      panel.refs.logSearch.addEventListener('input', filterLog);
      panel.refs.logSearch.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        panel.refs.logSearch.value = '';
        filterLog();
      });
    }
    if (panel.refs.logClear) {
      panel.refs.logClear.addEventListener('click', (event) => {
        event.stopPropagation();
        if (panel.refs.logSearch) panel.refs.logSearch.value = '';
        filterLog();
        if (panel.refs.logSearch) panel.refs.logSearch.focus();
      });
    }
    filterTune();
    filterLog();

    // Self-calibration row: no shutdown; the click only forces a fresh read so
    // the range moves with the most recent average.
    if (panel.refs.calRow) {
      panel.refs.calRow.addEventListener('click', (event) => {
        event.stopPropagation();
        refreshCalibration();
      });
    }

    if (panel.refs.acctRefresh) {
      panel.refs.acctRefresh.addEventListener('click', (event) => {
        event.stopPropagation();
        refreshCalibration();
        panel.refs.acctRefresh.focus();
      });
    }

    // Manual WPM and accuracy overrides. `change` avoids applying on every
    // keystroke; Enter confirms without having to click outside the field.
    if (panel.refs.customWpm) {
      panel.refs.customWpm.addEventListener('change', (event) => {
        event.stopPropagation();
        setCustomWpm(panel.refs.customWpm.value);
      });
      panel.refs.customWpm.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        setCustomWpm(panel.refs.customWpm.value);
      });
    }
    if (panel.refs.customAcc) {
      panel.refs.customAcc.addEventListener('change', (event) => {
        event.stopPropagation();
        setCustomAccuracy(panel.refs.customAcc.value);
      });
      panel.refs.customAcc.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        setCustomAccuracy(panel.refs.customAcc.value);
      });
    }

    // Challenge popup row: normal click toggles; Shift+click asks for the CSS
    // selector for when text scanning is not enough.
    if (panel.refs.chRow) {
      panel.refs.chRow.addEventListener('click', (event) => {
        event.stopPropagation();
        if (event.shiftKey) {
          const next = prompt('CSS selector for the Daily Challenge popup (empty = detect by text):', CONFIG.challenges.selector || '');
          if (next !== null) {
            CONFIG.challenges.selector = next.trim();
            disk.set(KEYS.challengeSelector, CONFIG.challenges.selector);
            log(CONFIG.challenges.selector ? `Challenge selector set: ${CONFIG.challenges.selector}` : 'Challenge selector cleared: text detection.');
            paintChallenges();
          }
          return;
        }
        const previous = CONFIG.challenges.enabled !== false;
        const next = !previous;
        if (!applyPersistedToggle('Daily Challenge auto-close', previous, next,
          (value) => { CONFIG.challenges.enabled = value; }, savePrefs,
          () => { paintConfig(); paintChallenges(); })) return;
        paintConfig();
        log(next ? 'Daily Challenge popups: auto-close on.' : 'Daily Challenge popups: auto-close off.');
        paintChallenges();
      });
    }

    // The panel is new: history and season must be repainted even though the data
    // has not changed (otherwise they stay empty until the next change).
    panel.historySig = '';
    panel.seasonSig = '';
    panel.seasonBaseSig = '';
    seasonPaintAt = 0;

    applyCollapsed(disk.get(KEYS.panelCollapsed) === '1');
    applyFootMode();
    restorePanelSize();
    restorePosition();
    makeDraggable(shadow);
    makeResizable(shadow);
    // A single listener per window even if the panel is rebuilt: each assembly
    // brought its own and the heartbeat could find the panel after navigation.
    if (!panelResizeBound) {
      panelResizeBound = true;
      window.addEventListener('resize', schedulePanelReclamp);
    }

    panel.refs.toggle.addEventListener('click', (event) => {
      event.stopPropagation();
      setPaused(!session.paused);
      panel.refs.toggle.focus();
    });

    panel.refs.stop.addEventListener('click', (event) => {
      event.stopPropagation();
      // Once stopped there is nothing to stop: the same button starts again. It does
      // the same as Alt+A, with the same gates (daily limit and hours).
      if (session.stopped) resumeAuto();
      else requestStop();
      panel.refs.stop.focus();
    });

    panel.refs.collapse.addEventListener('click', (event) => {
      event.stopPropagation();
      const collapsed = panel.root.dataset.collapsed !== 'true';
      applyCollapsed(collapsed);
      restorePosition();
      if (!collapsed) updatePanel(true);
      panel.refs.collapse.focus();
    });

    // The mode chip is not a switch: it says AUTO and nothing else. Stop is the
    // Stop/Esc job, and the queue re-arms itself.

    // The LEGIT chip changes profile when pressed: soft -> balanced -> fast.
    if (panel.refs.pace) {
      panel.refs.pace.addEventListener('click', (event) => {
        event.stopPropagation();
        const index = PACE_ORDER.indexOf(paceProfile);
        setPaceProfile(PACE_ORDER[(index + 1) % PACE_ORDER.length]);
        panel.refs.pace.focus();
      });
    }

    // Theme: a single listener for all six samples. The CSS does the rest.
    if (panel.refs.themes) {
      panel.refs.themes.addEventListener('click', (event) => {
        const chip = event.target && event.target.closest ? event.target.closest('[data-theme-btn]') : null;
        if (!chip) return;
        event.stopPropagation();
        setTheme(chip.dataset.themeBtn);
        chip.focus();
      });
    }

    if (panel.refs.rgbLab) {
      panel.refs.rgbLab.addEventListener('click', (event) => {
        const button = event.target && event.target.closest ? event.target.closest('[data-rgb-speed]') : null;
        if (!button) return;
        event.stopPropagation();
        setVisualPref('rgbSpeed', Number(button.dataset.rgbSpeed));
        paintVisualControls();
      });
    }
    for (const [ref, key] of [[panel.refs.rgbColorA, 'rgbColorA'], [panel.refs.rgbColorB, 'rgbColorB']]) {
      if (!ref) continue;
      ref.addEventListener('input', (event) => {
        event.stopPropagation();
        setVisualPref(key, event.target.value);
      });
    }
    if (panel.refs.rgbIntensity) {
      panel.refs.rgbIntensity.addEventListener('input', (event) => {
        event.stopPropagation();
        setVisualPref('rgbIntensity', Number(event.target.value));
        paintVisualControls();
      });
    }
    if (panel.refs.rgbRaceMode) {
      panel.refs.rgbRaceMode.addEventListener('change', (event) => {
        event.stopPropagation();
        setVisualPref('rgbRaceMode', event.target.value);
        paintVisualControls();
      });
    }
    for (const [ref, key] of [[panel.refs.panelDensity, 'density'], [panel.refs.panelScale, 'scale']]) {
      if (!ref) continue;
      ref.addEventListener('change', (event) => {
        event.stopPropagation();
        setVisualPref(key, key === 'scale' ? Number(event.target.value) : event.target.value);
        paintVisualControls();
      });
    }

    // ⚙ takes you to the settings view (and comes back): it's the same drawer as always,
    // now as one more tab on the rail.
    if (panel.refs.gear) {
      panel.refs.gear.addEventListener('click', (event) => {
        event.stopPropagation();
        showTab(panel.root.dataset.tab === 'tune' ? 'stats' : 'tune');
        panel.refs.gear.focus();
      });
    }

    // The chips in the drawer: profile, switches and export/import. One listener
    // for all of them, so the whole box is repainted and nothing needs re-binding
    // when profiles change.
    if (panel.refs.cfg) {
      panel.refs.cfg.addEventListener('click', (event) => {
        const target = event.target;
        const chip = target && target.closest ? target.closest('button') : null;
        if (!chip) return;
        event.stopPropagation();

        if (chip.hasAttribute('data-tune-disclosure')) {
          const section = chip.closest('.tune-sec');
          const open = !section || section.dataset.open !== 'true';
          setTuneSectionOpen(section, open);
          if (section && section.dataset.searchReveal === '1') {
            section.dataset.beforeSearchOpen = open ? 'true' : 'false';
          }
          return;
        }

        if (chip.dataset.pace) {
          setPaceProfile(chip.dataset.pace);
        } else if (chip.dataset.motionBtn) {
          setVisualPref('motion', chip.dataset.motionBtn);
          paintVisualControls();
        } else if (chip.dataset.visualToggle) {
          const key = chip.dataset.visualToggle;
          setVisualPref(key, key === 'highContrast' ? visualPrefs.highContrast !== true : visualPrefs.raceFocus === false);
          paintVisualControls();
        } else if (chip.dataset.toggle === 'autoSticker') {
          CONFIG.stickers.autoSticker = CONFIG.stickers.autoSticker !== true;
          savePrefs();
          paintConfig();
          log(`auto sticker ${CONFIG.stickers.autoSticker ? 'on' : 'off'}.`);
        } else if (chip.dataset.toggle === 'useNitro') {
          setUseNitro(CONFIG.useNitro === false);
        } else if (chip.dataset.toggle === 'backgroundFarm') {
          setBackgroundFarm(CONFIG.queue.backgroundFarm !== true);
        } else if (chip.dataset.toggle === 'keepAlive') {
          setKeepAlive(CONFIG.queue.keepAlive !== true);
        } else if (chip.dataset.toggle === 'afkRequireKeepAlive') {
          setAfkRequireKeepAlive(CONFIG.queue.afkRequireKeepAlive !== true);
        } else if (chip.dataset.toggle === 'afkFreezeGuard') {
          setAfkFreezeGuard(CONFIG.queue.afkFreezeGuard === false);
        } else if (chip.dataset.toggle === 'notifications') {
          setNotifications(CONFIG.notifications.enabled !== true);
        } else if (chip.dataset.toggle === 'sound') {
          // The click is now a valid gesture for the audio: when you turn it on, it sounds.
          setSfx(!sfxOn);
        } else if (chip.dataset.toggle && CONFIG[chip.dataset.toggle]) {
          const key = chip.dataset.toggle;
          const previous = CONFIG[key].enabled !== false;
          const next = !previous;
          if (!applyPersistedToggle(key, previous, next,
            (value) => { CONFIG[key].enabled = value; }, savePrefs, paintConfig)) return;
          paintConfig();
          log(`${key} ${next ? 'on' : 'off'}.`);
        } else if (chip.dataset.act === 'export') {
          exportConfig();
        } else if (chip.dataset.act === 'import') {
          importConfig();
        } else if (chip.dataset.act === 'report') {
          exportDiagnostics();
        } else if (chip.dataset.act === 'csv') {
          exportSessionsCsv();
        } else if (chip.dataset.act === 'releases') {
          try { window.open(UPDATE_RELEASES_URL, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ }
        } else if (chip.dataset.act === 'channel') {
          // In canary the button returns to the stable release; in stable it opens the
          // test build. Neither changes the release on its own.
          const url = CHANNEL === 'canary' ? UPDATE_STABLE_URL : UPDATE_CANARY_URL;
          try { window.open(url, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ }
        }

        chip.focus();
      });
    }

    if (panel.refs.autoStickerChoice) {
      panel.refs.autoStickerChoice.value = String(CONFIG.stickers.autoStickerChoice || 1);
      panel.refs.autoStickerChoice.addEventListener('change', (event) => {
        event.stopPropagation();
        CONFIG.stickers.autoStickerChoice = Math.min(8, Math.max(1, Number(event.target.value) || 1));
        savePrefs();
      });
    }
    if (panel.refs.nitroStrategy) {
      panel.refs.nitroStrategy.addEventListener('change', (event) => {
        event.stopPropagation();
        setNitroStrategy(panel.refs.nitroStrategy.value);
      });
    }

    // Live harness passes: the button opens the selector and the CSV stays
    // saved. The card lives in LOG and is not dependent on the console.
    if (panel.refs.liveLoad && panel.refs.liveFile) {
      panel.refs.liveLoad.addEventListener('click', (event) => {
        event.stopPropagation();
        panel.refs.liveFile.click();
        panel.refs.liveLoad.focus();
      });
      panel.refs.liveFile.addEventListener('change', () => {
        const file = panel.refs.liveFile.files && panel.refs.liveFile.files[0];
        if (file) loadLiveCsv(file);
        panel.refs.liveFile.value = '';
      });
    }

    if (panel.refs.liveClear) {
      panel.refs.liveClear.addEventListener('click', (event) => {
        event.stopPropagation();
        clearLivePasses();
        panel.refs.liveClear.focus();
      });
    }
    for (const select of [panel.refs.livePickA, panel.refs.livePickB]) {
      if (select) select.addEventListener('change', paintLivePick);
    }
    if (panel.refs.livePickExport) {
      panel.refs.livePickExport.addEventListener('click', (event) => {
        event.stopPropagation();
        downloadLiveCompareCsv();
        panel.refs.livePickExport.focus();
      });
    }
    renderLivePasses();

    // The rail remembers the last view, and the position: open Tune and return
    // tomorrow and the panel should not go back to Live. The value is matched
    // against the real tab order, not against any saved string.
    const savedTab = disk.get(KEYS.panelTab);
    showTab(TAB_ORDER.includes(savedTab) ? savedTab : 'stats');

    // The panel exists from here on: the state owner may repaint it.
    panelReady = true;
    paintConfig();
    updatePanel();
  }

  function applyCollapsed(collapsed) {
    if (!panel.root) return;

    panel.root.dataset.collapsed = collapsed ? 'true' : 'false';
    panel.refs.collapse.textContent = collapsed ? '+' : '−';
    setTitle(panel.refs.collapse, collapsed ? 'Expand' : 'Minimize');
    panel.refs.collapse.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    panel.refs.collapse.setAttribute('aria-label', collapsed ? 'Expand panel' : 'Collapse panel');
    disk.set(KEYS.panelCollapsed, collapsed ? '1' : '0');
  }

  // The mini-HUD sticks to the bottom edge while the panel is minimized.
  // Alt+M cycles it: full -> compact (LED, state, WPM, accuracy and clock) ->
  // hidden -> full. The state is saved so a reload does not bring back the bar if
  // you hid it.
  let footMode = 'full';
  const FOOT_MODES = ['full', 'compact', 'hidden'];

  function applyFootMode(mode) {
    if (!panel.root) return;
    const next = mode === undefined ? disk.get(KEYS.footMode, 'full') : mode;
    footMode = FOOT_MODES.includes(next) ? next : 'full';
    panel.root.dataset.foot = footMode;
  }

  function cycleFootMode() {
    const index = Math.max(0, FOOT_MODES.indexOf(footMode));
    footMode = FOOT_MODES[(index + 1) % FOOT_MODES.length];
    disk.set(KEYS.footMode, footMode);
    applyFootMode(footMode);
    log(footMode === 'compact'
      ? 'Footer HUD compact: wpm · acc · clock (Alt+M).'
      : footMode === 'hidden'
        ? 'Footer HUD hidden (Alt+M).'
        : 'Footer HUD full (Alt+M).');
  }

  let pauseGuard = null;

  function clearPauseGuard() {
    if (pauseGuard) {
      // later() returns a negative handle when using the Worker clock; clearTimeout
      // on it did not cancel the Worker timer and the pause could be resumed
      // alone later. clearLater understands both ways.
      clearLater(pauseGuard);
      pauseGuard = null;
    }
  }

  function setPaused(paused) {
    if (session.paused === paused) return;
    session.paused = paused;

    // Pausing DURING a race is a certain disqualification: if you stop sending
    // keys for ~12 s, the server expels you. The pause cuts itself. `session.typing`
    // stays false during countdown, but the race is already alive: use
    // raceIsLive() so you are not left without a guard in the section the server
    // already clocks.
    if (paused) {
      if (!session.stopped && raceIsLive()) {
        clearPauseGuard();
        session.pauseEndsAt = Date.now() + CONFIG.dqGuardMs;
        pauseGuard = later(() => {
          pauseGuard = null;
          if (!session.paused || !raceIsLive()) return;
          log('Pause inside a race resumed by itself: sitting still for ~12 s disqualifies you.');
          setPaused(false);
        }, CONFIG.dqGuardMs);
        log(`Pause inside a race capped at ${CONFIG.dqGuardMs / 1000} s (longer = DQ for inactivity).`);
      }
    } else {
      clearPauseGuard();
      session.pauseEndsAt = 0;
    }

    // This is remembered so that a reload of the app does not resume typing alone.
    try {
      if (paused) {
        localStorage.setItem(KEYS.paused, JSON.stringify({ paused: true, at: Date.now() }));
      } else {
        localStorage.removeItem(KEYS.paused);
      }
    } catch {
      /* blocked storage */
    }

    log(paused ? 'Paused: the loop stops sending keys.' : 'Resumed.');
    updatePanel();
  }

  let wraithApiSignature = '';
  const wraithApiListeners = new Set();

  function wraithStateSnapshot() {
    const tier = paceRange();
    return {
      app: 'nitro-wraith',
      version: VERSION,
      channel: CHANNEL,
      session: {
        running: session.running,
        typing: session.typing,
        paused: session.paused,
        stopped: session.stopped,
        races: session.races,
        dqStreak: session.dqStreak,
        standby: standbyActive(),
      },
      pace: {
        profile: paceProfile,
        min: tier.min,
        max: tier.max,
        target: sessionTargetWpm(),
        accuracyGoal: accInt(sessionTargetAccuracy()),
      },
      live: {
        wpm: session.chars > 0 ? Number(wpmNow().toFixed(1)) : null,
        accuracy: session.chars > 0 ? accInt(accuracyNow()) : null,
        cleanStreak: session.cleanStreak,
      },
      queue: {
        afk: CONFIG.queue.backgroundFarm === true,
        keepAlive: keepAliveInfo().label,
        breakUntil: session.breakUntil,
      },
      prefs: readPrefs(),
    };
  }

  function getWraithState() {
    return { ...wraithStateSnapshot(), at: Date.now() };
  }

  function subscribeWraithState(listener) {
    if (typeof listener !== 'function') throw new TypeError('NITRO WRAITH listener must be a function');
    wraithApiListeners.add(listener);
    try {
      listener(getWraithState());
    } catch {
      /* an external integration cannot break the panel heartbeat */
    }
    return () => wraithApiListeners.delete(listener);
  }

  function publishWraithState() {
    const snapshot = wraithStateSnapshot();
    const signature = JSON.stringify(snapshot);
    if (signature === wraithApiSignature) return;
    wraithApiSignature = signature;
    const detail = { ...snapshot, at: Date.now() };
    for (const listener of wraithApiListeners) {
      try {
        listener(detail);
      } catch {
        /* the next beat continues even if a subscriber fails */
      }
    }
    const targets = new Set([window]);
    try {
      if (window.top !== window) targets.add(window.top);
    } catch {
      /* inaccessible frame: the local API stays available in this window */
    }
    for (const target of targets) {
      try {
        target.dispatchEvent(new target.CustomEvent('nitro-wraith:state', { detail }));
      } catch {
        /* an external target cannot block local publication */
      }
    }
  }

  const wraithApi = Object.freeze({
    apiVersion: 1,
    version: VERSION,
    getState: getWraithState,
    getPrefs: () => ({ ...readPrefs() }),
    subscribe: subscribeWraithState,
  });
  window.NitroWraith = wraithApi;
  try {
    if (window.top !== window) {
      const top = window.top;
      Object.defineProperty(top, '__ntaWraithFrameApi', {
        value: wraithApi,
        configurable: true,
        writable: true,
      });
      const current = () => top.__ntaWraithFrameApi || wraithApi;
      const existing = top.NitroWraith;
      if (!existing || existing.apiVersion !== 1 || existing.__wraithFacade !== true) {
        // The upper façade is not replaced when the frame reloads: it keeps the
        // subscribers and always delegates to the most recent live instance.
        const facade = {
          apiVersion: 1,
          get version() { return current().version; },
          getState() { return current().getState(); },
          getPrefs() { return current().getPrefs(); },
          subscribe(listener) {
            if (typeof listener !== 'function') throw new TypeError('NITRO WRAITH listener must be a function');
            const handler = (event) => {
              try {
                listener(event.detail);
              } catch {
                /* an external integration cannot break the panel heartbeat */
              }
            };
            top.addEventListener('nitro-wraith:state', handler);
            try {
              listener(facade.getState());
            } catch {
              /* the initial snapshot is informational */
            }
            return () => top.removeEventListener('nitro-wraith:state', handler);
          },
        };
        Object.defineProperty(facade, '__wraithFacade', { value: true });
        top.NitroWraith = Object.freeze(facade);
      }
    }
  } catch {
    /* cross-origin: the local API stays available in the frame */
  }

  // Contract with the parent window: a small status summary, so the queue does
  // not press "Race Again" while the typer is working.
  function publishState() {
    publishWraithState();
    try {
      if (window.top === window) return;
      window.top.__ntaFrame = {
        mode: MODE,
        pace: session.pace,
        paused: session.paused,
        stopped: session.stopped,
        running: session.running,
        typing: session.typing,
        breakUntil: session.breakUntil,
        chars: session.chars,
        standby: standbyActive(), // another copy holds the keyboard
        instance: INSTANCE_ID,   // two alternating ids = two live typers
        at: Date.now(),
      };
    } catch {
      /* inaccessible frame: the queue gets no signal and does not act */
    }
  }

  /* --------------------------------------------------------------------------
   * Season tracker
   *
   * The /season page renders the active tier in React. The state does not
   * travel in the HTML (it is a shell), so the snapshot is taken THERE, where
   * the DOM is already hydrated, and saved so the race panel reads it later.
   * The exact XP comes from the component props; if React changes shape, the
   * parser keeps the visible tier and percentage instead of inventing them.
   * ------------------------------------------------------------------------ */
  function seasonClean(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function seasonFiberProps(node) {
    if (!node) return null;
    let fiber = null;
    try {
      const key = Object.keys(node).find((name) => name.startsWith('__reactFiber$'));
      fiber = key ? node[key] : null;
    } catch {
      return null;
    }
    for (let depth = 0; depth < 30 && fiber; depth++) {
      const props = fiber.memoizedProps;
      if (props && typeof props === 'object'
        && props.userSeasonExperience !== null && props.userSeasonExperience !== undefined
        && Number.isFinite(Number(props.userSeasonExperience))) {
        return props;
      }
      fiber = fiber.return;
    }
    return null;
  }

  function seasonDateRange(text, now = Date.now()) {
    const match = String(text || '').match(/([A-Z][a-z]{2})\s+(\d{1,2})\s*[-–]\s*([A-Z][a-z]{2})\s+(\d{1,2})/);
    if (!match) return { endsAt: null, endsText: '' };
    const year = new Date(now).getFullYear();
    const start = Date.parse(`${match[1]} ${match[2]}, ${year} 00:00:00`);
    let endsAt = Date.parse(`${match[3]} ${match[4]}, ${year} 23:59:59`);
    if (!Number.isFinite(start) || !Number.isFinite(endsAt)) return { endsAt: null, endsText: '' };
    if (endsAt < start) endsAt = Date.parse(`${match[3]} ${match[4]}, ${year + 1} 23:59:59`);
    return {
      endsAt: Number.isFinite(endsAt) ? endsAt : null,
      endsText: `${match[3]} ${match[4]}`,
    };
  }

  function parseSeasonPage(root = document) {
    const scope = root && typeof root.querySelector === 'function' ? root : document;
    const card = scope.querySelector('.seasonReward.is-selected, .seasonReward--free.is-selected');
    if (!card) return null;

    const tier = Number(seasonClean((card.querySelector('.seasonReward-tier') || {}).textContent));
    if (!Number.isFinite(tier) || tier <= 0) return null;

    const fill = card.querySelector('.prog-barFill') || card.querySelector('.prog-points');
    const rawProgress = fill ? (fill.style.width || fill.style.left || '') : '';
    const progress = Number.parseFloat(rawProgress);
    const props = seasonFiberProps(card.querySelector('.prog-points') || card) || {};

    const rawXp = props.userSeasonExperience;
    const xp = rawXp !== null && rawXp !== undefined && Number.isFinite(Number(rawXp))
      ? Math.max(0, Math.round(Number(rawXp)))
      : null;
    const rawNext = props.experience;
    const nextXp = rawNext !== null && rawNext !== undefined && Number.isFinite(Number(rawNext))
      ? Math.max(0, Math.round(Number(rawNext)))
      : null;
    const season = props.season && typeof props.season === 'object' ? props.season : {};
    const seasonID = season.seasonID !== null && season.seasonID !== undefined && Number.isFinite(Number(season.seasonID))
      ? Number(season.seasonID)
      : null;

    const nameNode = scope.querySelector('.season-header h1, .season-head h1, h1');
    const seasonName = seasonClean(nameNode && nameNode.textContent)
      || seasonClean((scope.querySelector('.seasonTeaser') || {}).textContent)
      || 'Season';
    const teaser = scope.querySelector('.seasonTeaser');
    const dates = seasonDateRange(teaser && teaser.textContent);

    const boot = seasonBoot();
    const levels = boot.levels || SEASON_LEVELS_DEFAULT;
    const totalRewards = Math.max(1, Math.floor(Number(boot.active && boot.active.totalRewards) || 35));
    const computed = xp !== null ? seasonTierForXp(xp, levels, totalRewards) : null;
    return {
      v: 2,
      at: Date.now(),
      auto: false,
      source: 'page',
      seasonID,
      seasonName,
      // The selected prize is NEXT, not the current tier: with 76,701
      // XP the page marks T7 at 90,000 and the current level is T6 (70,000).
      tier: computed ? computed.tier : Math.max(1, tier - 1),
      nextTier: computed ? computed.nextTier : tier,
      progress: computed
        ? Math.round(computed.progress)
        : (Number.isFinite(progress)
          ? Math.max(0, Math.min(100, progress))
          : Math.max(0, Math.min(100, Number(props.progress) || 0))),
      xp,
      currentXp: computed ? computed.currentXp : null,
      nextXp: computed ? computed.nextXp : nextXp,
      levels,
      totalRewards,
      endsAt: dates.endsAt,
      endsText: dates.endsText,
    };
  }

  const SEASON_LEVELS_DEFAULT = {
    startingLevels: 3,
    experiencePerStartingLevel: 10000,
    experiencePerAchievementLevel: 20000,
    experiencePerExtraLevels: 40000,
    extraLevelReward: 100000,
  };
  let seasonUserAt = 0;

  // The level config and the active season already come in the bootstrap of
  // any Nitro Type page. The race framework also has it,
  // so there is no need to open /season to know the thresholds.
  function seasonBoot() {
    try {
      if (typeof window.NTBOOTSTRAP !== 'function') return {};
      const data = window.NTBOOTSTRAP();
      if (!data || typeof data !== 'object') return {};
      const list = Array.isArray(data.ACTIVE_SEASONS) ? data.ACTIVE_SEASONS : [];
      const now = Date.now() / 1000;
      const active = list.find((item) => item
        && Number(item.startStamp) <= now && Number(item.endStamp) > now) || list[0] || null;
      return {
        active,
        levels: data.SEASON_LEVELS && typeof data.SEASON_LEVELS === 'object' ? data.SEASON_LEVELS : null,
      };
    } catch {
      return {};
    }
  }

  // XP of the threshold of a level. With the actual config: 1=0, 2=10k, 3=20k, 4=30k,
  // 5=50k, 6=70k, 7=90k... which is exactly what the page says.
  function seasonLevelXp(level, levels = SEASON_LEVELS_DEFAULT) {
    const start = Math.max(1, Math.floor(Number(levels.startingLevels) || 3));
    const startCost = Math.max(0, Number(levels.experiencePerStartingLevel) || 10000);
    const achCost = Math.max(0, Number(levels.experiencePerAchievementLevel) || 20000);
    const n = Math.max(1, Math.floor(Number(level) || 1));
    if (n <= start) return (n - 1) * startCost;
    return start * startCost + (n - start - 1) * achCost;
  }

  function seasonTierForXp(xp, levels = SEASON_LEVELS_DEFAULT, totalRewards = 35) {
    const value = Math.max(0, Math.floor(Number(xp) || 0));
    const max = Math.max(1, Math.floor(Number(totalRewards) || 35));
    let tier = 1;
    while (tier < max && value >= seasonLevelXp(tier + 1, levels)) tier += 1;

    const currentXp = seasonLevelXp(tier, levels);
    const nextXp = tier < max ? seasonLevelXp(tier + 1, levels) : null;
    const span = nextXp === null ? 0 : nextXp - currentXp;
    const progress = span > 0
      ? Math.max(0, Math.min(100, ((value - currentXp) / span) * 100))
      : 100;
    return { tier, nextTier: nextXp === null ? null : tier + 1, currentXp, nextXp, progress };
  }

  function seasonEndText(stamp) {
    const value = Number(stamp);
    if (!Number.isFinite(value) || value <= 0) return '';
    try {
      return new Date(value * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  }

  // The season XP the game persists in `persist:nt`. It is not
  // playerExperience (lifetime): this is the `experience` the server uses for the
  // active prize. It can come as an object or as JSON nested in `user`.
  // `persist:nt` is the whole site state (tens or hundreds of KB). A JSON.parse
  // every 5 s is noticeable on the main thread, and the panel only needs to know
  // whether XP changed. It searches the raw text, just like the Season snapshot:
  // if the game writes again, the text changes and is reread.
  let userCacheRaw = null;
  let userCacheXp = null;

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

  function seasonUserXp() {
    const raw = disk.get(KEYS.ntUser, '');
    if (raw === userCacheRaw) return userCacheXp;
    userCacheRaw = raw;
    perfCounters.userParses += raw ? 1 : 0;
    userCacheXp = raw ? parseNtUserXp(raw) : null;
    return userCacheXp;
  }

  // The card is repainted every 500 ms and this would run JSON.parse on every
  // tick. There is a cache for the raw localStorage text: if the snapshot changes
  // (another tab, seasonRefreshFromUser), the text changes and is read again.
  let seasonCacheRaw = null;
  let seasonCacheSnap = null;

  function seasonRead() {
    try {
      const raw = disk.get(KEYS.season, '');
      if (raw === seasonCacheRaw) return seasonCacheSnap;
      seasonCacheRaw = raw;
      if (!raw) {
        seasonCacheSnap = null;
        return null;
      }
      const snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object' || !Number.isFinite(Number(snap.tier))) {
        seasonCacheSnap = null;
        return null;
      }

      // Snapshots from 7.51.0 saved the selected prize tier (the next one). They are
      // normalized to the current level without another visit, and the migration is
      // saved so the calculation does not repeat on every tick.
      let migrated = false;
      if (!Number.isFinite(Number(snap.nextTier)) && Number.isFinite(Number(snap.xp))) {
        const levels = snap.levels && typeof snap.levels === 'object'
          ? snap.levels : SEASON_LEVELS_DEFAULT;
        const total = Math.max(1, Math.floor(Number(snap.totalRewards) || 35));
        const computed = seasonTierForXp(snap.xp, levels, total);
        snap.tier = computed.tier;
        snap.nextTier = computed.nextTier;
        snap.progress = Math.round(computed.progress);
        snap.currentXp = computed.currentXp;
        if (computed.nextXp !== null) snap.nextXp = computed.nextXp;
        migrated = true;
      }
      if (migrated) {
        const text = JSON.stringify(snap);
        disk.set(KEYS.season, text);
        seasonCacheRaw = text;
      }
      seasonCacheSnap = snap;
      return snap;
    } catch {
      seasonCacheRaw = null;
      seasonCacheSnap = null;
      return null;
    }
  }

  // Update the card with the XP the game already saves after each race, without
  // an iframe, a tab, or waiting for someone to open Season.
  function seasonRefreshFromUser(force = false) {
    const now = Date.now();
    if (!force && now - seasonUserAt < 5000) return seasonRead();
    seasonUserAt = now;

    const xp = seasonUserXp();
    if (xp === null) return seasonRead();

    const boot = seasonBoot();
    const active = boot.active;
    let snap = seasonRead();

    // A new season resets XP: the old snapshot cannot override it.
    if (snap && active && snap.seasonID && Number(snap.seasonID) !== Number(active.seasonID)) snap = null;
    // If storage is newer than the snapshot, XP is not moved backwards.
    if (!force && snap && Number.isFinite(Number(snap.xp)) && xp < Number(snap.xp)) return snap;

    const levels = boot.levels || (snap && snap.levels) || SEASON_LEVELS_DEFAULT;
    const totalRewards = Math.max(1, Math.floor(
      Number(active && active.totalRewards) || Number(snap && snap.totalRewards) || 35,
    ));
    const computed = seasonTierForXp(xp, levels, totalRewards);
    const seasonID = Number(active && active.seasonID) || Number(snap && snap.seasonID) || null;
    const seasonName = (active && active.name) || (snap && snap.seasonName) || 'Season';
    const endsAt = Number(active && active.endStamp)
      ? Number(active.endStamp) * 1000
      : (snap && snap.endsAt) || null;
    const endsText = (active && seasonEndText(active.endStamp)) || (snap && snap.endsText) || '';

    const next = {
      v: 2,
      at: now,
      auto: true,
      source: 'user',
      seasonID,
      seasonName,
      tier: computed.tier,
      nextTier: computed.nextTier,
      progress: Math.round(computed.progress),
      xp,
      currentXp: computed.currentXp,
      nextXp: computed.nextXp,
      levels,
      totalRewards,
      endsAt,
      endsText,
    };

    if (snap && snap.auto && snap.tier === next.tier && snap.nextTier === next.nextTier
      && snap.xp === next.xp && snap.seasonName === next.seasonName
      && snap.endsAt === next.endsAt) {
      return snap;
    }

    if (!disk.set(KEYS.season, JSON.stringify(next))) return snap || next;
    if (panel && panel.refs) panel.seasonSig = '';
    return next;
  }

  function seasonXpText(value) {
    return Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))).toLocaleString() : '—';
  }

  // "1.2k" / "950": Rhythm and projection fit in one row of the panel.
  function seasonXpShort(value) {
    const n = Math.max(0, Math.round(Number(value) || 0));
    if (n < 1000) return String(n);
    const k = n / 1000;
    return `${Math.round(k)}k`;
  }

  // XP per active day over the last week. The current day does not count: a
  // half-finished day has half its XP and would sink the average. Only when no day
  // has closed is today used. Without XP it returns null and the row invents
  // nothing.
  function seasonDailyXp(days = 7) {
    const cutoff = Date.now() - Math.max(1, days) * 86400000;
    const todayDate = todayKey();
    const byDate = new Map();
    for (const day of dayHistoryRead()) {
      const at = Date.parse(`${day.date}T12:00:00`);
      if (!Number.isFinite(at) || at < cutoff || !(Number(day.xp) > 0)) continue;
      if (day.date === todayDate) continue;
      byDate.set(day.date, Number(day.xp));
    }
    if (!byDate.size) {
      const today = todayRead();
      // The current day only counts as a full day if it lasts at least 4 hours:
      // 10 minutes of running would overestimate the pace and claim the prize is
      // closer than it is.
      const first = Number(today.firstAt) || 0;
      const age = first > 0 ? Date.now() - first : 0;
      if (Number(today.xp) > 0 && age >= 4 * 3600000) byDate.set(today.date, Number(today.xp));
    }
    if (!byDate.size) return null;
    const total = [...byDate.values()].reduce((sum, value) => sum + value, 0);
    return { days: byDate.size, xp: total, perDay: Math.round(total / byDate.size) };
  }

  // Projection to the end of the season at the real pace. `needed` is the
  // minimum daily XP to reach the next prize before it ends.
  function seasonPace(snap, now = Date.now()) {
    if (!snap || !Number.isFinite(Number(snap.xp)) || !Number.isFinite(Number(snap.nextXp))) return null;
    const left = Math.max(0, Number(snap.nextXp) - Number(snap.xp));
    if (left <= 0) {
      return { status: 'done', left: 0, daysLeft: null, perDay: null, projected: null, needed: 0, short: 0 };
    }
    if (!Number.isFinite(Number(snap.endsAt)) || Number(snap.endsAt) <= 0) {
      return { status: 'unknown', left, daysLeft: null, perDay: null, projected: null, needed: 0, short: 0 };
    }

    const daysLeft = Math.max(0, Math.ceil((Number(snap.endsAt) - now) / 86400000));
    if (daysLeft <= 0) {
      return { status: 'over', left, daysLeft: 0, perDay: null, projected: 0, needed: 0, short: left };
    }

    const daily = seasonDailyXp();
    if (!daily) {
      return {
        status: 'unknown', left, daysLeft, perDay: null, projected: null,
        needed: Math.ceil(left / daysLeft), short: 0,
      };
    }

    const projected = Math.round(daily.perDay * daysLeft);
    return {
      status: projected >= left ? 'ontrack' : 'short',
      left,
      daysLeft,
      perDay: daily.perDay,
      projected,
      needed: Math.ceil(left / daysLeft),
      short: Math.max(0, left - projected),
    };
  }

  // XP average per race over the last ten: the only honest basis for "how many
  // races are left?" Without history it falls back to today's summary.
  function seasonXpPerRace() {
    let list = [];
    try { list = JSON.parse(disk.get(KEYS.history, '[]')); } catch { list = []; }
    const xp = (Array.isArray(list) ? list : [])
      .map((race) => Number(race && race.xp))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (xp.length) return Math.max(1, Math.round(xp.reduce((sum, value) => sum + value, 0) / xp.length));
    const today = todayRead();
    if (today.races > 0 && today.xp > 0) return Math.max(1, Math.round(today.xp / today.races));
    return null;
  }

  // The same phrases for the card and the garage: one place decides when there
  // is a rush (three days or less, under 5k XP or a low pace).
  function seasonAlertText(snap) {
    if (!snap) return [];
    const alerts = [];
    const xp = Number(snap.xp);
    const nextXp = Number(snap.nextXp);
    const left = Number.isFinite(xp) && Number.isFinite(nextXp) ? Math.max(0, nextXp - xp) : null;
    let daysLeft = null;
    if (Number.isFinite(Number(snap.endsAt)) && Number(snap.endsAt) > 0) {
      daysLeft = Math.ceil((Number(snap.endsAt) - Date.now()) / 86400000);
    }
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 3) {
      alerts.push(daysLeft === 0 ? 'Season ends today' : `Season ends in ${daysLeft}d`);
    }
    if (left !== null && left > 0 && left < 5000) {
      alerts.push(`${left.toLocaleString()} XP to next reward`);
    }
    const pace = seasonPace(snap);
    if (pace && pace.status === 'short' && pace.daysLeft >= 1 && pace.needed > 0) {
      alerts.push(`≈ ${seasonXpShort(pace.needed)} XP/day to reach T${Number(snap.nextTier) || 'next'}`);
    }
    return alerts;
  }

  let seasonPaintAt = 0;

  function paintSeason(force = false) {
    if (!panel.refs || !panel.refs.seasonName) return;
    const snap = seasonRead();
    // A cheap signature avoids calculating pace and reading history on every panel
    // tick. With equal data it is enough to refresh every 15 s (the daily rate does
    // not change from tick to tick); if new XP arrives, `snap.at` changes and the
    // card is repainted immediately.
    const baseSig = snap
      ? `${snap.at}|${snap.tier}|${snap.nextTier}|${snap.progress}|${snap.xp}|${snap.nextXp}|${snap.endsAt}`
      : 'empty';
    const now = Date.now();
    if (!force && panel.seasonBaseSig === baseSig && now - seasonPaintAt < 15000) return;
    panel.seasonBaseSig = baseSig;
    seasonPaintAt = now;

    const pace = seasonPace(snap);
    const perRace = seasonXpPerRace();
    const leftToNext = snap && Number.isFinite(Number(snap.xp)) && Number.isFinite(Number(snap.nextXp))
      ? Math.max(0, Number(snap.nextXp) - Number(snap.xp))
      : null;
    const racesLeft = leftToNext !== null && perRace ? Math.ceil(leftToNext / perRace) : null;
    const sig = snap
      ? `${snap.at}|${snap.tier}|${snap.nextTier}|${snap.progress}|${snap.xp}|${snap.nextXp}|${snap.endsAt}|${pace ? `${pace.status}:${pace.perDay}` : '-'}|${racesLeft}`
      : 'empty';
    if (panel.seasonSig === sig) return;
    panel.seasonSig = sig;

    if (panel.refs.seasonAlert) {
      panel.refs.seasonAlert.style.display = 'none';
      panel.refs.seasonAlert.textContent = '';
    }

    const empty = !snap;
    if (panel.refs.seasonCard) panel.refs.seasonCard.classList.toggle('is-empty', empty);
    if (empty) {
      setText(panel.refs.seasonTag, 'no snapshot');
      setText(panel.refs.seasonName, 'Season');
      setText(panel.refs.seasonTier, '—');
      setText(panel.refs.seasonXp, '—');
      setText(panel.refs.seasonNext, '—');
      setText(panel.refs.seasonRaces, '—');
      setText(panel.refs.seasonPace, '—');
      setText(panel.refs.seasonEnds, '—');
      setText(panel.refs.seasonNote, 'Waiting for your account XP...');
      if (panel.refs.seasonFill) panel.refs.seasonFill.style.transform = 'scaleX(0)';
      return;
    }

    const progress = Math.max(0, Math.min(100, Number(snap.progress) || 0));
    const xp = snap.xp !== null && snap.xp !== undefined && Number.isFinite(Number(snap.xp)) ? Number(snap.xp) : null;
    const nextXp = snap.nextXp !== null && snap.nextXp !== undefined && Number.isFinite(Number(snap.nextXp)) ? Number(snap.nextXp) : null;
    const tier = Number(snap.tier);

    setText(panel.refs.seasonTag, `T${tier} · ${Math.round(progress)}%`);
    setText(panel.refs.seasonName, snap.seasonName || 'Season');
    setText(panel.refs.seasonTier, `T${tier}`);
    setText(panel.refs.seasonXp, xp !== null && nextXp !== null
      ? `${seasonXpText(xp)} / ${seasonXpText(nextXp)} XP`
      : (xp !== null ? `${seasonXpText(xp)} XP` : '—'));

    const left = xp !== null && nextXp !== null ? Math.max(0, nextXp - xp) : null;
    setText(panel.refs.seasonNext, left !== null
      ? `${seasonXpText(left)} XP to go`
      : (nextXp !== null ? `at ${seasonXpText(nextXp)} XP` : '—'));

    // How many races fit at that XP pace, using the average of the last ten.
    // Without history it cannot invent: it shows a placeholder.
    setText(panel.refs.seasonRaces, racesLeft !== null ? `≈ ${racesLeft} races` : '—');
    if (panel.refs.seasonRaces) {
      setTitle(panel.refs.seasonRaces, racesLeft !== null
        ? `${seasonXpText(left)} XP left at about ${seasonXpText(perRace)} XP per race in the last races.`
        : 'Run a race to estimate how many races the next reward needs.');
    }

    // The actual pace of the week, projected over the remaining days: it says
    // whether the next prize is within reach and how much is left per day if not.
    let paceText = '—';
    let paceTitle = 'No daily XP yet: run a few races to project the season.';
    if (pace && pace.status === 'done') {
      paceText = 'max tier';
      paceTitle = 'Every reward of this season is already unlocked.';
    } else if (pace && pace.status === 'over') {
      paceText = 'season over';
      paceTitle = 'The season already ended; this card keeps the last snapshot.';
    } else if (pace && pace.status === 'ontrack') {
      paceText = `${seasonXpShort(pace.perDay)}/day · on pace`;
      paceTitle = `${seasonXpShort(pace.perDay)} XP/day over ${pace.daysLeft}d projects ${seasonXpShort(pace.projected)} XP: the next reward is in reach.`;
    } else if (pace && pace.status === 'short') {
      paceText = `${seasonXpShort(pace.perDay)}/day · ${seasonXpShort(pace.short)} short`;
      paceTitle = `${seasonXpShort(pace.left)} XP left in ${pace.daysLeft}d: ${seasonXpShort(pace.perDay)}/day projects ${seasonXpShort(pace.projected)}, ${seasonXpShort(pace.short)} short of the next reward.`;
    }
    setText(panel.refs.seasonPace, paceText);
    if (panel.refs.seasonPace) setTitle(panel.refs.seasonPace, paceTitle);

    let ends = snap.endsText ? `ends ${snap.endsText}` : '—';
    let daysLeft = null;
    if (snap.endsAt !== null && snap.endsAt !== undefined && Number.isFinite(Number(snap.endsAt))) {
      daysLeft = Math.ceil((Number(snap.endsAt) - Date.now()) / 86400000);
      if (daysLeft <= 0) ends = 'ended';
      else if (daysLeft <= 30) ends += ` · ${daysLeft}d`;
    }
    setText(panel.refs.seasonEnds, ends);
    setText(panel.refs.seasonNote, snap.auto
      ? 'auto · account XP'
      : `snapshot ${elapsedText(snap.at, true)} · open Season to refresh`);
    if (panel.refs.seasonFill) {
      const scale = `scaleX(${(progress / 100).toFixed(4)})`;
      if (panel.refs.seasonFill.style.transform !== scale) panel.refs.seasonFill.style.transform = scale;
    }

    // It only warns when there is a real rush: three days or less of the season,
    // less than 5,000 XP for the next prize or a pace that is not enough.
    const alerts = seasonAlertText(snap);
    if (panel.refs.seasonAlert) {
      panel.refs.seasonAlert.textContent = alerts.join(' · ');
      panel.refs.seasonAlert.style.display = alerts.length ? '' : 'none';
    }
  }

  function captureSeasonPage() {
    let saved = false;
    const take = () => {
      const snap = parseSeasonPage(document);
      if (!snap) return false;
      try {
        disk.set(KEYS.season, JSON.stringify(snap));
      } catch {
        return false;
      }
      if (!saved) {
        saved = true;
        log(`Season captured: ${snap.seasonName}, T${snap.tier}${snap.nextTier ? ` (next T${snap.nextTier})` : ''}, ${snap.xp === null ? 'XP unknown' : `${snap.xp.toLocaleString()} XP`}.`);
      }
      return true;
    };

    if (take()) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (take() || tries >= 20) clearInterval(timer);
    }, 500);
    setTimeout(() => clearInterval(timer), 12000);
  }

  // Context is a derivation of the actual state, not a second driver.
  // Precedence matters: a blocked account should not merely look stopped, and a
  // break takes precedence over any garage wait.
  function derivePanelContext(input = {}) {
    const now = Number(input.now) || Date.now();
    if (input.banned) {
      return { key: 'banned', title: 'Account blocked', detail: 'Clear the ban in the garage before racing again.', pill: 'BAN' };
    }
    if (input.offline) {
      return { key: 'offline', title: 'Waiting for network', detail: 'The queue resumes when the connection returns.', pill: 'OFFLINE' };
    }
    if (Number(input.blockedUntil) > now) {
      const left = Math.max(1, Math.ceil((Number(input.blockedUntil) - now) / 60000));
      return { key: 'blocked', title: 'Cooling down', detail: `Site block clears in about ${left} min.`, pill: 'BLOCKED' };
    }
    if (input.stopped) {
      return { key: 'stopped', title: 'Stopped', detail: input.reason || 'Press Resume when you are ready.', pill: 'STOPPED' };
    }
    if (input.stopAfterRace) {
      return { key: 'stopped', title: 'Stopping after this race', detail: 'The current race finishes before the queue stops.', pill: 'PENDING' };
    }
    if (Number(input.breakUntil) > now) {
      const left = Math.max(1, Math.ceil((Number(input.breakUntil) - now) / 60000));
      return { key: 'break', title: 'Taking a human break', detail: `Next race in about ${left} min.`, pill: 'BREAK' };
    }
    if (input.paused) {
      return { key: 'paused', title: 'Typing paused', detail: 'Resume now or wait for the short auto-resume.', pill: 'PAUSED' };
    }
    if (input.typing) {
      return { key: 'running', title: 'Race in progress', detail: 'Pace and accuracy are following this account.', pill: 'LIVE' };
    }
    if (input.activeGate) {
      return { key: 'scheduled', title: 'Outside active hours', detail: `The queue opens at ${input.activeGate.nextText || 'the next window'}.`, pill: 'SCHEDULED' };
    }
    if (input.dailyReached || input.limitReached) {
      return { key: 'limit', title: 'Session complete', detail: input.reason || 'A fresh session is ready when you resume.', pill: 'LIMIT' };
    }
    return { key: 'waiting', title: 'Ready when you are', detail: 'The queue is waiting for the next race.', pill: 'AUTO' };
  }

  function currentPanelContext() {
    const now = Date.now();
    return derivePanelContext({
      now,
      banned: terminalBanActive(),
      offline: !onlineNow(),
      blockedUntil: siteBlockedUntil(),
      stopped: session.stopped,
      stopAfterRace: session.stopAfterRace,
      breakUntil: session.breakUntil,
      paused: session.paused,
      typing: session.typing,
      activeGate: activeGate(now),
      dailyReached: dailyLimitReached(),
      limitReached: limitReached(),
      reason: capReason(),
    });
  }

  function paintPanelContext(context) {
    if (!panel.root || !panel.refs.contextBanner) return;
    const next = context || currentPanelContext();
    if (panel.root.dataset.context !== next.key) panel.root.dataset.context = next.key;
    if (panel.refs.contextBanner.dataset.context !== next.key) panel.refs.contextBanner.dataset.context = next.key;
    setText(panel.refs.contextTitle, next.title);
    setText(panel.refs.contextDetail, next.detail);
  }

  // The only thing visible with the panel folded. The rest of the panel stays as
  // is and is fully repainted when expanded, not on every beat.
  function paintPanelActions() {
    const pauseLeft = session.paused && session.pauseEndsAt
      ? Math.max(0, Math.ceil((session.pauseEndsAt - Date.now()) / 1000))
      : 0;
    setText(panel.refs.toggle, session.paused
      ? (pauseLeft ? `Resume · ${pauseLeft}` : 'Resume')
      : 'Pause');
    if (panel.refs.toggle && panel.refs.toggle.disabled !== session.stopped) {
      panel.refs.toggle.disabled = session.stopped;
    }
    if (panel.refs.stop) {
      const pending = session.stopAfterRace ? 'true' : 'false';
      if (panel.refs.stop.dataset.pending !== pending) panel.refs.stop.dataset.pending = pending;
      setText(panel.refs.stop, session.stopped ? 'Resume' : 'Stop');
      const title = session.stopped && terminalBanActive()
        ? 'Account banned: clear the stop in the garage before racing again'
        : session.stopped
          ? 'Resume now · Alt+A (daily budget and active hours still apply)'
          : 'Stop after the current race · Alt+S';
      if (panel.refs.stop.title !== title) setTitle(panel.refs.stop, title);
      if (panel.refs.stop.disabled !== false) panel.refs.stop.disabled = false;
    }
  }

  // While waiting there is no race to follow: 2 s is enough for the clock and the
  // state. During typing it returns to 1 s so the panel does not miss a visible
  // race change. Live reading (WPM, accuracy, clock and progress) runs separately
  // at 4 Hz: these two seconds are for the full cards, not the scoreboard.
  function panelPaintEveryMs() {
    return session.typing ? 1000 : 2000;
  }

  // Short window of accepted characters: measures the pace of NOW, not the
  // race average. It is sampled from the 250 ms heartbeat and never touches the
  // game state or reads the DOM again.
  const LIVE_PACE_WINDOW_MS = 6000;
  const LIVE_PACE_MIN_MS = 3000;
  const LIVE_PACE_MIN_CHARS = 3;
  let liveRecentSamples = [];
  let liveRecentKey = '';

  // Pure: the two figures come from the same sample window, so the WPM
  // and recent accuracy always describe the same characters. The
  // accuracy uses the game formula (errors / keystrokes) and not the accumulated one.
  function liveRecentFrom(samples) {
    if (!Array.isArray(samples) || samples.length < 2) return null;
    const first = samples[0];
    const end = samples[samples.length - 1];
    const minutes = (end.at - first.at) / 60000;
    const typed = end.typed - first.typed;
    if (!(minutes > 0) || minutes < LIVE_PACE_MIN_MS / 60000) return null;
    if (!(typed >= LIVE_PACE_MIN_CHARS)) return null;
    const errors = end.errors - first.errors;
    return {
      pace: (typed / 5) / minutes,
      accuracy: Number.isFinite(errors)
        ? clamp((1 - errors / typed) * 100, 0, 100)
        : null,
    };
  }

  function liveRecentNow(now = Date.now()) {
    const key = `${session.startedAt}:${session.endedAt}`;
    if (key !== liveRecentKey) {
      liveRecentKey = key;
      liveRecentSamples = [];
    }
    const typed = Math.max(0, session.chars - session.nitroChars);
    const errors = Math.max(0, Number(session.errors) || 0);
    // After a pause longer than the window the old sample does not drag: the new
    // streak starts from the first key accepted when you return.
    if (liveRecentSamples.length
      && now - liveRecentSamples[liveRecentSamples.length - 1].at > LIVE_PACE_WINDOW_MS) {
      liveRecentSamples = [];
    }
    const last = liveRecentSamples[liveRecentSamples.length - 1];
    if (!last || last.typed !== typed || last.errors !== errors) {
      liveRecentSamples.push({ at: now, typed, errors });
    }
    const horizon = now - LIVE_PACE_WINDOW_MS;
    while (liveRecentSamples.length > 2 && liveRecentSamples[0].at < horizon) liveRecentSamples.shift();
    return liveRecentFrom(liveRecentSamples);
  }

  function paintLiveNumbers(measured, wpm, acc, siteSourced = false) {
    const showSite = Boolean(measured && siteSourced);
    // Realised WPM of this race from the typed characters and the race clock,
    // next to the fixed target. Outside 5% is said in words on the row.
    const realised = typeof wpmNow === 'function' ? wpmNow() : 0;
    const raceTarget = sessionTargetWpm();
    setText(panel.refs.raceRealised, realised > 0 ? wpmInt(realised) : '—');
    const outside = realised > 0 && raceTarget > 0 && Math.abs(realised - raceTarget) > raceTarget * 0.05;
    const misses = session.typing && !session.endedAt ? session.missStreak | 0 : 0;
    const recentNow = liveRecentNow();
    const drop = recentNow ? paceDropPct(recentNow.pace, raceTarget) : null;
    const paceNote = drop !== null
      ? `pace -${drop}%`
      : realised > 0
        ? (raceTarget > 0 ? (outside ? `outside ±5% of ${raceTarget}` : `in band of ${raceTarget}`) : 'measured')
        : 'waiting for keys';
    setText(panel.refs.raceRealisedNote, misses > 0 ? `${paceNote} · ${missRunText(misses)}` : paceNote);
    if (panel.refs.raceRealisedNote) {
      const state = drop !== null || misses >= 3 ? 'warn' : realised > 0 ? (outside ? 'warn' : 'ok') : 'idle';
      if (panel.refs.raceRealisedNote.dataset.state !== state) {
        panel.refs.raceRealisedNote.dataset.state = state;
      }
      setTitle(panel.refs.raceRealisedNote, drop !== null
        ? `Recent pace is ${drop}% under the ${raceTarget} WPM target. Keep the next keys steady; the target does not change.`
        : misses > 0
          ? `Wrong keys in a row: ${misses}. Worst this race: ${session.missWorst | 0}. A correct key clears the run.`
          : 'Realised pace against the target for this race. The band is five percent either side.');
    }
    flashValue(panel.refs.live, showSite ? wpmInt(wpm) : '—');
    flashValue(panel.refs.acc, showSite ? `${Math.round(acc)}%` : '—');
    setText(panel.refs.liveWpmLabel, 'site wpm');
    setGood(panel.refs.live, showSite ? wpm >= sessionTargetWpm() * 0.95 : null);
    setGood(panel.refs.acc, showSite ? Math.round(acc) >= Math.round(sessionTargetAccuracy()) : null);
    setTitle(panel.refs.live, showSite
      ? 'Current WPM exactly as the Nitro Type race HUD prints it.'
      : 'The Nitro Type HUD has not printed a WPM yet. The panel does not substitute the engine estimate; the log keeps it for comparison.');
    setTitle(panel.refs.acc, showSite
      ? 'Accuracy exactly as the Nitro Type race HUD prints it, rounded to a whole percent.'
      : 'The Nitro Type HUD has not printed an accuracy yet. The panel does not substitute an engine estimate.');

    // Freshness: how long since the game accepted the last key. If the race is
    // still alive but the numbers do not move, it is reported in amber and the two
    // recent figures are hidden rather than shown as live telemetry.
    const racing = Boolean(session.typing && !session.endedAt);
    const acceptedAt = Number(session.lastAcceptedAt) || 0;
    const age = acceptedAt ? Math.max(0, Date.now() - acceptedAt) : null;
    const stale = racing && age !== null && age > 2500;
    const frozenWarning = `No accepted key for ${Math.round(Math.max(0, age || 0) / 1000)} s while the race is live: the readout is frozen, not current.`;

    const recent = liveRecentNow();
    const recentPace = recent ? recent.pace : null;
    const recentAcc = recent ? recent.accuracy : null;
    flashValue(panel.refs.liveNow, stale || recentPace === null ? '—' : wpmInt(recentPace));
    flashValue(panel.refs.liveNowAcc, stale || recentAcc === null ? '—' : `${Math.round(recentAcc)}%`);
    setGood(panel.refs.liveNow, stale ? false : null);
    setGood(panel.refs.liveNowAcc,
      stale ? false : recentAcc === null ? null : recentAcc >= sessionTargetAccuracy());
    setTitle(panel.refs.liveNow, stale
      ? frozenWarning
      : recentPace === null
        ? `Recent pace: needs at least ${LIVE_PACE_MIN_MS / 1000} seconds and a few accepted keys inside the last ${LIVE_PACE_WINDOW_MS / 1000} seconds.`
        : `Recent pace: ${Math.round(recentPace)} WPM over the last ${LIVE_PACE_WINDOW_MS / 1000} seconds of accepted keys. The session row is the cumulative average.`);
    setTitle(panel.refs.liveNowAcc, stale
      ? frozenWarning
      : recentAcc === null
        ? `Recent accuracy: needs at least ${LIVE_PACE_MIN_MS / 1000} seconds and a few accepted keys inside the last ${LIVE_PACE_WINDOW_MS / 1000} seconds.`
        : `Recent accuracy: ${Math.round(recentAcc)}% over the last ${LIVE_PACE_WINDOW_MS / 1000} seconds of accepted keys (errors / typed, the game formula). The accuracy above is cumulative.`);

    let ageText = '—';
    if (session.endedAt) ageText = 'final';
    else if (age !== null && (racing || measured)) {
      ageText = stale ? `stalled ${Math.round(age / 1000)}s` : `${Math.round(age / 1000)}s`;
    }
    setText(panel.refs.liveAge, ageText);
    setGood(panel.refs.liveAge, stale ? false : null);
    setTitle(panel.refs.liveAge, stale
      ? frozenWarning
      : 'Data age: seconds since the game accepted the last key. Refreshed four times per second; amber means the race has gone quiet.');
    return { pace: recentPace, accuracy: recentAcc, stale };
  }

  /* --------------------------------------------------------------------------
   * Race focus and rhythm chart
   * ------------------------------------------------------------------------ */
  // The focus strip answers three questions during the race without forcing you
  // to look at the table: am I still going, how much is left, and what pace to
  // hold. aria-live lives in a separate region and only changes in sections
  // (quarters of the race), so it does not announce a phrase for every key.
  let focusAnnounceKey = '';

  function paintRaceFocus(measured, wpm, acc) {
    if (!panel.refs || !panel.refs.focusStrip) return;
    const running = Boolean(session.typing) && !session.endedAt;
    if (!running) {
      focusAnnounceKey = '';
      return;
    }
    const total = Math.max(0, Number(session.total) || 0);
    const pos = clamp(session.pos, 0, total || 0);
    const left = total > 0 ? Math.max(0, total - pos) : null;
    const target = Math.round(raceWpm());
    setText(panel.refs.focusState, 'LIVE');
    setText(panel.refs.focusNext, left === null
      ? `hold ${target} wpm`
      : left === 0 ? `finish · hold ${target} wpm`
        : `${left} left · hold ${target} wpm`);
    const bucket = total > 0 ? Math.floor((pos / total) * 4) : 0;
    const key = `${session.startedAt}:${bucket}`;
    if (key !== focusAnnounceKey && panel.refs.focusAnnounce) {
      focusAnnounceKey = key;
      setText(panel.refs.focusAnnounce, measured
        ? `Race in progress: ${pos} of ${total || '?'} at ${wpmInt(wpm)} wpm, ${Math.round(acc)}% accuracy.`
        : 'Race in progress.');
    }
  }

  // Pace: one sample per second of recent speed (not the race average) against
  // the target, with a +-2 WPM band. The graph does not appear until there are
  // three samples and is cleared when another race starts.
  const RHYTHM_MAX = 24;
  const RHYTHM_MIN = 3;
  let rhythmSamples = [];
  let rhythmLastSampleAt = 0;
  let rhythmRaceKey = '';
  let rhythmPaintEl = null;
  let rhythmPaintSig = '';

  function rhythmReset() {
    rhythmSamples = [];
    rhythmLastSampleAt = 0;
    paintRhythm();
    return true;
  }

  function rhythmAdd(value) {
    const wpm = Math.round(Number(value));
    if (!Number.isFinite(wpm) || wpm <= 0) return false;
    rhythmSamples.push(wpm);
    if (rhythmSamples.length > RHYTHM_MAX) rhythmSamples.shift();
    paintRhythm();
    return true;
  }

  function maybeSampleRhythm(measured, recent) {
    if (!measured || !session.typing || session.endedAt || !recent) return;
    if (recent.stale || recent.pace === null) return;
    const key = `${session.startedAt}:${session.endedAt}`;
    if (key !== rhythmRaceKey) {
      rhythmRaceKey = key;
      rhythmSamples = [];
      rhythmLastSampleAt = 0;
    }
    const now = Date.now();
    if (rhythmLastSampleAt && now - rhythmLastSampleAt < 1000) return;
    rhythmLastSampleAt = now;
    rhythmAdd(recent.pace);
  }

  function paintRhythm() {
    if (!panel.refs || !panel.refs.rhythmWrap) return;
    const wrap = panel.refs.rhythmWrap;
    // The full repaint runs at 1-2 Hz with almost the same samples every time.
    // The signature includes the node so a remounted panel paints a timestamp even
    // though the samples have not changed.
    const sig = `${rhythmSamples.length}:${rhythmSamples.join(',')}:${raceWpm()}`;
    if (wrap === rhythmPaintEl && sig === rhythmPaintSig) return;
    rhythmPaintEl = wrap;
    rhythmPaintSig = sig;
    const ready = rhythmSamples.length >= RHYTHM_MIN;
    const readyFlag = ready ? '1' : '0';
    if (wrap.dataset.ready !== readyFlag) wrap.dataset.ready = readyFlag;
    const line = panel.refs.rhythmLine;
    if (!ready) {
      if (line) line.setAttribute('points', '');
      return;
    }
    const avgRaw = rhythmSamples.reduce((sum, value) => sum + value, 0) / rhythmSamples.length;
    const avg = Math.round(avgRaw);
    const planned = Number(raceWpm());
    const target = Number.isFinite(planned) && planned > 0 ? Math.round(planned) : avg;
    // The axis adjusts to what is shown, with a minimum of 8 WPM so a flat streak
    // does not become a line that jumps from edge to edge.
    let min = Math.min(...rhythmSamples, target - 2);
    let max = Math.max(...rhythmSamples, target + 2);
    if (max - min < 8) {
      const mid = (min + max) / 2;
      min = mid - 4;
      max = mid + 4;
    }
    const pad = (max - min) * 0.12;
    min -= pad;
    max += pad;
    const yFor = (value) => clamp(30 - ((value - min) / (max - min)) * 30, 0, 30);
    const count = rhythmSamples.length;
    if (line) {
      const points = rhythmSamples
        .map((value, index) => `${((index / (count - 1)) * 100).toFixed(2)},${yFor(value).toFixed(2)}`)
        .join(' ');
      line.setAttribute('points', points);
    }
    const bandTop = yFor(target + 2);
    const bandBottom = yFor(target - 2);
    if (panel.refs.rhythmBand) {
      const height = Math.max(0.8, bandBottom - bandTop);
      panel.refs.rhythmBand.setAttribute('y', bandTop.toFixed(2));
      panel.refs.rhythmBand.setAttribute('height', height.toFixed(2));
    }
    if (panel.refs.rhythmTarget) {
      const y = yFor(target).toFixed(2);
      panel.refs.rhythmTarget.setAttribute('y1', y);
      panel.refs.rhythmTarget.setAttribute('y2', y);
    }
    const summary = `${count} samples · ${avg} wpm avg · target ${target} wpm`;
    setText(panel.refs.rhythmNote, summary);
    if (panel.refs.rhythmChart) {
      panel.refs.rhythmChart.setAttribute('aria-label', `Rhythm chart: ${summary}. The band is two wpm either side of the target.`);
    }
  }

  function paintRaceProgress() {
    const total = session.total;
    const pos = clamp(session.pos, 0, total || 0);
    const racePct = total > 0 ? progressPct(pos, total) : 0;
    setText(panel.refs.progress, total > 0 ? `${pos}/${total}` : '—');
    if (panel.refs.progFill) {
      // scaleX instead of width: the browser animates the transform without re-layout.
      const scale = `scaleX(${(racePct / 100).toFixed(4)})`;
      if (panel.refs.progFill.style.transform !== scale) panel.refs.progFill.style.transform = scale;
    }
    if (panel.root) {
      const fill = (racePct / 100).toFixed(4);
      if (panel.root.style.getPropertyValue('--race-fill') !== fill) {
        panel.root.style.setProperty('--race-fill', fill);
      }
    }
  }

  function paintLiveClock(measured, wpm, acc) {
    setText(panel.refs.footWpm, measured ? `${wpmInt(wpm)} wpm` : '— wpm');
    setText(panel.refs.footAcc, measured ? `${Math.round(acc)}%` : '— acc');
    // The clock freezes at the end of the race: before it kept adding for
    // the results screen and it seemed that the race was not over.
    const end = session.endedAt || Date.now();
    const raceSeconds = measured && session.startedAt
      ? Math.max(0, Math.round((end - session.startedAt) / 1000))
      : 0;
    setText(panel.refs.footClock, raceSeconds
      ? `${Math.floor(raceSeconds / 60)}:${String(raceSeconds % 60).padStart(2, '0')}`
      : '0:00');
  }

  function updateLiveReadout() {
    if (!panel.root || !panel.root.isConnected) return;
    if (!liveReadoutActive(session, document.hidden, panel.root.dataset.collapsed === 'true')) return;
    const measured = session.chars > 0;
    // The 4 Hz tick must obey the same rule as the full repaint: the site's
    // HUD is the headline whenever it is printing, and the engine estimate is
    // only the labelled fallback. Without this the big number and its label
    // flipped between site and engine four times per second.
    const liveStats = session.startedAt && !session.endedAt
      ? hudMetrics() : { wpm: null, accuracy: null };
    const siteWpm = Number.isFinite(Number(liveStats.wpm)) && Number(liveStats.wpm) > 0
      ? Number(liveStats.wpm) : null;
    const siteAcc = Number.isFinite(Number(liveStats.accuracy)) && Number(liveStats.accuracy) > 0
      ? Number(liveStats.accuracy) : null;
    const wpm = siteWpm === null ? (measured ? wpmNow() : 0) : siteWpm;
    const acc = siteAcc === null ? (measured ? accuracyNow() : 0) : siteAcc;
    const recent = paintLiveNumbers(measured, wpm, acc, siteWpm !== null);
    paintRaceFocus(measured, wpm, acc);
    paintRaceProgress();
    paintLiveClock(measured, wpm, acc);
    maybeSampleRhythm(measured, recent);
  }

  // A completed challenge is a warning, not a background detail: it does not
  // wait for the next 2 s beat. It is grouped into one repaint so two challenges
  // that land together do not merge two updates.
  let panelRefreshTimer = 0;
  function schedulePanelRefresh() {
    if (panelRefreshTimer) return;
    panelRefreshTimer = setTimeout(() => {
      panelRefreshTimer = 0;
      updatePanel();
    }, 0);
  }

  // The first screen: five numbers and the race counts. It reads the values the
  // panel already painted, so the big line cannot disagree with the rows.
  function paintHeroSummary() {
    if (!panel.refs || !panel.refs.heroLive) return;
    const live = panel.refs.live ? panel.refs.live.textContent : '—';
    // Accuracy falls back to the account figure before the first live sample:
    // the first screen shows a number, not a dash, once the account is read.
    const liveAcc = panel.refs.acc ? panel.refs.acc.textContent : '—';
    const acc = liveAcc && liveAcc !== '—'
      ? liveAcc
      : Number(accountStats && accountStats.accuracy) > 0
        ? `${accInt(accountStats.accuracy)}%`
        : calibratedAccuracy ? `${Math.round(calibratedAccuracy.center)}%` : '—';
    const avg = Number(accountStats && accountStats.wpm) || Number(accountPaceAverage) || 0;
    const target = Number(accountStats && accountStats.targetWpm)
      || Number(calibratedRange && calibratedRange.center) || 0;
    const band = calibratedRange
      ? (calibratedRange.min === calibratedRange.max
        ? String(calibratedRange.min)
        : `${calibratedRange.min}-${calibratedRange.max}`)
      : '—';
    setText(panel.refs.heroLive, live);
    setText(panel.refs.heroAvg, avg > 0 ? String(Math.round(avg)) : '—');
    setText(panel.refs.heroTarget, target > 0 ? String(Math.round(target)) : '—');
    setText(panel.refs.heroBand, band);
    setText(panel.refs.heroAcc, acc);
    const daily = dailyRacesNow();
    setText(panel.refs.racesToday, String(daily.today));
    setText(panel.refs.racesWeek, String(daily.week));
  }

  function updatePanel(force = false) {
    publishState();
    // A panel that is no longer in the document (React removed it while browsing)
    // stops being painted: it is rebuilt on the heartbeat, and until then every
    // write was garbage for the GC.
    if (!panel.root || !panel.root.isConnected) return;
    // With the tab in the background no one sees the panel. The queue status was
    // already published above, so the whole DOM update can be skipped until you
    // come back.
    if (document.hidden && !force) return;
    perfCounters.panelPaints += 1;

    if (panel.refs.update) {
      paintUpdateBadge(panel.refs.update);
      paintUpdateHealth();
      // The auto-install countdown restarts when there is a gap without a race; it
      // does not run while the panel is in the background.
      maybeArmAutoUpdate();
      paintAutoUpdate();
      if (panel.refs.update.dataset.bound !== '1') {
        panel.refs.update.dataset.bound = '1';
        panel.refs.update.addEventListener('pointerdown', (event) => event.stopPropagation());
        panel.refs.update.addEventListener('click', (event) => {
          event.stopPropagation();
          openUpdateDownload();
        });
        // The query and its tick are per window, not per node: going back to the panel
        // should not leave an orphan interval for each mount.
        checkForUpdate();
        if (!updateTickerBound) {
          updateTickerBound = true;
          // Short tick: checkForUpdate does not repeat a successful check until 5 min;
          // when you return to the tab it also checks without waiting.
          setInterval(checkForUpdate, UPDATE_RECHECK_MS);
        }
      }
    }

    const breaking = session.breakUntil > Date.now();
    const state = breaking ? 'break' : session.paused ? 'paused' : (session.typing ? 'running' : 'waiting');
    if (panel.root.dataset.state !== state) panel.root.dataset.state = state;
    if (panel.root.dataset.mode !== MODE) panel.root.dataset.mode = MODE;
    // Standing still is another visual state: the chip and the LED say it without inventing it
    // a third way.
    const stoppedFlag = session.stopped ? '1' : '0';
    if (panel.root.dataset.stopped !== stoppedFlag) panel.root.dataset.stopped = stoppedFlag;
    paintPanelContext(currentPanelContext());

    // Without keys there is still no measurement: a dash and neutral color are displayed.
    const measured = session.chars > 0;
    const engineWpm = measured ? wpmNow() : 0;
    const engineAcc = measured ? accuracyNow() : 0;
    // The game is the source of truth while its HUD is on screen. The engine
    // estimate is a labelled fallback, never the headline number when the site
    // has printed one.
    const liveStats = session.startedAt && !session.endedAt
      ? hudMetrics() : { wpm: null, accuracy: null };
    const siteWpm = Number.isFinite(Number(liveStats.wpm)) && Number(liveStats.wpm) > 0
      ? Number(liveStats.wpm) : null;
    const siteAcc = Number.isFinite(Number(liveStats.accuracy)) && Number(liveStats.accuracy) > 0
      ? Number(liveStats.accuracy) : null;
    if (measured && session.typing && siteWpm === null && !session.siteFallbackNoted) {
      session.siteFallbackNoted = true;
      log('Site HUD unavailable; the panel shows dashes and the engine estimate stays in the race row and log until Nitro Type prints a number.');
    }
    if (siteWpm !== null) {
      session.lastHudWpm = siteWpm;
      if (siteAcc !== null) session.lastHudAccuracy = siteAcc;
      if (siteWpm > (Number(session.peakSiteWpm) || 0)) session.peakSiteWpm = siteWpm;
    }
    const wpm = siteWpm === null ? engineWpm : siteWpm;
    const acc = siteAcc === null ? engineAcc : siteAcc;
    const siteSourced = siteWpm !== null;

    if (panel.root.dataset.pace !== session.pace) panel.root.dataset.pace = session.pace;

    // When folded, only the header and the three buttons remain: there is no row
    // visible to update. The minimum is painted and the thread is released.
    if (panel.root.dataset.collapsed === 'true' && !force) {
      paintPanelActions();
      return;
    }

    // The chip says MODE, never an OFF that looks like NORMAL: always AUTO. That
    // it is waiting is said by the LED, the status bar and the reason, without
    // inventing a third way.
    setText(panel.refs.mode, 'AUTO');
    paintPace();
    seasonRefreshFromUser();
    paintSeason();
    // The objective that is painted is THIS race (curve of the day and drift
    // included); the center of the session remains on the count card.
    const paintedTarget = sessionTargetWpm();
    setText(panel.refs.target, paintedTarget > 0
      ? `${paintedTarget} · ${Math.round(raceAccuracyGoal())}%`
      : '—');
    const runState = session.stopped ? 'stopped'
      : breaking ? 'break'
        : session.paused ? 'paused'
          : (session.typing && !session.endedAt ? 'racing' : 'idle');
    setText(panel.refs.factTarget, String(raceWpm()));
    setText(panel.refs.factRaces, `#${Math.max(0, Number(session.races) || 0) + (session.typing && !session.endedAt ? 1 : 0)}`);
    setText(panel.refs.factState, runState);
    // The two big numbers pulse when they really change (integer part), which is
    // what you look at during the race. The same painting runs at 4 Hz between full
    // repaints (updateLiveReadout).
    paintLiveNumbers(measured, wpm, acc, siteSourced);
    paintRaceFocus(measured, wpm, acc);
    paintRhythm();
    setText(panel.refs.session, `${profile.wpmSession}/${profile.wpm.length}`);
    setText(panel.refs.races, session.raceLimit
      ? `${session.races} / ${session.raceLimit}`
      : String(session.races));
    // Clean streak: consecutive correct keys in the live race. Every 25 it
    // celebrates once with a short pulse; a wrong key returns it to zero and hides
    // the row.
    if (panel.refs.streakRow) {
      const streak = session.cleanStreak | 0;
      const showStreak = Boolean(session.typing) && !session.endedAt && streak > 0;
      setDisplay(panel.refs.streakRow, showStreak);
      if (showStreak) setText(panel.refs.streak, `×${streak}`);
      const pulseAt = session.streakPulseAt | 0;
      if (panel.streakPulse !== pulseAt) {
        panel.streakPulse = pulseAt;
        if (showStreak && pulseAt) pulseOnce(panel.refs.streak, 'nt-pulse');
      }
    }
    // Wrong keys in a row: the warning shows while the run is live. A correct
    // key hides it; the worst run of the race stays in the tooltip.
    if (panel.refs.missRow) {
      const misses = session.missStreak | 0;
      const showMisses = Boolean(session.typing) && !session.endedAt && misses > 0;
      setDisplay(panel.refs.missRow, showMisses);
      if (showMisses) setText(panel.refs.missStreak, `×${misses}`);
      setTitle(panel.refs.missRow, `${missRunText(misses)}. Worst this race: ${session.missWorst | 0}. A correct key clears the run.`);
    }
    // XP for the day, the same as the 7-day card: visible here without switching
    // views while the session runs. Without XP it does not invent a 0.
    if (panel.refs.dayXp) {
      const dayXp = todayRead().xp;
      setText(panel.refs.dayXp, dayXp > 0 ? `${dayXp.toLocaleString()} XP` : '—');
    }
    // Daily budget: consumption against the limit, with a notice at 80%. It is
    // the only one that does not restart when a new session opens.
    if (panel.refs.dailyRaces) {
      const daily = dailyCaps();
      const racePct = daily.raceCap > 0 ? daily.races / daily.raceCap : 0;
      const xpPct = daily.xpCap > 0 ? daily.xp / daily.xpCap : 0;

      setText(panel.refs.dailyRaces, daily.raceCap ? `${daily.races} / ${daily.raceCap}` : 'free');
      setText(panel.refs.dailyXp, daily.xpCap
        ? `${limitXpText(daily.xp)} / ${limitXpText(daily.xpCap)}`
        : 'free');
      setGood(panel.refs.dailyRaces, daily.raceCap ? racePct < 0.8 : null);
      setGood(panel.refs.dailyXp, daily.xpCap ? xpPct < 0.8 : null);

      const left = [];
      if (daily.raceCap) left.push(`${Math.max(0, daily.raceCap - daily.races)} races`);
      if (daily.xpCap) {
        const xpLeft = Math.max(0, daily.xpCap - daily.xp);
        left.push(`${xpLeft > 0 ? limitXpText(xpLeft) : '0'} XP`);
      }
      setText(panel.refs.dailyLeft, left.length ? left.join(' · ') : 'no caps');

      setTitle(panel.refs.dailyRaceRow, daily.raceCap
        ? `Daily races: ${daily.races} of ${daily.raceCap} (${Math.min(100, Math.round(racePct * 100))}%). Click to change (free, 100, 200, 300); resets at midnight.`
        : 'Daily races: free. Click to set 100, 200 or 300; resets at midnight.');
      setTitle(panel.refs.dailyXpRow, daily.xpCap
        ? `Daily XP: ${daily.xp.toLocaleString()} of ${daily.xpCap.toLocaleString()} (${Math.min(100, Math.round(xpPct * 100))}%). Click to change (free, 50k, 100k, 200k); resets at midnight.`
        : 'Daily XP: free. Click to set 50k, 100k or 200k; resets at midnight.');
      paintDailyRaceSlider();
      paintDailyXpSlider();
    }
    // Hours window: the range, the current status and how much is left until
    // open or close. It is calculated on each tick so that the clock does not freeze.
    if (panel.refs.activeState) {
      const win = activeWindow();
      const range = `${win.startText}–${win.endText}`;
      setText(panel.refs.activeState, win.on ? range : 'off');
      setText(panel.refs.activeStart, win.startText);
      setText(panel.refs.activeEnd, win.endText);
      paintActiveSlider('start');
      paintActiveSlider('end');

      if (!win.on) {
        setText(panel.refs.activeNow, 'always');
        setGood(panel.refs.activeNow, null);
        setTitle(panel.refs.activeNow, 'Active hours are off: races can start at any time.');
      } else if (win.allDay) {
        setText(panel.refs.activeNow, 'open · all day');
        setGood(panel.refs.activeNow, true);
        setTitle(panel.refs.activeNow, `Active hours ${range}: all day. Races can start at any time.`);
      } else if (win.open) {
        setText(panel.refs.activeNow, `open · closes in ${activeLeftText(win.msUntilClose)}`);
        setGood(panel.refs.activeNow, true);
        setTitle(panel.refs.activeNow, `Active hours ${range}. Open now; closes at ${win.endText} in ${activeLeftText(win.msUntilClose)}. Races only start inside the window.`);
      } else {
        setText(panel.refs.activeNow, `closed · opens in ${activeLeftText(win.msUntilOpen)}`);
        setGood(panel.refs.activeNow, false);
        setTitle(panel.refs.activeNow, `Active hours ${range}. Closed now; opens at ${win.startText} in ${activeLeftText(win.msUntilOpen)}. The bot finishes the race in progress and waits.`);
      }

      setTitle(panel.refs.activeRow, win.on
        ? `Active hours ${range} (local time). Click to turn them off; Shift+click resets 08:00–23:00.`
        : 'Active hours are off. Click to turn them on; Shift+click resets 08:00–23:00. The window can cross midnight.');
      setTitle(panel.refs.activeStartRow, `Start: ${win.startText}. Click +1 hour; Shift+click −1 hour. Same start and end means all day.`);
      setTitle(panel.refs.activeEndRow, `End: ${win.endText}. Click +1 hour; Shift+click −1 hour. An end before the start crosses midnight; the same hour as the start means all day.`);
    }
    // XP pace of the session: what it would earn in an hour at this pace. It is
    // measured from the first race, not from when the panel opened, and does not
    // invent a figure with less than a minute or without accumulated XP.
    if (panel.refs.rate) {
      const elapsed = session.tandaStartedAt ? Date.now() - session.tandaStartedAt : 0;
      const xp = Number(session.xp) || 0;
      const rate = elapsed >= 60000 && xp > 0 ? xp / (elapsed / 3600000) : null;
      setText(panel.refs.rate, rate === null ? '—'
        : rate >= 1000 ? `${Math.round(rate / 1000)}k XP/h` : `${Math.round(rate)} XP/h`);
      setTitle(panel.refs.rate, rate === null
        ? 'Session rate: needs at least a minute of measured races and some XP.'
        : `Session rate: ${Math.round(rate).toLocaleString()} XP/h at the current pace`
          + ` (${xp.toLocaleString()} XP in ${Math.max(1, Math.round(elapsed / 60000))}m).`);
    }
    paintNitroPreview();
    // Nitro this session: how many races used it, how many characters it typed for
    // the game and how long they would have taken at the target pace. The last race
    // stays in the tooltip so the per-race details are not lost.
    if (panel.refs.nitro) {
      const uses = Math.max(0, Number(session.nitroRaces) || 0);
      const chars = Math.max(0, Number(session.nitroCharsTotal) || 0);
      const races = Math.max(0, Number(session.races) || 0);
      const last = raceHistory[raceHistory.length - 1];

      if (chars > 0) {
        const secs = chars / 5 / (sessionTargetWpm() / 60);
        setText(panel.refs.nitro, `${uses}/${races || uses} · ${chars} ch · ${Math.round(secs)}s`);
        let title = `Nitro this session: ${uses} of ${races || uses} race${(races || uses) === 1 ? '' : 's'}`
          + ` · ${chars} characters the game typed for you · about ${Math.round(secs)} s at the ${sessionTargetWpm()} WPM target.`
          + ' It is not free speed: the planner pays it back over the remaining keys.';
        if (last && Number(last.nitroChars) > 0) {
          title += ` Last race: ${Number(last.nitroWords) || 1} word, ${Number(last.nitroChars)} characters.`;
        }
        setTitle(panel.refs.nitro, title);
      } else {
        setText(panel.refs.nitro, '—');
        setTitle(panel.refs.nitro, 'Nitro this session: none used yet, or the races ended before the nitro could be spent.');
      }
    }
    // Nitro WPM check: average of races with nitro versus those without it. It is
    // an observation from the last 10 measurements; if positive, the panel marks it
    // in amber instead of hiding it.
    if (panel.refs.nitroDelta) {
      const stats = nitroWpmStats(raceHistory);
      if (stats) {
        const sign = stats.delta > 0 ? '+' : '';
        setText(panel.refs.nitroDelta, `${sign}${Math.round(stats.delta)} wpm`);
        setGood(panel.refs.nitroDelta, stats.delta <= 0);
        setTitle(panel.refs.nitroDelta, `Nitro WPM check over the last ${stats.used + stats.plain} measured races:`
          + ` ${stats.used} with nitro averaged ${Math.round(stats.usedWpm)} WPM;`
          + ` ${stats.plain} without averaged ${Math.round(stats.plainWpm)} WPM.`
          + ` Difference ${stats.delta >= 0 ? '+' : ''}${Math.round(stats.delta)} WPM; zero or below means no lift.`
          + ' It is an observation, not a guarantee.');
      } else {
        setText(panel.refs.nitroDelta, '—');
        setGood(panel.refs.nitroDelta, null);
        setTitle(panel.refs.nitroDelta, 'Nitro WPM check: needs at least one measured race with nitro and one without in the last 10.');
      }
    }
    // Gap between races: average and best of the last 20 normal gaps.
    // It is the time that is not seen in WPM but is paid in XP per hour.
    if (panel.refs.cycle) {
      const gaps = Array.isArray(session.gapSamples)
        ? session.gapSamples.filter((ms) => Number.isFinite(ms) && ms > 0)
        : [];

      if (gaps.length) {
        const sorted = gaps.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        const best = sorted[0];
        setText(panel.refs.cycle, `${Math.round(median / 1000)}s med · ${Math.round(best / 1000)}s best`);
        setTitle(panel.refs.cycle, `Dead time between races: median ${Math.round(median / 1000)} s`
          + ` over ${gaps.length} gap${gaps.length === 1 ? '' : 's'}, best ${Math.round(best / 1000)} s.`
          + ` Gaps over ${GAP_MAX_MS / 1000} s (breaks, pauses, guard waits) are left out.`);
      } else {
        setText(panel.refs.cycle, '—');
        setTitle(panel.refs.cycle, `Dead time between races: needs a finished race and the next start.`
          + ` Gaps over ${GAP_MAX_MS / 1000} s (breaks, pauses, guard waits) are left out.`);
      }
    }
    // Breakdown of the last race's XP with the game tables: place, speed and
    // accuracy. The rest is session bonuses or others.
    if (panel.refs.xpBreak) {
      const split = xpBreakdown(raceHistory[raceHistory.length - 1]);
      if (split) {
        setText(panel.refs.xpBreak, `${split.base}+${split.speed}+${split.accuracy}+${split.session}`);
        const next = xpNextAccuracyTier(split.acc);
        setTitle(panel.refs.xpBreak, `Last race: ${split.place ? '#' + split.place + ' · ' : ''}`
          + `${split.base} base + ${split.speed} speed (2x WPM) + ${split.accuracy} accuracy`
          + ` + ${split.session} session/other = ${split.total.toLocaleString()} XP.`
          + ` Accuracy ${Math.round(split.acc)}% pays ${split.accuracy};`
          + (next
            ? ` ${next.pct}% would pay ${next.xp} (+${next.xp - split.accuracy}).`
            : ' the top tier is already paid.'));
      } else {
        setText(panel.refs.xpBreak, '—');
        setTitle(panel.refs.xpBreak, 'Last race XP: waiting for the result packet and its real reward.');
      }
    }
    // Live session average (everything measured, not just the few in the list):
    // green when the deviation from the average target is within +-2%.
    const tandaAvg = tandaAverages();
    if (panel.refs.tanda) {
      setText(panel.refs.tanda, tandaAvg
        ? `${wpmInt(tandaAvg.wpm)} · ${accInt(tandaAvg.acc)}%`
        : '—');
      setGood(panel.refs.tanda, tandaAvg
        ? Math.abs((tandaAvg.wpm - tandaAvg.target) / tandaAvg.target) * 100 <= 2
        : null);
    }
    // Last closed session: its average and its deviation, right here. The full
    // record (date, reason, DQ) is in the tooltip and the table in the console.
    if (panel.refs.prevRow) {
      const previous = tandaLog.length ? tandaLog[tandaLog.length - 1] : null;
      const show = Boolean(previous && previous.races >= 1);
      setDisplay(panel.refs.prevRow, show);

      if (show) {
        const dev = Number.isFinite(previous.wpm) && previous.target > 0
          ? ((previous.wpm - previous.target) / previous.target) * 100
          : null;

        setText(panel.refs.prev, `${previous.races} · ${Number.isFinite(previous.wpm) ? wpmInt(previous.wpm) : '—'}`
          + (dev === null ? '' : ` · ${dev >= 0 ? '+' : ''}${Math.round(dev)}%`));
        setGood(panel.refs.prev, dev === null ? null : Math.abs(dev) <= 2);
        // The label reveals which it is: the session that has just closed or the previous one.
        setText(panel.refs.prevLabel, session.closed ? 'last' : 'prev');

        const bits = [
          `${previous.races} race${previous.races === 1 ? '' : 's'}`,
          Number.isFinite(previous.wpm) ? `avg ${wpmInt(previous.wpm)} WPM` : null,
          Number.isFinite(previous.target) && previous.target > 0 ? `target ${Math.round(previous.target)}` : null,
          Number.isFinite(previous.acc) ? `${accInt(previous.acc)}% accuracy` : null,
          previous.dq ? `${previous.dq} DQ` : null,
          `closed ${clockText(previous.at)} (${elapsedText(previous.at)})`,
          previous.reason ? `by ${previous.reason}` : null,
          tandaLog.length > 1 ? `${tandaLog.length} sessions in the log` : null,
          'click for the table',
        ].filter(Boolean);

        setTitle(panel.refs.prevRow, `${session.closed ? 'Session that just closed' : 'Previous closed session'}: ${bits.join(' · ')}.`);
      }
    }

    if (panel.refs.limit) {
      const eta = etaRemaining();
      setText(panel.refs.limit, session.raceLimit
        ? `${session.raceLimit}${eta ? ` · ≈${eta.minutes}m` : ''}`
        : 'free');
      paintLimitSlider();

      // Time limit: same card, different clock. The row is only painted
      // when there is a limit in place, so as not to fill the script card.
      setText(panel.refs.timeLimit, limitMinutesText(session.timeLimit));
      paintTimeSlider();

      const timeLeft = timeLimitLeft();
      if (panel.refs.timeLeftRow) {
        const show = session.timeLimit > 0;
        setDisplay(panel.refs.timeLeftRow, show);
        if (show) {
          setText(panel.refs.timeLeft, timeLeft === null ? '—' : clockSpan(timeLeft));
          setTitle(panel.refs.timeLeftRow, timeLeft === null
            ? `Time limit ${limitMinutesText(session.timeLimit)}: counting from the first race of the session`
            : `Time limit ${limitMinutesText(session.timeLimit)} · ${clockSpan(timeLeft)} left. The bot finishes the race in progress and closes the session`);
        }
      }

      // XP cap: what the game has paid this session, against the cap. If a race's
      // prize never arrives (results screen lost), that XP is not invented: the line
      // falls short and the stop takes longer to trigger.
      setText(panel.refs.xpLimit, limitXpText(session.xpLimit));
      paintXpSlider();

      if (panel.refs.xpRow) {
        const show = session.xpLimit > 0;
        setDisplay(panel.refs.xpRow, show);
        if (show) {
          const left = Math.max(0, session.xpLimit - session.xp);
          const xpPlan = xpEta();
          const guess = xpPlan && xpPlan.minutes !== null && left > 0 ? ` · ≈${xpPlan.minutes}m` : '';
          setText(panel.refs.xpTotal, `${session.xp.toLocaleString()} / ${session.xpLimit.toLocaleString()}${guess}`);
          setTitle(panel.refs.xpRow, left > 0
            ? `XP limit ${limitXpText(session.xpLimit)} · ${left.toLocaleString()} XP left`
              + (xpPlan && xpPlan.races !== null
                ? ` · ≈${xpPlan.races} race${xpPlan.races === 1 ? '' : 's'} at ${Math.round(xpPlan.perRace).toLocaleString()} XP per race (≈${xpPlan.minutes}m)`
                : ' · no measured pace yet')
              + '. The bot finishes the race in progress and closes the session'
            : 'XP limit reached: the next A opens a fresh session');
        }
      }

      // The row `left` of the top card: what remains, clear.
      if (panel.refs.etaLeft) {
        setText(panel.refs.etaLeft, eta
          ? `≈ ${eta.minutes} min · ${eta.remaining} race${eta.remaining === 1 ? '' : 's'}${eta.breaks ? ` + ${eta.breaks} break${eta.breaks === 1 ? '' : 's'}` : ''}`
          : (session.raceLimit ? 'done' : 'no limit'));
      }

      // The tooltip says where the estimate comes from: without that the number
      // seems magic. It is rewritten only when it changes, not on every tick.
      if (panel.refs.raceLimitRow) {
        let title;
        if (!session.raceLimit) {
          title = 'No session limit: the bot keeps going until you stop it. Click: 20, 50, 100 races.';
        } else if (!eta) {
          title = `Session limit reached (${session.raceLimit} races): the next A opens a fresh session. Click to change it.`;
        } else {
          const parts = [
            `${eta.remaining} race${eta.remaining === 1 ? '' : 's'} left`,
            `${Math.round(eta.cycleMs / 1000)} s per race (${eta.measured ? 'measured' : 'estimated'})`,
          ];
          let text = `≈ ${eta.minutes} min left: ${parts.join(' · ')}`;
          if (eta.breaks) text += ` + ${eta.breaks} break${eta.breaks === 1 ? '' : 's'}`;
          else if (!CONFIG.breaks.enabled) text += ' · breaks off';
          title = `${text}. Click to change the limit (free, 20, 50, 100).`;
        }
        if (panel.refs.raceLimitRow.title !== title) setTitle(panel.refs.raceLimitRow, title);
      }
    }
    const limitMode = session.raceLimit ? 'on' : 'off';
    if (panel.root.dataset.limit !== limitMode) panel.root.dataset.limit = limitMode;
    paintPanelActions();

    // Race progress: number of accepted characters and a thin bar below the
    // marker. Without a loaded lesson (results, break), a placeholder is shown.
    paintRaceProgress();

    if (breaking) {
      const left = Math.max(0, Math.ceil((session.breakUntil - Date.now()) / 1000));
      setText(panel.refs.breakLeft, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    } else {
      // Outside the break the line says how many races remain until the next one:
      // before, it only appeared once you were already in the break.
      const untilBreak = CONFIG.breaks.enabled && session.blockTarget > 0
        ? Math.max(0, session.blockTarget - session.blockRaces)
        : 0;
      setText(panel.refs.breakLeft, untilBreak > 0 ? `in ${untilBreak}` : '—');
    }

    // Disqualification streak: only appears when there is one. It is the reason
    // the bot stops only after two in a row.
    const dqStreak = session.dqStreak | 0;
    setDisplay(panel.refs.dqRow, dqStreak > 0);
    if (dqStreak > 0) setText(panel.refs.dq, `×${dqStreak}`);

    // The game's own reading (the number Nitro Type counts) next to the ceiling.
    // It only appears while a race is live; if it ever reaches the cap the chip
    // turns red, which is the moment the guard is about to stop the whole bot.
    const cap = CONFIG.wpm.hardCap;
    const hudStats = session.startedAt && !session.endedAt ? hudMetrics() : { wpm: null, accuracy: null };
    const hud = hudStats.wpm;
    if (hud !== null && session.typing) {
      session.lastHudWpm = hud;
      if (Number.isFinite(Number(hudStats.accuracy))) session.lastHudAccuracy = Number(hudStats.accuracy);
      if (hud > (Number(session.peakSiteWpm) || 0)) session.peakSiteWpm = hud;
    }
    setDisplay(panel.refs.hudRow, hud !== null);
    if (hud !== null) {
      setText(panel.refs.hud, Number.isFinite(cap) ? `${hud.toFixed(0)} / ${cap}` : hud.toFixed(0));
      setGood(panel.refs.hud, Number.isFinite(cap) ? hud < cap : null);
    }
    if (panel.root) {
      const capHit = Number.isFinite(cap) && hud !== null && hud >= cap ? '1' : '0';
      if (panel.root.dataset.capHit !== capHit) panel.root.dataset.capHit = capHit;
    }

    // If the clock Worker could not be created (site CSP), cadence falls back to
    // page timers: with the tab in the background the browser slows them to 1 key/s
    // and the race ends in a DQ for inactivity. That failure has happened before,
    // so it is reported here instead of being hidden in the diagnostic report.
    if (panel.refs.clockRow) {
      const slowClock = preciseClockKind !== 'worker';
      setDisplay(panel.refs.clockRow, slowClock);
      if (slowClock) {
        setText(panel.refs.clock, 'page timers');
        setGood(panel.refs.clock, false);
      }
    }

    // Result of the last race (place and prize): only when the game publishes it.
    // It comes from the race server `update` event; if the site does not send it,
    // the line stays hidden instead of inventing a number.
    if (panel.refs.resultRow) {
      const lastResult = raceHistory[raceHistory.length - 1];
      const hasResult = Boolean(lastResult && (lastResult.place || lastResult.cash || lastResult.xp));
      // Closing flash: a new race (or the first prize that arrives late for the last
      // row) lights the row once. A start with saved history does not flash:
      // panel.resultSig starts undefined.
      const sig = hasResult
        ? `${raceHistory.length}:${lastResult.at || 0}:${lastResult.place || 0}:${lastResult.cash || 0}:${lastResult.xp || 0}`
        : '';
      const grew = panel.resultCount !== undefined && raceHistory.length > panel.resultCount;
      const firstResult = panel.resultSig === '' && sig !== '';
      const fresh = Boolean(sig) && (grew || firstResult);
      panel.resultSig = sig;
      panel.resultCount = raceHistory.length;
      setDisplay(panel.refs.resultRow, hasResult);
      if (!hasResult && panel.refs.resultRow.classList.contains('nt-flash')) {
        panel.refs.resultRow.classList.remove('nt-flash');
      }
      if (hasResult) {
        const bits = [
          ordinal(lastResult.place),
          lastResult.cash ? `+$${lastResult.cash.toLocaleString()}` : '',
          lastResult.xp ? `+${lastResult.xp} xp` : '',
        ].filter(Boolean);
        setText(panel.refs.result, bits.join(' · '));
        setTitle(panel.refs.resultRow, `Last race: ${bits.join(' · ')} (read from the game's own race result).`);
        if (fresh) pulseOnce(panel.refs.resultRow, 'nt-flash');
      }
    }

    // Wait row: only appears when there is something to explain (copy waiting,
    // guard hole or site block). The rest of the time it was noise.
    if (panel.refs.guardRow) {
      let guardText = '';

      // Stuck with recharges already spent (the queue leaves it in localStorage when
      // it cannot get out alone): it is the first thing to see, because it is the
      // only case where the bot needs you to unblock it.
      let stuck = null;
      try {
        stuck = JSON.parse(disk.get(STUCK_STATE, 'null'));
      } catch {
        stuck = null;
      }
      const stuckFresh = Boolean(stuck && Number.isFinite(stuck.at) && Date.now() - stuck.at < 600000);

      const pen = penLabel();

      if (stuckFresh) guardText = 'stuck · press F5';
      else if (dqBlockedNoted) guardText = 'site block';
      else if (session.stopped) guardText = '';
      else if (!primaryRole) guardText = `standby · pen ${pen || '—'}`;
      else if (peerCount > 1) guardText = `writing · pen ${pen || '—'}`;
      else if (session.carefulRaces > 0) guardText = `careful · ${session.carefulRaces}`;
      else if (session.breakUntil > Date.now()) guardText = 'long break';

      setDisplay(panel.refs.guardRow, Boolean(guardText));
      if (guardText) setText(panel.refs.guard, guardText);
      const standby = !primaryRole && !session.stopped ? '1' : '0';
      if (panel.root.dataset.standby !== standby) panel.root.dataset.standby = standby;
    }

    // Watch row: the live snapshot. The panel may say "waiting" while the race is
    // already in countdown; here you see the real phase, who holds the lease and how
    // long the game has gone without counting a key.
    if (panel.refs.watchRow) {
      const live = liveSituation();
      const owner = live.lease.mine ? 'this tab' : live.lease.owner ? 'other tab' : 'no lease';
      const age = live.phase === 'racing' || live.phase === 'countdown'
        ? ` · ${live.acceptedAgeMs < 1000 ? '<1' : Math.round(live.acceptedAgeMs / 1000)}s`
        : '';
      setText(panel.refs.watch, `${live.phase} · ${owner}${age}${live.rescue ? ' · rescue' : ''}`);
      setTitle(panel.refs.watchRow, `Real-time watchdog: ${live.phase}; typing lease ${owner}${live.lease.expiresInMs ? ` (${Math.ceil(live.lease.expiresInMs / 1000)} s left)` : ''}; last accepted key ${live.acceptedAgeMs ? `${live.acceptedAgeMs < 1000 ? '<1' : Math.round(live.acceptedAgeMs / 1000)} s ago` : 'not yet'}; last sent key ${live.sentAgeMs ? `${Math.round(live.sentAgeMs / 1000)} s ago` : 'not yet'}.`);
    }

    // Summary of the day: races, actual average versus target average, boxes and
    // DQ. It is read from what was saved today, so it survives frame reloads.
    if (panel.refs.todayRow) {
      const day = todayRead();
      const parts = [];

      if (day.races > 0) {
        const avg = day.sumWpm / day.races;
        const avgTarget = day.sumTarget / day.races;
        parts.push(`${day.races} race${day.races === 1 ? '' : 's'}`);
        parts.push(`${wpmInt(avg)}/${wpmInt(avgTarget)} wpm`);
      }
      if (day.cash > 0) parts.push(`$${Math.round(day.cash).toLocaleString()}`);
      if (day.boxes > 0) parts.push(`${day.boxes} box${day.boxes === 1 ? '' : 'es'}`);
      if (day.xp > 0) parts.push(`${day.xp.toLocaleString()} XP`);
      if (day.dq > 0) parts.push(`${day.dq} DQ`);

      setDisplay(panel.refs.todayRow, parts.length > 0);
      if (parts.length) setText(panel.refs.today, parts.join(' · '));

      // The detail of the day is in the tooltip (the row is short on purpose):
      // best race, clean streak, time and last DQ.
      const detail = [];
      if (day.races > 0) {
        detail.push(`${day.races} measured race${day.races === 1 ? '' : 's'}`);
        if (day.best > 0) detail.push(`best ${Math.round(day.best)} WPM (${accInt(day.bestAcc || 0)}%)`);
        if (day.races > 0 && day.sumTarget > 0) detail.push(`average target ${(day.sumTarget / day.races).toFixed(0)}`);
        detail.push(`${day.clean} in a row without a DQ`);
        if (day.firstAt) detail.push(`${clockText(day.firstAt)}-${clockText(day.lastAt || Date.now())}`);
      } else {
        detail.push('no measured races yet today');
      }
      if (day.cash > 0) detail.push(`$${Math.round(day.cash).toLocaleString()} in race prizes`);
      if (day.xp > 0) detail.push(`${day.xp.toLocaleString()} XP awarded`);
      if (day.dq > 0) detail.push(`${day.dq} DQ (last ${clockText(day.dqAt) || '—'})`);
      detail.push('⚙ → report for the whole picture');
      setTitle(panel.refs.todayRow, `Today: ${detail.join(' · ')}.`);
    }

    // Daily Mystery Box: the queue records the last claim and when the site will
    // hand out the next one, so the panel can show it without asking the site.
    const boxNext = Number(disk.get(BOX_STATE_NEXT)) || 0;
    const boxLast = Number(disk.get(BOX_STATE_LAST)) || 0;
    // An absurd local date (from a previous version) is not painted as "in 100000
    // h"; it is ignored for the countdown and the status falls to "ready",
    // matching boxDue's decision.
    const saneBoxNext = (() => {
      const now = Date.now();
      return boxNext > now && boxNext <= now + CONFIG.mysteryBox.retryAfterMs + 3600000 ? boxNext : 0;
    })();
    const boxLogRaw = disk.get(BOX_STATE_LOG, '[]');
    let boxLog = [];
    try {
      const parsed = JSON.parse(boxLogRaw || '[]');
      boxLog = Array.isArray(parsed) ? parsed.filter((item) => item && item.at) : [];
    } catch { /* corrupt history: ignored */ }

    // The time given by the site itself controls the local estimate, but only if
    // it is credible and comes as an epoch; a rare value is ignored. During the
    // race the panel is painted twice per second and this JSON can be large. The
    // claim countdown does not need refreshing as often as WPM: read it at most
    // every 15 s.
    const siteProfile = siteUser(15000);
    const countdownRaw = Number(siteProfile && siteProfile.rewardCountdown);
    const site = countdownRaw > 0
      ? boxWaitFromNext(countdownRaw, CONFIG.mysteryBox.retryAfterMs, { pastMeansReady: true, epochOnly: true })
      : null;
    const siteWait = site && !site.bad ? site.wait : 0;
    const siteBoxAt = siteWait > 0 ? Date.now() + siteWait : 0;
    // The garage announces here that it has seen Claim Now!: the card clears a
    // local or site wait that is no longer true. It expires on its own and is not
    // overwritten if the claim just ended.
    const boxReadyAt = Number(disk.get(BOX_STATE_READY, 0)) || 0;
    const boxSettled = boxLast && Date.now() - boxLast < CONFIG.mysteryBox.claimSettleMs;
    const boxReadySynced = boxReadyAt > 0 && Date.now() - boxReadyAt < BOX_STATE_READY_MS && !boxSettled;

    if (panel.refs.boxRow) {
      setDisplay(panel.refs.boxRow, Boolean(boxLast || saneBoxNext || siteBoxAt || boxReadySynced));

      // The tooltip has the last complete claim (prize and time): it is the only
      // place it fits without loading the row.
      const last = boxLog[0];
      setTitle(panel.refs.boxRow, boxReadySynced
        ? `Claim Now! seen in the garage; the box is ready.${last ? ` Last claim: ${last.text} · ${elapsedText(last.at)}.` : ''}`
        : (last
          ? `Last claim: ${last.text} · ${elapsedText(last.at)}${boxLog.length > 1 ? ` · ${boxLog.length} recorded` : ''}`
          : 'Daily Mystery Box in the garage'));
      let boxState = 'ready';
      if (boxReadySynced) {
        setText(panel.refs.box, 'ready now');
      } else if (siteBoxAt > Date.now()) {
        boxState = 'waiting';
        setText(panel.refs.box, `in ${boxWaitText(siteBoxAt - Date.now())}`);
      } else if (!boxLast && saneBoxNext) {
        boxState = 'coming';
        setText(panel.refs.box, 'never claimed');
      } else if (saneBoxNext) {
        boxState = 'waiting';
        setText(panel.refs.box, `in ${boxWaitText(saneBoxNext - Date.now())}`);
      } else {
        setText(panel.refs.box, 'ready now');
      }
      if (panel.root.dataset.box !== boxState) panel.root.dataset.box = boxState;
    }

    // The site session, also visible while the race runs. If the token cannot be
    // read, the row is left out instead of lying.
    if (panel.refs.sessionRow) {
      const exp = sessionExpiryAt();
      setDisplay(panel.refs.sessionRow, Boolean(exp));
      if (exp) {
        const left = exp - Date.now();
        if (left <= 0) {
          setText(panel.refs.sessionLeft, 'expired');
          setColor(panel.refs.sessionLeft, 'var(--bad)');
          setTitle(panel.refs.sessionRow, 'Session token expired: the queue logs in again from the login page.');
        } else {
          setText(panel.refs.sessionLeft, left >= 3600000
            ? `${Math.round(left / 3600000)}h`
            : `${Math.max(1, Math.round(left / 60000))}m`);
          setColor(panel.refs.sessionLeft, left <= 5 * 60000 ? 'var(--warn)' : '');
          setTitle(panel.refs.sessionRow, `Site session: expires in ${Math.max(1, Math.round(left / 60000))} min. The queue renews it on the garage, between races.`);
        }
      }
    }

    // --- v7: header, status bar and log lists --------------
    // The bar below is the line that can be read at a glance: LED, status, mode,
    // WPM live, ceiling and track keys.
    const off = session.stopped;
    // The race panel bar also has to say why you are stopped: before, it said
    // "resumes itself" even after a manual Stop. The shared mark carries the reason
    // and the remaining time, so both windows tell the same story.
    const activeStop = off ? lastStopInfo() : null;
    const stopLeft = activeStop ? Math.max(0, activeStop.endAt - Date.now()) : 0;
    // A terminal ban has no countdown: it remains stopped until it is deleted
    // by hand, even if the 24-hour hold has already expired.
    const terminalStop = Boolean(activeStop && !activeStop.clearedAt && activeStop.terminal);
    const stoppedNow = terminalStop || Boolean(activeStop && !activeStop.clearedAt && stopLeft > 0);
    const stopKind = stoppedNow ? stopReasonKind(activeStop.reason) : null;
    const stateText = off ? 'waiting' : breaking ? 'break' : session.paused ? 'paused' : (session.typing ? 'racing' : 'idle');
    setText(panel.refs.footState, stateText);
    setText(panel.refs.footMode, MODE);
    setText(panel.refs.footCap, Number.isFinite(CONFIG.wpm.hardCap) ? `cap ${CONFIG.wpm.hardCap}` : 'no cap');
    // The watch has its own niche: WPM stays compact, accuracy and clock remain,
    // and mode, cap and ticker disappear. Alt+M cycles through it.
    paintLiveClock(measured, wpm, acc);
    setText(panel.refs.footHint, off
      ? (terminalStop ? 'ban · until cleared'
        : stoppedNow ? `${stopKind.label} · ${stopWaitText(stopLeft)} left` : 'Alt+A resume')
      : session.paused ? 'resume' : 'Alt+S stop');
    // `off` already is session.stopped, so the branch that checked it again was
    // never reached: the break was painted as "waiting", not as "break".
    setText(panel.refs.liveTag, off
      ? (terminalStop ? 'stopped · ban'
        : stoppedNow ? `stopped · ${stopKind.label}` : 'stopped · Alt+A resume')
      : session.typing ? 'racing' : breaking ? 'break' : 'waiting');

    // The record takes up an entire view and is only visible when LOG is opened.
    // The summary is enough to read the challenges; lists are painted when the
    // view mounts, not on every boot tick.
    if (!panel.mountedViews || panel.mountedViews.has('log')) {
      paintLogLists();
      paintChallengeList();
    } else {
      readChallengeProgress();
    }

    // It is only repainted when a new race comes in, not every tick.
    const last = raceHistory[raceHistory.length - 1];
    const signature = `${raceHistory.length}:${last ? last.at : 0}`;
    if (panel.historySig !== signature) {
      panel.historySig = signature;
      renderHistory();
    }
    paintHeroSummary();
  }

  // Nitro Type reward tables. The position pays 480/460/440/420 (400
  // from the fifth), the speed pays 2 x WPM and the accuracy goes in sections.
  const XP_BASE_BY_PLACE = { 1: 480, 2: 460, 3: 440, 4: 420 };

  function xpBaseForPlace(place) {
    return XP_BASE_BY_PLACE[place] || 400;
  }

  function xpAccuracyTier(acc) {
    const rounded = Math.round(Number(acc) || 0);
    if (rounded >= 100) return 100;
    if (rounded === 99) return 75;
    if (rounded === 98) return 50;
    if (rounded === 97) return 25;
    if (rounded === 96) return 15;
    return 0;
  }

  function xpNextAccuracyTier(acc) {
    const rounded = Math.round(Number(acc) || 0);
    if (rounded < 96) return { pct: 96, xp: 15 };
    if (rounded < 97) return { pct: 97, xp: 25 };
    if (rounded < 98) return { pct: 98, xp: 50 };
    if (rounded < 99) return { pct: 99, xp: 75 };
    if (rounded < 100) return { pct: 100, xp: 100 };
    return null;
  }

  // Breakdown of the actual prize. `session` is the rest: session bonuses, challenges,
  // boxes or any extra that the race package includes.
  // The base/speed/accuracy tables are those of the current patch: if the game
  // changes them (event, season or bonus), you have to check XP_BASE_BY_PLACE and
  // xpAccuracyTier before trusting this row.
  function xpBreakdown(row) {
    if (!row) return null;
    const total = Number(row.xp);
    if (!Number.isFinite(total) || total <= 0) return null;

    const place = Number(row.place);
    const wpm = Number(row.wpm);
    const acc = Number(row.acc);
    const base = xpBaseForPlace(place);
    const speed = Number.isFinite(wpm) && wpm > 0 ? Math.round(wpm) * 2 : 0;
    const accuracy = xpAccuracyTier(acc);
    const rounded = Math.round(total);

    return {
      total: rounded,
      base,
      speed,
      accuracy,
      session: Math.max(0, rounded - base - speed - accuracy),
      place: Number.isFinite(place) && place > 0 ? place : null,
      acc: Number.isFinite(acc) ? acc : 0,
    };
  }

  // Flat line chart: the real WPM is solid, the race target is dashed. A user
  // opens LOG to see whether the plan holds, not to read ten rows of numbers.
  function paintHistoryChart() {
    const canvas = panel.refs && panel.refs.historyChart;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const key = panel.refs && panel.refs.historyChartKey;
    canvas.style.display = 'block';
    if (key) key.style.display = 'flex';
    const width = Math.max(220, Math.round(canvas.clientWidth || 420));
    const height = 104;
    const ratio = Math.max(1, Math.min(3, Number(canvas.ownerDocument.defaultView.devicePixelRatio) || 1));
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const series = historyChartSeries(raceHistory, width, height, 12);
    if (!series.rows) {
      // An empty LOG keeps the old height: the chart appears with the first race.
      canvas.style.display = 'none';
      if (key) key.style.display = 'none';
      return;
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.10)';
    for (let i = 0; i < 3; i += 1) {
      const y = 12 + (i * (height - 24)) / 2;
      ctx.beginPath();
      ctx.moveTo(12, y);
      ctx.lineTo(width - 12, y);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#7cc7ff';
    ctx.beginPath();
    ctx.stroke(new Path2D(series.wpmPath));
    if (series.targetPath) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#8a93a2';
      ctx.stroke(new Path2D(series.targetPath));
      ctx.restore();
    }
    ctx.fillStyle = '#8a93a2';
    ctx.font = '9px sans-serif';
    ctx.fillText(String(series.max), 12, 9);
    ctx.fillText(String(series.min), 12, height - 2);
  }

  function renderHistory() {
    const box = panel.refs && panel.refs.history;
    if (!box) return;
    paintHistoryChart();
    const targetNode = panel.refs && panel.refs.historyTargetSummary;
    if (targetNode) {
      const target = historyTargetSummary(raceHistory);
      targetNode.textContent = target.races ? target.text : '';
      targetNode.style.display = target.races ? 'block' : 'none';
    }
    const swingNode = panel.refs && panel.refs.historySwing;
    if (swingNode) {
      const swing = historySwing(raceHistory);
      swingNode.textContent = swing.text;
      swingNode.style.display = swing.text ? 'block' : 'none';
      swingNode.title = swing.text
        ? `Average distance from the median of the last ${swing.races} races. A low number means a steady pace.`
        : 'At least three races with WPM are needed.';
    }
    // A compact five-race table: real WPM against that race's target. It is
    // built with text nodes because the history comes from saved data.
    const compareBox = panel.refs && panel.refs.historyCompare;
    if (compareBox) {
      const owner = compareBox.ownerDocument;
      const compare = historyRaceCompare(raceHistory, 5);
      const nodes = compare.map((row) => {
        const line = owner.createElement('div');
        line.className = 'hist-compare-row';
        line.dataset.state = row.state;
        const name = owner.createElement('span');
        name.textContent = row.wpm + ' / ' + row.target + ' wpm';
        const gap = owner.createElement('b');
        gap.textContent = (row.delta > 0 ? '+' : '') + row.delta;
        line.append(name, gap);
        return line;
      });
      if (!nodes.length) {
        const empty = owner.createElement('div');
        empty.className = 'hist-compare-empty';
        empty.textContent = 'no race has a target yet';
        nodes.push(empty);
      }
      compareBox.replaceChildren(...nodes);
    }

    // Rows are built with nodes: history comes from saved data and
    // you don't need to go through innerHTML or escape attributes by hand.
    const ownerDoc = box.ownerDocument;

    if (!raceHistory.length) {
      const empty = ownerDoc.createElement('div');
      empty.className = 'hist-empty';
      empty.textContent = 'no races yet';
      box.replaceChildren(empty);

      // When you clear the history, the footer cannot keep the average it had before.
      if (panel.refs.foot) {
        panel.refs.foot.style.display = 'none';
        setText(panel.refs.avg, '—');
        setText(panel.refs.best, '—');
      }
      return;
    }

    // Most recent first. Time and place are what you look at when you return: the
    // age column said nothing and the XP was lost in the report.
    const frag = ownerDoc.createDocumentFragment();
    raceHistory
      .slice()
      .reverse()
      .forEach((item) => {
        // Deviation from that race's target. Green if it falls within +-2%, which is
        // where autocalibration should keep it.
        const dev = Number.isFinite(item.target) && item.target > 0
          ? ((item.wpm - item.target) / item.target) * 100
          : null;

        const place = Number(item.place);
        const placeText = Number.isFinite(place) && place > 0 ? '#' + place : '—';
        const medal = Number.isFinite(place) && place >= 1 && place <= 3 ? String(place) : '';
        const xp = Number(item.xp);
        const xpText = Number.isFinite(xp) && xp > 0 ? '+' + Math.round(xp) : '—';
        const cash = Number(item.cash);
        // Official WPM meta package (server watch). `wpm` is already the official
        // value when the package carries it; the model value is stacked below in the
        // same cell: next to it there is no room in the column, and it pushed the
        // deviation off the card.
        const model = Number(item.modelWpm);
        const modelText = Number.isFinite(model) && model > 0 ? 'model ' + Math.round(model) : '';
        const server = Number(item.serverWpm);
        const nitroChars = Number(item.nitroChars);
        const nitroWords = Number(item.nitroWords);
        const title = [
          clockText(item.at) || '—',
          Number.isFinite(place) && place > 0 ? '#' + place : null,
          Number.isFinite(xp) && xp > 0 ? '+' + Math.round(xp) + ' xp' : null,
          Number.isFinite(cash) && cash > 0 ? '+$' + Math.round(cash).toLocaleString('en-US') : null,
          accInt(item.acc) + '% acc',
          'model ' + Math.round(Number.isFinite(model) && model > 0 ? model : item.wpm) + ' wpm',
          Number.isFinite(server) && server > 0 ? 'server ' + Math.round(server) + ' wpm (packet clock)' : null,
          nitroChars > 0 ? 'nitro ' + (nitroWords || 1) + ' word · ' + nitroChars + ' ch' : null,
          Number.isFinite(item.target) ? 'target ' + item.target + ' wpm' : null,
        ].filter(Boolean).join(' · ');

        const row = ownerDoc.createElement('div');
        row.className = 'hist-row';
        row.title = title;

        const timeCell = ownerDoc.createElement('span');
        timeCell.textContent = clockText(item.at) || '—';

        const placeCell = ownerDoc.createElement('b');
        placeCell.className = 'place';
        if (medal) placeCell.dataset.medal = medal;
        placeCell.textContent = placeText;

        const xpCell = ownerDoc.createElement('b');
        xpCell.className = 'xp';
        xpCell.textContent = xpText;

        const wpmCell = ownerDoc.createElement('b');
        wpmCell.className = 'wpm';
        if (nitroChars > 0) {
          const nitroTag = ownerDoc.createElement('i');
          nitroTag.className = 'nitro-tag';
          nitroTag.setAttribute('aria-label', 'nitro');
          nitroTag.textContent = 'N';
          wpmCell.append(nitroTag);
        }
        wpmCell.append(String(Math.round(item.wpm)));
        if (modelText) {
          const modelCell = ownerDoc.createElement('span');
          modelCell.className = 'model';
          modelCell.textContent = modelText;
          wpmCell.append(modelCell);
        }

        const devCell = ownerDoc.createElement('b');
        devCell.className = 'dev';
        if (dev !== null) {
          devCell.dataset.good = Math.abs(dev) <= 2 ? '1' : '0';
          devCell.textContent = (dev >= 0 ? '+' : '-') + Math.round(Math.abs(dev)) + '%';
        }

        row.append(timeCell, placeCell, xpCell, wpmCell, devCell);
        frag.append(row);
      });
    box.replaceChildren(frag);

    // Average and best of what is shown: at a glance, whether it is on trend or
    // the last race was a loose peak.
    const stats = historyStats(raceHistory);
    if (panel.refs.foot) {
      panel.refs.foot.style.display = stats ? 'flex' : 'none';
      if (stats) {
        setText(panel.refs.avg, `${Math.round(stats.avgWpm)} · ${accInt(stats.avgAcc)}%`);
        setText(panel.refs.best, String(Math.round(stats.bestWpm)));
      }
    }
  }

