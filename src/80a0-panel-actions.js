  function setupPanelActions(shadow) {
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
    if (panel.refs.activeDayOffRow) {
      panel.refs.activeDayOffRow.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleDayOff();
      });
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
    panel.leagueSig = '';

    // On the real site the race panel starts folded under 1500 px, so the
    // header sits below the race and leaves the track and the typing box clear.
    // The automatic state is not saved: a later window at 1920 still opens.
    const savedCollapsed = disk.get(KEYS.panelCollapsed);
    const nitroHost = /(^|\.)nitrotype\.com$/i.test(location.hostname);
    const autoCollapsed = savedCollapsed == null && nitroHost && window.innerWidth < 1500;
    applyCollapsed(autoCollapsed || savedCollapsed === '1', { persist: false });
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
        setPaceProfile(nextPaceProfile(paceProfile));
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

    for (const box of [panel.refs.presets, panel.refs.presetCard]) {
      if (!box) continue;
      box.addEventListener('click', (event) => {
        const button = event.target && event.target.closest ? event.target.closest('[data-preset]') : null;
        if (!button) return;
        event.stopPropagation();
        applyPreset(button.dataset.preset);
        button.focus();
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

    if (panel.refs.uiMode) {
      panel.refs.uiMode.addEventListener('click', (event) => {
        event.stopPropagation();
        cycleUiMode();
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

        if (chip.dataset.activeDay !== undefined) {
          toggleActiveDay(Number(chip.dataset.activeDay));
        } else if (chip.dataset.pace) {
          setPaceProfile(chip.dataset.pace);
        } else if (chip.dataset.motionBtn) {
          setVisualPref('motion', chip.dataset.motionBtn);
          paintVisualControls();
        } else if (chip.dataset.visualToggle) {
          const key = chip.dataset.visualToggle;
          setVisualPref(key, key === 'highContrast' ? visualPrefs.highContrast !== true : visualPrefs.raceFocus === false);
          paintVisualControls();
        } else if (chip.dataset.toggle === 'goalStop') {
          const next = goalStopWrite(!goalStopValue());
          updatePanel();
          log(next
            ? "Goal stop: on, the queue stops when today's race goal is reached."
            : 'Goal stop: off.');
        } else if (chip.dataset.toggle === 'autoSticker') {
          CONFIG.stickers.autoSticker = CONFIG.stickers.autoSticker !== true;
          savePrefs();
          paintConfig();
          log(`auto sticker ${CONFIG.stickers.autoSticker ? 'on' : 'off'}.`);
        } else if (chip.dataset.toggle === 'useNitro') {
          setUseNitro(CONFIG.useNitro === false);
        } else if (chip.dataset.toggle === 'humanPauses') {
          setHumanPauses(CONFIG.humanize.pauses === false);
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
        } else if (chip.dataset.toggle === 'achAuto') {
          const next = CONFIG.achievements.autoVisit === false;
          CONFIG.achievements.autoVisit = next;
          savePrefs();
          paintConfig();
          updatePanel();
          log(next
            ? 'Achievements full auto: on, the bot visits /achievements between races.'
            : 'Achievements full auto: off.');
        } else if (chip.dataset.toggle && CONFIG[chip.dataset.toggle]) {
          const key = chip.dataset.toggle;
          const previous = CONFIG[key].enabled !== false;
          const next = !previous;
          if (!applyPersistedToggle(key, previous, next,
            (value) => { CONFIG[key].enabled = value; }, savePrefs, paintConfig)) return;
          paintConfig();
          log(`${key} ${next ? 'on' : 'off'}.`);
        } else if (chip.dataset.act === 'achScan') {
          // One immediate look: the worker skips the wait estimates, not the
          // human gap after a claim (that is in storage, not in this call).
          const api = window.__ntaAchievements;
          if (api && typeof api.scanNow === 'function') {
            api.scanNow().then((view) => {
              if (view && view.line) log(view.line);
              if (typeof updatePanel === 'function') updatePanel();
            }).catch(() => { /* the next look recounts */ });
          }
        } else if (chip.dataset.act === 'export') {
          exportConfig(chip);
        } else if (chip.dataset.act === 'import') {
          importConfig();
        } else if (chip.dataset.act === 'setup-check') {
          runSetupCheck();
        } else if (chip.dataset.act === 'dryRun') {
          runDryRace();
        } else if (chip.dataset.act === 'report') {
          exportDiagnostics(chip);
        } else if (chip.dataset.act === 'csv') {
          exportSessionsCsv();
        } else if (chip.dataset.act === 'json') {
          exportSessionsJson();
        } else if (chip.dataset.act === 'importJson') {
          if (panel.refs.historyFile) panel.refs.historyFile.click();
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

    if (panel.refs.recapCopy) {
      panel.refs.recapCopy.addEventListener('click', (event) => {
        event.stopPropagation();
        copyLastRecap();
        panel.refs.recapCopy.focus();
      });
    }

    if (panel.refs.sessCopy) {
      panel.refs.sessCopy.addEventListener('click', (event) => {
        event.stopPropagation();
        copySessionStats();
        panel.refs.sessCopy.focus();
      });
    }

    if (panel.refs.weekCopy) {
      panel.refs.weekCopy.addEventListener('click', (event) => {
        event.stopPropagation();
        copyWeekRecap();
        panel.refs.weekCopy.focus();
      });
    }

    if (panel.refs.historyVsExport) {
      panel.refs.historyVsExport.addEventListener('click', (event) => {
        event.stopPropagation();
        exportCompareJson();
        panel.refs.historyVsExport.focus();
      });
    }

    if (panel.refs.historyVsCsv) {
      panel.refs.historyVsCsv.addEventListener('click', (event) => {
        event.stopPropagation();
        exportCompareCsv();
        panel.refs.historyVsCsv.focus();
      });
    }

    if (panel.refs.historyVsWindow) {
      panel.refs.historyVsWindow.addEventListener('click', (event) => {
        const btn = event.target && event.target.closest ? event.target.closest('[data-window]') : null;
        if (!btn) return;
        event.stopPropagation();
        setCompareWindow(btn.dataset.window);
        paintHistoryVsAverage();
        btn.focus();
      });
    }

    if (panel.refs.raceGoalInput) {
      panel.refs.raceGoalInput.addEventListener('change', (event) => {
        event.stopPropagation();
        const goal = setRaceGoal(panel.refs.raceGoalInput.value);
        panel.refs.raceGoalInput.value = goal === null ? '' : String(goal);
        paintRaceGoal();
      });
    }

    if (panel.refs.scoreGoalInput) {
      panel.refs.scoreGoalInput.addEventListener('change', (event) => {
        event.stopPropagation();
        const goal = setScoreGoal(panel.refs.scoreGoalInput.value);
        panel.refs.scoreGoalInput.value = goal === null ? '' : String(goal);
        paintScoreWhatIf();
      });
    }

    if (panel.refs.scoreWpmInput) {
      panel.refs.scoreWpmInput.addEventListener('change', (event) => {
        event.stopPropagation();
        const value = setScoreWpm(panel.refs.scoreWpmInput.value);
        panel.refs.scoreWpmInput.value = value === null ? '' : String(value);
        paintScoreWhatIf();
      });
    }

    if (panel.refs.scoreAccInput) {
      panel.refs.scoreAccInput.addEventListener('change', (event) => {
        event.stopPropagation();
        const value = setScoreAcc(panel.refs.scoreAccInput.value);
        panel.refs.scoreAccInput.value = value === null ? '' : String(value);
        paintScoreWhatIf();
      });
    }

    if (panel.refs.historyFilter) {
      panel.refs.historyFilter.addEventListener('change', (event) => {
        event.stopPropagation();
        setHistoryFilter(panel.refs.historyFilter.value);
        renderHistory();
      });
    }

    if (panel.refs.historySort) {
      panel.refs.historySort.addEventListener('change', (event) => {
        event.stopPropagation();
        setHistorySort(panel.refs.historySort.value);
        renderHistory();
      });
    }

    if (panel.refs.history) {
      panel.refs.history.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        const current = event.target && event.target.closest ? event.target.closest('.hist-row') : null;
        if (!current) return;
        const rows = [...panel.refs.history.querySelectorAll('.hist-row')];
        const index = rows.indexOf(current);
        if (index < 0) return;
        const next = event.key === 'ArrowDown'
          ? Math.min(rows.length - 1, index + 1)
          : Math.max(0, index - 1);
        event.preventDefault();
        event.stopPropagation();
        if (next === index) return;
        rows[next].focus();
        rows[next].click();
      });
    }

    if (panel.refs.historyDetail) {
      panel.refs.historyDetail.addEventListener('click', (event) => {
        const close = event.target && event.target.closest ? event.target.closest('[data-hist-detail-close]') : null;
        if (!close) return;
        event.stopPropagation();
        closeHistoryDetail();
      });
      panel.refs.historyDetail.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        closeHistoryDetail();
      });
    }

    if (panel.refs.historyFile) {
      panel.refs.historyFile.addEventListener('change', (event) => {
        event.stopPropagation();
        const file = panel.refs.historyFile.files && panel.refs.historyFile.files[0];
        if (file) importHistoryFile(file);
        panel.refs.historyFile.value = '';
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
  }
