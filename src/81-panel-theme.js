  /* ==========================================================================
   * 12.B PANEL THEME AND STORAGE BRIDGES
   * ========================================================================== */
  // The theme (paint, set, cycle) and the five storage bridges that warn the
  // other garage window when something changes in the race iframe. It lives apart
  // from 80-panel.js so that file reads as structure; its order in MODULES is
  // later, because the try blocks below run while the module evaluates and by
  // then `panel` already exists.
  /* --------------------------------------------------------------------------
   * Panel theme
   * ------------------------------------------------------------------------ */
  // The skin is sent by data-theme on the root node; the CSS derives edges,
  // halos and accent fills. Here only the attribute changes, the sample is marked
  // active and the choice is saved.
  function applyVisualTheme(root) {
    if (!root || !root.style) return;
    const speed = Number(visualPrefs.rgbSpeed) || 1;
    root.style.setProperty('--nt-rgb-a', visualPrefs.rgbColorA);
    root.style.setProperty('--nt-rgb-b', visualPrefs.rgbColorB);
    root.style.setProperty('--nt-rgb-border-opacity', String(visualPrefs.rgbIntensity / 100));
    root.style.setProperty('--nt-rgb-hue-duration', `${16 / speed}s`);
    root.style.setProperty('--nt-rgb-angle-duration', `${8 / speed}s`);
    root.style.setProperty('--nt-rgb-title-duration', `${6 / speed}s`);
    if (root.dataset.rgbRace !== visualPrefs.rgbRaceMode) root.dataset.rgbRace = visualPrefs.rgbRaceMode;
    if (root.dataset.density !== visualPrefs.density) root.dataset.density = visualPrefs.density;
    if (root.dataset.motion !== visualPrefs.motion) root.dataset.motion = visualPrefs.motion;
    if (root.dataset.scale !== String(visualPrefs.scale)) root.dataset.scale = String(visualPrefs.scale);
    if (root.dataset.contrast !== (visualPrefs.highContrast ? 'high' : 'normal')) {
      root.dataset.contrast = visualPrefs.highContrast ? 'high' : 'normal';
    }
    const focus = visualPrefs.raceFocus ? 'on' : 'off';
    if (root.dataset.focus !== focus) root.dataset.focus = focus;
  }

  function paintTheme() {
    // On the garage page there is no large panel: the small one is painted
    // the same, without depending on `panel.root`.
    if (panel.root) {
      if (panel.root.dataset.theme !== panelTheme) panel.root.dataset.theme = panelTheme;
      applyVisualTheme(panel.root);
      if (panel.refs && panel.refs.themeName) {
        setText(panel.refs.themeName, THEME_LABELS[panelTheme] || panelTheme);
      }
      if (panel.refs && panel.refs.themes) {
        for (const button of panel.refs.themes.querySelectorAll('[data-theme-btn]')) {
          const name = button.dataset.themeBtn;
          const active = name === panelTheme;
          const pressed = active ? 'true' : 'false';
          if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
          setTitle(button, `${THEME_LABELS[name] || name}${active ? ': active' : ': switch theme'}`);
        }
      }
    }

    // The small garage panel uses the same skin, with live sync so changing the
    // theme does not force a page reload.
    try {
      const host = document.getElementById('nt-queue-panel');
      const small = host && host.shadowRoot ? host.shadowRoot.querySelector('.p') : null;
      if (small && small.dataset.theme !== panelTheme) small.dataset.theme = panelTheme;
      applyVisualTheme(small);
      // The garage row `theme` also tells which one is active; without this the
      // cycle changed the skin but the label remained on the previous one.
      const label = host && host.shadowRoot ? host.shadowRoot.querySelector('[data-f="theme"]') : null;
      if (label) {
        const name = THEME_LABELS[panelTheme] || panelTheme;
        label.textContent = name;
        label.setAttribute('aria-label', `Panel theme: ${name}. Activate to cycle.`);
      }
    } catch { /* the garage panel does not exist yet */ }
  }

  function setTheme(name, options = {}) {
    if (!THEMES.includes(name)) return false;
    // A click always repaints, even when the saved name already matches: the
    // DOM can lag behind the variable after a storage event, and a no-op click
    // used to leave the panel on the previous palette.
    const changed = name !== panelTheme;
    panelTheme = name;
    if (options.persist !== false) disk.set(KEYS.panelTheme, name);
    paintTheme();
    if (changed) log(`Theme: ${THEME_LABELS[name]}.`);
    return changed;
  }

  // Alt+T and the garage control share this cycle: the order is TUNE's grid
  // order, the usual one, with no second list that could go stale.
  function cycleTheme() {
    const index = Math.max(0, THEMES.indexOf(panelTheme));
    return setTheme(THEMES[(index + 1) % THEMES.length]);
  }

  // Alt+1..7 picks a skin by its place in the TUNE grid (1 carbon, 2 aurora,
  // 3 sunset, 4 ice, 5 violet, 6 rgb, 7 paper) without cycling through the
  // rest. Any other code returns '' and the key stays with the page.
  function themeForShortcut(code) {
    const match = /^Digit([1-7])$/.exec(String(code || ''));
    if (!match) return '';
    return THEMES[Number(match[1]) - 1] || '';
  }

  // Alt+Shift+T cycles the RGB animation speed through the TUNE ring
  // (0.5x -> 1x -> 2x) and saves it, the same value the speed buttons set.
  function nextRgbSpeed(current) {
    const index = RGB_SPEEDS.indexOf(Number(current));
    return RGB_SPEEDS[(index + 1) % RGB_SPEEDS.length];
  }

  function cycleRgbSpeed() {
    const next = nextRgbSpeed(visualPrefs.rgbSpeed);
    setVisualPref('rgbSpeed', next);
    log(`RGB speed: ${next}x.`);
    return next;
  }

  // Alt+P pauses or resumes the loop from the keyboard, like the footer button.
  // A stopped session has that button disabled, so the key is consumed and
  // changes nothing. Returns '' when the key is not ours, 'toggle' to flip the
  // pause and 'ignore' when the session is stopped.
  function pauseHotkeyCommand(info, stopped) {
    if (!info || !info.altKey || info.ctrlKey || info.metaKey) return '';
    if (info.code !== 'KeyP') return '';
    return stopped ? 'ignore' : 'toggle';
  }

  // Test bench hook: the visual capture forces a skin without a DOM chip.
  try {
    window.__ntaDebug = window.__ntaDebug || {};
    window.__ntaDebug.setTheme = (name) => setTheme(String(name));
    window.__ntaDebug.getTheme = () => panelTheme;
  } catch { /* no window */ }

  // The garage panel lives in the window above and the selector in the iframe
  // of the race: the storage notice is the bridge between the two. Also
  // covers another open tab with the same profile.
  try {
    addEventListener('storage', (event) => {
      if (event.key !== KEYS.panelTheme || !THEMES.includes(event.newValue)) return;
      if (event.newValue === panelTheme) return;
      panelTheme = event.newValue;
      paintTheme();
      // The garage lives in the top window: ask it to repaint with the new
      // palette instead of waiting for the next unrelated paint.
      requestGaragePaint();
      log(`Theme: ${THEME_LABELS[panelTheme]} (other tab).`);
    });
  } catch { /* blocked storage */ }

  try {
    addEventListener('storage', (event) => {
      if (event.key !== KEYS.visuals || !event.newValue) return;
      try {
        visualPrefs = normalizeVisualPrefs(JSON.parse(event.newValue));
      } catch { return; }
      paintTheme();
      if (typeof paintConfig === 'function') paintConfig();
    });
  } catch { /* blocked storage */ }

  // AFK farming and its keep-alive are changed from TUNE (iframe) or from the
  // garage button (parent window). Without this bridge, CONFIG.queue.backgroundFarm
  // kept the boot value in the other window and the switch seemed to do nothing
  // until reload. The storage event reaches the other window and other tabs with
  // the same profile.
  try {
    addEventListener('storage', (event) => {
      if (event.key !== KEYS.prefs || !event.newValue) return;
      let saved = null;
      try { saved = JSON.parse(event.newValue); } catch { return; }
      if (!saved) return;

      const hasFarm = typeof saved.backgroundFarm === 'boolean';
      const hasKeepAlive = typeof saved.keepAlive === 'boolean';
      const hasPauses = typeof saved.humanPauses === 'boolean';
      const hasPresetFields = typeof saved.useNitro === 'boolean'
        || typeof saved.nitroStrategy === 'string'
        || typeof saved.breaks === 'boolean'
        || typeof saved.challenges === 'boolean'
        || typeof saved.notifications === 'boolean';
      if (!hasFarm && !hasKeepAlive && !hasPauses && !hasPresetFields) return;

      let changed = false;
      if (hasFarm) {
        const next = saved.backgroundFarm === true;
        if (next !== backgroundFarm()) {
          CONFIG.queue.backgroundFarm = next;
          changed = true;
          log(next
            ? 'AFK farming: on (other panel). Hiding this tab keeps the queue running.'
            : 'AFK farming: off (other panel). New races only start while this tab is visible.');
        }
      }
      if (hasKeepAlive) {
        const next = saved.keepAlive === true;
        if (next !== (CONFIG.queue.keepAlive === true)) {
          CONFIG.queue.keepAlive = next;
          changed = true;
          log(next
            ? 'AFK keep-alive: on (other panel).'
            : 'AFK keep-alive: off (other panel).');
        }
      }
      if (hasPauses) {
        const next = saved.humanPauses !== false;
        if (next !== (CONFIG.humanize.pauses !== false)) {
          CONFIG.humanize.pauses = next;
          if (typeof refreshPauseModel === 'function') refreshPauseModel();
          changed = true;
          log(next
            ? 'Natural pauses: on (other panel).'
            : 'Natural pauses: off, flat cadence (other panel).');
        }
      }
      if (typeof saved.useNitro === 'boolean' && (CONFIG.useNitro !== false) !== saved.useNitro) {
        CONFIG.useNitro = saved.useNitro;
        changed = true;
      }
      if (typeof saved.nitroStrategy === 'string'
        && normalizeNitroStrategy(CONFIG.nitroStrategy) !== normalizeNitroStrategy(saved.nitroStrategy)) {
        CONFIG.nitroStrategy = normalizeNitroStrategy(saved.nitroStrategy);
        changed = true;
      }
      if (typeof saved.breaks === 'boolean' && (CONFIG.breaks.enabled !== false) !== saved.breaks) {
        CONFIG.breaks.enabled = saved.breaks;
        changed = true;
      }
      if (typeof saved.challenges === 'boolean' && (CONFIG.challenges.enabled !== false) !== saved.challenges) {
        CONFIG.challenges.enabled = saved.challenges;
        changed = true;
      }
      if (typeof saved.notifications === 'boolean'
        && (CONFIG.notifications.enabled === true) !== saved.notifications) {
        CONFIG.notifications.enabled = saved.notifications;
        changed = true;
      }
      if (!changed) return;
      if (!hasFarm && !hasKeepAlive && !hasPauses) log('Preset settings updated (other panel).');
      syncKeepAlive();
      if (typeof paintConfig === 'function') paintConfig();
      if (typeof paintPresets === 'function') paintPresets();
      if (panel.refs) updatePanel();
    });
  } catch { /* blocked storage */ }

  // Caps and times live in localStorage and are edited in the race dashboard.
  // The storage notice carries them to the other window (garage/queue) without a
  // reload, so the queue does not open a race with a stale limit.
  try {
    addEventListener('storage', (event) => {
      const key = event.key;
      if (!key) return;
      // Day off clearing removes the key, so it is read before the empty-value
      // guard below: a cleared date must reach this window too.
      if (key === KEYS.dayOff) {
        session.dayOff = dayOffKey(event.newValue);
        updatePanel();
        if (session.activeOn) scheduleActiveResume();
        return;
      }
      if (!event.newValue) return;
      if (key === KEYS.dailyRaceLimit || key === KEYS.dailyXpLimit || key === KEYS.dailyMinuteLimit) invalidateTodayCache();
      const value = Number(event.newValue);
      let changed = false;

      if (key === KEYS.raceLimit && Number.isFinite(value)) {
        session.raceLimit = clamp(value | 0, 0, 500);
        changed = true;
      } else if (key === KEYS.timeLimit && Number.isFinite(value)) {
        const next = clamp(value | 0, 0, 1440);
        if (next && !session.tandaStartedAt && session.races > 0) session.tandaStartedAt = Date.now();
        session.timeLimit = next;
        changed = true;
      } else if (key === KEYS.xpLimit && Number.isFinite(value)) {
        session.xpLimit = clamp(value | 0, 0, 1000000);
        changed = true;
      } else if (key === KEYS.dailyRaceLimit && Number.isFinite(value)) {
        session.dailyRaceLimit = clamp(value | 0, 0, 2000);
        changed = true;
      } else if (key === KEYS.dailyXpLimit && Number.isFinite(value)) {
        session.dailyXpLimit = clamp(value | 0, 0, 10000000);
        changed = true;
      } else if (key === KEYS.dailyMinuteLimit && Number.isFinite(value)) {
        session.dailyMinuteLimit = clamp(value | 0, 0, 1440);
        changed = true;
      } else if (key === KEYS.activeOn) {
        session.activeOn = event.newValue === '1';
        changed = true;
      } else if (key === KEYS.activeStart || key === KEYS.activeEnd) {
        if (Number.isFinite(value)) {
          if (key === KEYS.activeStart) session.activeStart = clamp(value | 0, 0, 23);
          else session.activeEnd = clamp(value | 0, 0, 23);
          changed = true;
        }
      } else if (key === KEYS.activeDays) {
        const mask = parseInt(event.newValue, 10);
        if (Number.isFinite(mask)) {
          session.activeDays = activeDaysMask(mask);
          changed = true;
        }
      }

      if (!changed) return;
      updatePanel();
      if (session.activeOn) scheduleActiveResume();
    });
  } catch { /* blocked storage */ }

  // Short boot caches cannot survive a change made to
  // another window. This event invalidates them before the next tick reads.
  try {
    addEventListener('storage', (event) => {
      const key = event.key;
      if (!key) {
        clearPersistRaw();
        countReadCache.clear();
        calibrationReadAt = 0;
        return;
      }
      if (key === 'persist:nt') clearPersistRaw();
      // Another tab signed in with another account: it cannot keep typing with the
      // previous range. On reload, boot clears calibration and reads it again from
      // the new account.
      if (key === 'persist:nt' || key === 'player_token') {
        const id = readAccountIdentity();
        const stored = disk.get(KEYS.calibrationAccount, '');
        if (Date.now() >= accountReloadMutedUntil && id && stored && id !== stored) {
          location.reload();
          return;
        }
      }
      if (key === KEYS.calibrationAt) calibrationReadAt = 0;
      countReadCache.delete(key);
    });
  } catch { /* blocked storage */ }

  // The season snapshot is written by the /season tab and read by the race page.
  // The storage event bridges the two without a reload.
  try {
    addEventListener('storage', (event) => {
      if (event.key === KEYS.ntUser) {
        seasonRefreshFromUser(true);
      } else if (event.key !== KEYS.season) return;
      if (panel.refs) panel.seasonSig = '';
      paintSeason(true);
    });
  } catch { /* blocked storage */ }
