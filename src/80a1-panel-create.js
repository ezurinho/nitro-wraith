  function createPanelImpl() {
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
    panel.refs = buildPanelRefs(pick);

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

