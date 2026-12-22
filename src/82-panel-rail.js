  /* ==========================================================================
   * 12.C PANEL RAIL AND SLIDER FILL
   * ========================================================================== */
  // The order of the tabs, the change of view and the green filling of the five
  // sliders (races, minutes, XP and active window). TAB_ORDER leaves with
  // its only consumer, showTab: no one else reads it, so there is no order that
  // can drift between two files.
  /* --------------------------------------------------------------------------
   * Rail tabs
   * ------------------------------------------------------------------------ */
  const TAB_ORDER = ['stats', 'tune', 'log', 'info'];

  // The rail changes view and the settings view is the drawer (⚙): this way
  // the button still always means "settings" and there are no two mechanisms
  // fighting for the same space. An inactive view mounts the first time it is
  // opened. Its fields already exist inside the <template>, so background
  // overrides are not lost: when the content moves to the DOM it appears with
  // current data.
  function hydrateView(name) {
    if (!panel.host || !panel.host.shadowRoot || !panel.mountedViews) return false;
    if (panel.mountedViews.has(name)) return false;

    const shadow = panel.host.shadowRoot;
    const template = shadow.querySelector(`template[data-view="${name}"]`);
    const views = shadow.querySelector('.views');
    if (!template || !views) return false;

    views.appendChild(template.content);
    template.remove();
    panel.mountedViews.add(name);
    if (name === 'log') {
      // The saved-races card lives in the Live section so its refs exist before
      // this lazy view mounts; the Live skin hides it. Move it into LOG once,
      // then repaint so the chart reads the mounted width and theme colours.
      const logView = shadow.querySelector('.v-log');
      const histCard = shadow.querySelector('.v-stats .hist');
      const card = histCard && histCard.closest ? histCard.closest('.card') : null;
      if (logView && card && card.parentElement !== logView) {
        const anchor = logView.querySelector('[data-log-sec="sessions"]') || logView.querySelector('.card');
        logView.insertBefore(card, anchor || null);
      }
      panel.logSig = '';
      panel.chSig = '';
      paintLogLists();
      paintChallengeList();
      renderHistory();
    }
    return true;
  }

  function showTab(name) {
    if (!panel.root || !TAB_ORDER.includes(name)) return;

    hydrateView(name);
    const index = TAB_ORDER.indexOf(name);
    panel.root.dataset.tab = name;
    disk.set(KEYS.panelTab, name);
    if (panel.refs.rail) {
      if (panel.refs.rail.dataset.index !== String(index)) {
        panel.refs.rail.dataset.index = String(index);
      }
      // The rail is announced as a tablist: only the active tab enters the tab
      // order. Arrow keys move between views without using the mouse.
      for (const button of panel.refs.rail.querySelectorAll('[data-tab-btn]')) {
        const active = button.dataset.tabBtn === name;
        const selected = active ? 'true' : 'false';
        if (button.getAttribute('aria-selected') !== selected) {
          button.setAttribute('aria-selected', selected);
        }
        button.tabIndex = active ? 0 : -1;
      }
    }

    const tune = name === 'tune';
    if (panel.root.dataset.cfg !== (tune ? '1' : '0')) panel.root.dataset.cfg = tune ? '1' : '0';
    if (panel.refs.gear) {
      panel.refs.gear.dataset.open = tune ? '1' : '0';
      setTitle(panel.refs.gear, tune
        ? 'Back to the live stats'
        : 'Settings: pace profile, switches, session limit and export/import of the config');
    }

    if (tune) paintConfig();
  }

  // The green fill of the slider is not set by the browser: it is calculated by hand
  // with --fill, which is what the rail gradient reads.
  function paintLimitSlider() {
    const input = panel.refs && panel.refs.limitSlider;
    if (!input) return;

    const index = LIMIT_STEPS.indexOf(session.raceLimit) >= 0 ? LIMIT_STEPS.indexOf(session.raceLimit) : 0;
    if (input.value !== String(index)) input.value = String(index);
    const fill = `${(index / (LIMIT_STEPS.length - 1)) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const title = session.raceLimit
      ? `Races per session: ${session.raceLimit}`
        + (session.raceLimit >= 25 ? ' · the session bonus is capped at 250 XP per race' : '')
      : 'Races per session: free (the bot keeps going until you stop it)';
    if (input.title !== title) input.title = title;
  }

  // The same filling, for the minute slider.
  function paintTimeSlider() {
    const input = panel.refs && panel.refs.timeSlider;
    if (!input) return;

    const index = TIME_LIMIT_STEPS.indexOf(session.timeLimit) >= 0 ? TIME_LIMIT_STEPS.indexOf(session.timeLimit) : 0;
    if (input.value !== String(index)) input.value = String(index);
    const fill = `${(index / (TIME_LIMIT_STEPS.length - 1)) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const title = session.timeLimit
      ? `Minutes per session: ${session.timeLimit}`
      : 'Minutes per session: free (the bot keeps going until you stop it)';
    if (input.title !== title) input.title = title;
  }

  // And the same filling, for the XP slider.
  function paintXpSlider() {
    const input = panel.refs && panel.refs.xpSlider;
    if (!input) return;

    const index = XP_LIMIT_STEPS.indexOf(session.xpLimit) >= 0 ? XP_LIMIT_STEPS.indexOf(session.xpLimit) : 0;
    if (input.value !== String(index)) input.value = String(index);
    const fill = `${(index / (XP_LIMIT_STEPS.length - 1)) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const xpTitle = session.xpLimit
      ? `XP per session: ${session.xpLimit.toLocaleString()}`
      : 'XP per session: free (the bot keeps going until you stop it)';
    if (input.title !== xpTitle) input.title = xpTitle;
  }

  function paintDailyRaceSlider() {
    const input = panel.refs && panel.refs.dailyRaceSlider;
    if (!input) return;

    const index = DAILY_RACE_STEPS.indexOf(session.dailyRaceLimit) >= 0 ? DAILY_RACE_STEPS.indexOf(session.dailyRaceLimit) : 0;
    if (input.value !== String(index)) input.value = String(index);
    const fill = `${(index / (DAILY_RACE_STEPS.length - 1)) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const title = session.dailyRaceLimit
      ? `Races per day: ${session.dailyRaceLimit}`
      : 'Races per day: free (no daily race budget)';
    if (input.title !== title) input.title = title;
  }

  function paintDailyXpSlider() {
    const input = panel.refs && panel.refs.dailyXpSlider;
    if (!input) return;

    const index = DAILY_XP_STEPS.indexOf(session.dailyXpLimit) >= 0 ? DAILY_XP_STEPS.indexOf(session.dailyXpLimit) : 0;
    if (input.value !== String(index)) input.value = String(index);
    const fill = `${(index / (DAILY_XP_STEPS.length - 1)) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const title = session.dailyXpLimit
      ? `XP per day: ${session.dailyXpLimit.toLocaleString()}`
      : 'XP per day: free (no daily XP budget)';
    if (input.title !== title) input.title = title;
  }

  function paintDailyTimeSlider() {
    const input = panel.refs && panel.refs.dailyTimeSlider;
    if (!input) return;

    const index = DAILY_MINUTE_STEPS.indexOf(session.dailyMinuteLimit) >= 0 ? DAILY_MINUTE_STEPS.indexOf(session.dailyMinuteLimit) : 0;
    if (input.value !== String(index)) input.value = String(index);
    const fill = `${(index / (DAILY_MINUTE_STEPS.length - 1)) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const title = session.dailyMinuteLimit
      ? `Minutes of racing per day: ${session.dailyMinuteLimit}`
      : 'Minutes of racing per day: free (no daily time budget)';
    if (input.title !== title) input.title = title;
  }

  function paintActiveSlider(which) {
    const input = panel.refs && (which === 'start' ? panel.refs.activeStartSlider : panel.refs.activeEndSlider);
    if (!input) return;

    const hour = which === 'start' ? session.activeStart : session.activeEnd;
    if (input.value !== String(hour)) input.value = String(hour);
    const fill = `${(hour / 23) * 100}%`;
    if (input.style.getPropertyValue('--fill') !== fill) input.style.setProperty('--fill', fill);
    const crosses = which === 'end' && session.activeStart >= hour;
    const title = `${which === 'start' ? 'Start' : 'End'} hour: ${padHour(hour)}${crosses ? ' (the window crosses midnight)' : ''}`;
    if (input.title !== title) input.title = title;
  }
