  function applyCollapsed(collapsed, options = {}) {
    if (!panel.root) return;

    panel.root.dataset.collapsed = collapsed ? 'true' : 'false';
    panel.refs.collapse.textContent = collapsed ? '+' : '−';
    setTitle(panel.refs.collapse, collapsed ? 'Expand' : 'Minimize');
    panel.refs.collapse.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    panel.refs.collapse.setAttribute('aria-label', collapsed ? 'Expand panel' : 'Collapse panel');
    // The race number must stay readable in the folded header. The paint sets it
    // at 4 Hz, but a panel created already folded could keep the HTML `hidden`
    // attribute until the first paint; clear it here as well.
    if (panel.refs.headRaces) {
      panel.refs.headRaces.hidden = false;
      panel.refs.headRaces.style.display = '';
    }
    if (options.persist !== false) disk.set(KEYS.panelCollapsed, collapsed ? '1' : '0');
  }

  // Simple shows the Live view with the essentials (on/off, target, today's
  // races and status); Advanced opens the rail with every tab and card. The
  // choice is saved so a reload keeps it.
  function applyUiMode(mode, options = {}) {
    if (!panel.root) return;
    const next = mode === 'advanced' ? 'advanced' : 'simple';
    panel.root.dataset.ui = next;
    if (panel.refs.uiMode) {
      panel.refs.uiMode.textContent = next;
      panel.refs.uiMode.setAttribute('aria-pressed', next === 'advanced' ? 'true' : 'false');
      setTitle(panel.refs.uiMode, next === 'advanced'
        ? 'Advanced: every tab, card and control. Click for Simple.'
        : "Simple: on/off, target, today's races and status. Click for Advanced.");
      panel.refs.uiMode.setAttribute('aria-label', next === 'advanced'
        ? 'Switch to Simple mode'
        : 'Switch to Advanced mode');
    }
    if (next === 'simple' && panel.root.dataset.tab !== 'stats') showTab('stats');
    if (options.persist !== false) disk.set(KEYS.uiMode, next);
  }

  function cycleUiMode() {
    const next = panel.root && panel.root.dataset.ui === 'advanced' ? 'simple' : 'advanced';
    applyUiMode(next);
    if (panel.root) {
      panel.root.classList.remove('ui-swap');
      void panel.root.offsetWidth;
      panel.root.classList.add('ui-swap');
      setTimeout(() => { if (panel.root) panel.root.classList.remove('ui-swap'); }, 220);
    }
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
        wpm: Number(session.lastHudWpm) > 0 ? Math.round(Number(session.lastHudWpm)) : null,
        acc: Number(session.lastHudAccuracy) > 0 ? Math.round(Number(session.lastHudAccuracy)) : null,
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

