  function createPanelImpl() {
    if (document.getElementById(PANEL_ID) || !document.body) return;

    // A new panel brings new nodes: the signatures of the previous one are no longer valid.
    panel.calSig = '';
    panel.accSig = null;
    panel.updateHealthAt = 0;

    registerThemeProperties();
    installDock();

    const host = document.createElement('div');
    host.id = PANEL_ID;
    host.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483000;';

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

    if (panel.refs.leagueRefresh) {
      panel.refs.leagueRefresh.addEventListener('click', (event) => {
        event.stopPropagation();
        leagueRefresh(true);
      });
    }
    if (panel.refs.leagueOpen) {
      panel.refs.leagueOpen.addEventListener('click', (event) => {
        event.stopPropagation();
        try {
          window.open('https://www.nitrotype.com/leagues', '_blank', 'noopener');
          setText(panel.refs.leagueNote, 'Leagues opened. This card refreshes when that tab finishes loading.');
        } catch {
          location.href = '/leagues';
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
    if (panel.refs.dailyTimeRow) {
      panel.refs.dailyTimeRow.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = DAILY_MINUTE_STEPS.find((value) => value > session.dailyMinuteLimit);
        setDailyTimeLimit(next === undefined ? 0 : next);
      });
    }
    if (panel.refs.dailyTimeSlider) {
      panel.refs.dailyTimeSlider.addEventListener('input', (event) => {
        event.stopPropagation();
        const index = clamp(parseInt(panel.refs.dailyTimeSlider.value, 10) || 0, 0, DAILY_MINUTE_STEPS.length - 1);
        setDailyTimeLimit(DAILY_MINUTE_STEPS[index]);
      });
      paintDailyTimeSlider();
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
    // On a narrow screen the full panel covers the race. Start folded so only
    // the header and the race number sit over the page. A saved choice wins,
    // but the automatic start is not saved: the race iframe is narrower than
    // the page, so it must read the top window width and let a later wide
    // window open the panel again.
    const realSite = /(^|\.)nitrotype\.com$/.test(location.hostname);
    let viewWidth = window.innerWidth;
    try { viewWidth = window.top.innerWidth || viewWidth; } catch { /* cross-origin frame */ }
    const autoCollapse = realSite && viewWidth < 1500
      && disk.get(KEYS.panelCollapsed) == null;
    setupPanelActions(shadow);
    if (autoCollapse) applyCollapsed(true, { persist: false });
    paintSetupScore();

    renderLivePasses();

    // The rail remembers the last view, and the position: open Tune and return
    // tomorrow and the panel should not go back to Live. The value is matched
    // against the real tab order, not against any saved string.
    const savedTab = disk.get(KEYS.panelTab);
    showTab(TAB_ORDER.includes(savedTab) ? savedTab : 'stats');
    applyUiMode(disk.get(KEYS.uiMode) === 'advanced' ? 'advanced' : 'simple', { persist: false });
    try {
      addEventListener('storage', (event) => {
        if (event.key !== KEYS.uiMode) return;
        applyUiMode(event.newValue === 'advanced' ? 'advanced' : 'simple', { persist: false });
      });
    } catch { /* no storage events */ }

    // The panel exists from here on: the state owner may repaint it.
    panelReady = true;
    runAgentCycle();
    paintConfig();
    updatePanel();
  }

