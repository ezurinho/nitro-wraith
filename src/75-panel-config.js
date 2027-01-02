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
      preset: presetCurrentId(),
      visuals: { ...visualPrefs },
      raceLimit: session.raceLimit,
      xpLimit: session.xpLimit,
      timeLimit: session.timeLimit,
      // The three daily caps and the daily goal belong to the same config: a
      // profile moved to another browser keeps its day budget too.
      dailyRaceLimit: session.dailyRaceLimit,
      dailyXpLimit: session.dailyXpLimit,
      dailyMinuteLimit: session.dailyMinuteLimit,
      dailyGoal: goalValue(),
      goalStop: goalStopValue(),
      activeHours: {
        on: session.activeOn === true,
        start: session.activeStart,
        end: session.activeEnd,
        days: activeDaysMask(session.activeDays),
        off: dayOffKey(session.dayOff),
      },
      humanPauses: CONFIG.humanize.pauses !== false,
      sound: sfxOn === true,
      breaks: CONFIG.breaks.enabled !== false,
      mysteryBox: CONFIG.mysteryBox.enabled !== false,
      achievements: CONFIG.achievements.enabled !== false,
      achAuto: CONFIG.achievements.autoVisit !== false,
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

  // Header race badge: one short string for the panel head. It uses the same
  // count as the Live fact, so folding the panel does not hide the race number.
  // Pure, so the test can check it without a browser.
  function raceBadgeText(races, typing, endedAt) {
    const count = Math.max(0, Number(races) || 0) + (typing && !endedAt ? 1 : 0);
    return count > 0 ? `#${count}` : '';
  }

  // Health center: a summary that says WHAT to review without forcing you to
  // read all of TUNE. It does not create a "healthy" state if calibration or
  // the update is missing.
  // Pure: one row per setup fact, with the cause in words. The test can call
  // this without a browser; the button only feeds it live values.
  function setupCheckFrom(input = {}) {
    const rows = [
      {
        key: 'account',
        ok: input.account === true,
        detail: input.accountText || 'no account calibration',
      },
      {
        key: 'update',
        ok: input.updateOk !== false,
        detail: input.updateText || 'not checked',
      },
      {
        key: 'afk',
        ok: input.afkOk !== false,
        detail: input.afkText || 'visible-only',
      },
      {
        key: 'storage',
        ok: input.storageOk !== false,
        detail: input.storageText || 'local storage available',
      },
      {
        key: 'panel',
        ok: input.panelOk !== false,
        detail: input.panelText || 'mounted',
      },
      {
        key: 'claim',
        ok: input.claimOk !== false,
        detail: input.claimText || 'on · no claim yet',
      },
      {
        key: 'history',
        ok: input.historyOk !== false,
        detail: input.historyText || 'no saved races yet',
      },
    ];
    const failed = rows.filter((row) => !row.ok);
    const passed = rows.length - failed.length;
    return {
      rows,
      failed,
      passed,
      total: rows.length,
      score: `${passed}/${rows.length}`,
      summary: failed.length ? `${failed.length} to review` : 'all clear',
      note: failed.length
        ? `Setup: ${failed.map((row) => `${row.key} (${row.detail})`).join('; ')}.`
        : `Setup: ${rows.map((row) => `${row.key} ${row.detail}`).join('; ')}.`,
    };
  }

  // The history row of the setup score. It counts saved races, not today's: a
  // morning before the first race still has a week of rows, and that is a pass,
  // not "no saved races yet". Pure, so the test can read the words.
  function historyRowText(saved, best, week, run) {
    const count = Number(saved) || 0;
    if (count < 1) return 'no saved races yet';
    return `${count} saved${best ? ` · best ${best.wpm} wpm` : ' · none today'}`
      + `${week ? ` · ${week.pct}% on target` : ''}${run ? ` · run ${run.run}` : ''}`;
  }

  // Live values for the setup score. The strip, the Health center and the
  // garage row read this one result. It reads local state only; it never calls
  // the network.
  function setupScoreNow() {
    const up = updateHealth();
    const keep = keepAliveInfo();
    const afk = afkHealthInfo();
    const accountText = accountStats
      ? `${accountStats.wpm || '?'} avg · ${accountStats.races || '?'} races`
      : calibratedRange ? `${calibratedRange.min}-${calibratedRange.max} wpm` : 'no data';
    const boxLast = Number(disk.get(BOX_STATE_LAST, 0)) || 0;
    const boxFail = Number(disk.get(BOX_STATE_FAIL, 0)) || 0;
    const claimOn = CONFIG.mysteryBox.enabled === true;
    const claimFailed = claimOn && boxFail > boxLast
      && Date.now() - boxFail < CONFIG.mysteryBox.retryAfterErrorMs;
    const best = bestToday(raceHistory);
    const week = weekTargets(raceHistory);
    const run = targetRun(raceHistory);
    // The row is about saved races, not about today: a morning with no race yet
    // still has a week of rows, and calling that "no saved races yet" was false.
    const saved = raceHistory.length;
    const historyOk = saved > 0;
    const historyText = historyRowText(saved, best, week, run);
    return setupCheckFrom({
      account: Boolean(accountStats || calibratedRange),
      accountText,
      updateOk: up.good !== false,
      updateText: up.text,
      afkOk: !(backgroundFarm() && (afk.state === 'blocked' ||
        (CONFIG.queue.afkRequireKeepAlive === true && keep.label !== 'on'))),
      afkText: backgroundFarm() ? `${afk.state} · ${keep.label}` : 'visible-only',
      storageOk: true,
      storageText: 'local settings readable',
      panelOk: Boolean(panel.root && panel.root.isConnected),
      panelText: panel.root && panel.root.isConnected ? 'mounted' : 'not mounted',
      claimOk: !claimFailed,
      claimText: !claimOn ? 'off'
        : claimFailed ? 'on · last attempt failed; retry later'
          : boxLast ? `on · last claim ${elapsedText(boxLast, true)}` : 'on · no claim yet',
      historyOk,
      historyText,
    });
  }

  // One score on the Live strip and in the Health center. The strip names the
  // first failed fact in text; a failed fact is never color-only.
  function paintSetupScore(result) {
    if (!panel.refs) return result || setupScoreNow();
    const value = result || setupScoreNow();
    const state = value.failed.length ? 'warn' : 'ok';
    if (panel.root && panel.root.dataset.setup !== state) panel.root.dataset.setup = state;
    if (panel.refs.setupScore) setText(panel.refs.setupScore, value.score);
    if (panel.refs.setupNote) {
      setText(panel.refs.setupNote, value.failed.length ? value.failed[0].key : 'all clear');
    }
    if (panel.refs.setupStrip && panel.refs.setupStrip.dataset.state !== state) {
      panel.refs.setupStrip.dataset.state = state;
    }
    if (panel.refs.setupStrip) {
      const label = `Check my setup: ${value.score} checks pass. ${value.note}`;
      setTitle(panel.refs.setupStrip, label);
      if (panel.refs.setupStrip.getAttribute('aria-label') !== label) {
        panel.refs.setupStrip.setAttribute('aria-label', label);
      }
    }
    if (panel.refs.healthScore) setText(panel.refs.healthScore, `${value.passed} of ${value.total}`);
    return value;
  }

  let setupCheckNote = '';
  let setupCheckAt = 0;

  function runSetupCheck() {
    if (!panel.refs) return null;
    const result = setupScoreNow();
    const freeze = refreshAfkFreezeStats();
    setupCheckNote = result.note;
    setupCheckAt = Date.now();
    if (panel.refs.healthNote) {
      setText(panel.refs.healthNote, result.note);
      setTitle(panel.refs.healthNote, `${result.note} Freezes recorded: ${freeze.count || 0}.`);
    }
    paintSetupScore(result);
    log(`Check my setup: ${result.summary}. ${result.note}`);
    return result;
  }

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
    let note = !accountStats && !calibratedRange
      ? 'First run: open the garage and let calibration read this account. AFK stays off until you enable it; the report has the full state.'
      : issues.length
        ? `Review: ${[...new Set(issues)].join(', ')}. The report includes the flight recorder and the exact AFK state.`
        : `Account ${account}; AFK ${afkGate}; update ${up.text}; freezes ${freezeText}.`;
    if (setupCheckNote && Date.now() - setupCheckAt < 15000) note = setupCheckNote;
    setText(panel.refs.healthNote, note);
    setTitle(panel.refs.healthNote, `${note} Copy report puts the full diagnostic on the clipboard.`);
    paintSetupScore();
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
      achievements: CONFIG.achievements.enabled !== false,
      achAuto: CONFIG.achievements.autoVisit !== false,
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
      humanPauses: CONFIG.humanize.pauses !== false,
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
    paintPresets();
    paintUpdateHealth();
    paintNitroPreview();
  }


  // Log view lists: the last closed sessions and the latest notices. They are
  // built node by node, not with innerHTML: anything in localStorage could have
  // written the content.
