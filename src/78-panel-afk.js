  // Optional keep-alive audio for AFK. Chrome exempts tabs that are playing audio
  // from deep freezing; a constant source at an almost inaudible level keeps the
  // page awake without audible tone. It is not a guarantee: the user can mute the
  // tab, the browser can block the AudioContext before the first gesture, or the
  // system can suspend it. That is why the setting is off by default and the
  // status is shown as it is, without promising the freeze disappears.
  let keepAliveCtx = null;
  let keepAliveSource = null;
  let keepAliveGain = null;
  let keepAliveMode = '';
  let keepAliveError = '';
  let keepAliveResumeAt = 0;
  let keepAliveGestureBound = false;
  const KEEPALIVE_SHARED_KEY = 'nta:keepAliveState';
  // The heartbeat is written every 15 s; hidden, Chrome can slow it down to ~1 min.
  // Two minutes of margin prevents the garage from showing "blocked" with the audio
  // even running during a long race.
  const KEEPALIVE_SHARED_TTL = 120000;
  // A heartbeat stamped by a clock that was ahead can sit in the future for
  // hours, and `now - at` is negative, so it never expires. A minute covers
  // ordinary skew; anything beyond is damage, not another live window.
  const KEEPALIVE_FUTURE_SLACK = 60000;
  let keepAliveReportAt = 0;
  let keepAliveHeartbeat = 0;

  // The audio lives in the window that received the gesture (the iframe or the garage).
  // This heartbeat shares only the state so that TUNE and the garage don't say
  // "blocked" when another window already has the context in `running`.
  // Milliseconds since the shared heartbeat, or null when it is unreadable,
  // too old or stamped further in the future than clock skew can explain.
  function sharedKeepAliveAge(shared, now = Date.now()) {
    const at = Number(shared && shared.at);
    if (!Number.isFinite(at)) return null;
    const age = now - at;
    if (age < -KEEPALIVE_FUTURE_SLACK || age > KEEPALIVE_SHARED_TTL) return null;
    return Math.max(0, age);
  }

  function keepAliveShared(now = Date.now()) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEEPALIVE_SHARED_KEY) || 'null');
      if (!saved || sharedKeepAliveAge(saved, now) === null) return null;
      return {
        owner: String(saved.owner || ''),
        state: String(saved.state || ''),
        at: Number(saved.at),
      };
    } catch {
      return null;
    }
  }

  function reportKeepAlive(state) {
    const now = Date.now();
    let shared = null;
    try {
      const raw = JSON.parse(localStorage.getItem(KEEPALIVE_SHARED_KEY) || 'null');
      if (raw && sharedKeepAliveAge(raw, now) !== null) shared = raw;
    } catch { /* private mode */ }
    try {
      if (state === 'none') {
        if (!shared || shared.owner === INSTANCE_ID || now - Number(shared.at) > KEEPALIVE_SHARED_TTL) {
          localStorage.removeItem(KEEPALIVE_SHARED_KEY);
        }
        return;
      }
      if (state !== 'running' && shared && shared.state === 'running' && shared.owner !== INSTANCE_ID) {
        // Another window already keeps the tab awake: the notice is not degraded.
        return;
      }
      if (now - keepAliveReportAt < 5000 && shared && shared.owner === INSTANCE_ID && shared.state === state) return;
      keepAliveReportAt = now;
      localStorage.setItem(KEEPALIVE_SHARED_KEY, JSON.stringify({
        owner: INSTANCE_ID,
        state,
        at: now,
      }));
    } catch { /* private mode */ }
  }

  function startKeepAliveHeartbeat() {
    if (keepAliveHeartbeat) return;
    keepAliveHeartbeat = setInterval(() => {
      if (keepAliveCtx && keepAliveCtx.state === 'running') reportKeepAlive('running');
    }, 15000);
  }

  function stopKeepAliveHeartbeat() {
    if (!keepAliveHeartbeat) return;
    clearInterval(keepAliveHeartbeat);
    keepAliveHeartbeat = 0;
  }

  function keepAliveSupported() {
    return typeof window.AudioContext === 'function'
      || typeof window.webkitAudioContext === 'function';
  }

  function keepAliveInfo() {
    const enabled = CONFIG.queue.keepAlive === true;
    if (!enabled) {
      return {
        enabled: false,
        label: 'off',
        title: 'AFK keep-alive: off. Optional silent audio that can keep a hidden AFK tab awake. AFK farming arms it in the same click; it can still be turned off in TUNE.',
      };
    }
    if (!backgroundFarm()) {
      return {
        enabled: true,
        label: 'waiting',
        title: 'AFK keep-alive: waiting. On, but AFK farming is off. Turn AFK farming on and the silent keep-alive starts with it.',
      };
    }
    if (!keepAliveSupported()) {
      return {
        enabled: true,
        label: 'n/a',
        title: 'AFK keep-alive: n/a. This browser has no AudioContext, so the silent keep-alive cannot run.',
      };
    }
    const shared = keepAliveShared();
    const sharedAge = shared ? sharedKeepAliveAge(shared) : null;
    const sharedSeen = sharedAge === null ? '' : ` Last seen ${clockSpan(sharedAge)} ago.`;
    if (!keepAliveCtx) {
      if (shared && shared.state === 'running') {
        return {
          enabled: true,
          label: 'on',
          title: 'AFK keep-alive: on in another window. That AudioContext keeps the tab active; this window has no local context.' + sharedSeen,
        };
      }
      return {
        enabled: true,
        label: 'ready',
        title: 'AFK keep-alive: ready. Click anywhere once to unlock audio. It only runs while AFK farming is on and is near-silent.',
      };
    }
    const state = keepAliveCtx.state;
    if (state === 'running') {
      return {
        enabled: true,
        label: 'on',
        title: 'AFK keep-alive: on. Near-silent audio is playing so Chrome treats this tab as active. Muting the tab or the system can still let it freeze.',
      };
    }
    if ((state === 'suspended' || state === 'interrupted')
      && shared && shared.state === 'running' && shared.owner !== INSTANCE_ID) {
      return {
        enabled: true,
        label: 'on',
        title: 'AFK keep-alive: on in another window. That AudioContext keeps the tab active; this window is suspended but does not need its own context.' + sharedSeen,
      };
    }
    if (state === 'suspended' || state === 'interrupted') {
      return {
        enabled: true,
        label: 'blocked',
        title: `AFK keep-alive: blocked. Audio is ${state}; click anywhere in the page once to unlock it. The keep-alive cannot promise to prevent a freeze until it reads “on”.`,
      };
    }
    return {
      enabled: true,
      label: 'off',
      title: `AFK keep-alive: off. AudioContext is ${state || 'closed'}; it will be recreated on the next click if AFK farming is on.`,
    };
  }

  function keepAliveDebug() {
    return {
      enabled: CONFIG.queue.keepAlive === true,
      afk: backgroundFarm(),
      supported: keepAliveSupported(),
      state: keepAliveCtx ? keepAliveCtx.state : 'none',
      running: Boolean(keepAliveCtx && keepAliveCtx.state === 'running'),
      mode: keepAliveMode,
      gain: keepAliveGain ? keepAliveGain.gain.value : null,
      error: keepAliveError,
      shared: keepAliveShared(),
      heartbeat: keepAliveHeartbeat !== 0,
      label: keepAliveInfo().label,
    };
  }

  // Short summary for TUNE: it does not promise that a hidden tab is safe when
  // keep-alive is off, blocked or waiting for a gesture. Freezes are counted from
  // the Page Lifecycle event and saved in this browser.
  function afkHealthInfo() {
    const keep = keepAliveInfo();
    const freeze = refreshAfkFreezeStats();
    const count = Math.max(0, Number(freeze.count) || 0);
    const last = freeze.lastAt
      ? ` Last freeze ${clockSpan(Math.max(0, Date.now() - freeze.lastAt))} ago`
        + (freeze.lastDurationMs ? ` (${Math.max(1, Math.round(freeze.lastDurationMs / 1000))}s paused).` : '.')
      : ' No freeze events recorded.';

    if (!backgroundFarm()) {
      return {
        text: 'off · visible-only',
        state: 'off',
        title: `AFK farming is off: races wait for a visible tab.${last}`,
      };
    }

    const hidden = pageHidden();
    if (!hidden) {
      return {
        text: `visible · keep-alive ${keep.label}${count ? ` · freeze ${count}` : ''}`,
        state: keep.label === 'on' ? 'on' : 'ready',
        title: `AFK is on, but this tab is visible. Hiding it starts the AFK cycle. Keep-alive: ${keep.label}.${last}`,
      };
    }

    const safe = keep.label === 'on';
    return {
      text: `hidden · keep-alive ${keep.label} · freeze ${count}`,
      state: safe ? 'on' : (keep.label === 'ready' ? 'ready' : 'blocked'),
      title: `${safe
        ? 'Hidden AFK with the keep-alive running; Chrome is less likely to freeze this tab.'
        : 'Hidden AFK without a running keep-alive; the tab can still be frozen and the race lost.'}
        Freeze events seen: ${count}.${last}`,
    };
  }

  // System notices: optional and with explicit permission. They are deduplicated
  // by tag because the iframe and the garage can both see the same DQ; without
  // this, two notifications would fire for one event.
  function notificationSupported() {
    return typeof window.Notification === 'function';
  }

  function notificationInfo() {
    if (!notificationSupported()) {
      return { label: 'n/a', title: 'Desktop alerts: this browser does not expose the Notification API.' };
    }
    const permission = Notification.permission;
    if (permission === 'denied') {
      return { label: 'blocked', title: 'Desktop alerts: blocked. Allow notifications for nitrotype.com in the browser site settings, then try again.' };
    }
    if (!CONFIG.notifications.enabled) {
      return { label: 'off', title: 'Desktop alerts: off. They are sent for DQ, site blocks, the AFK safety guard, limit stops, daily challenge completions, CAPTCHAs, sign-in prompts and a stalled queue.' };
    }
    if (permission !== 'granted') {
      return { label: 'ready', title: 'Desktop alerts: click the switch to ask the browser for permission.' };
    }
    return { label: 'on', title: 'Desktop alerts: on. They are sent for disqualifications, site blocks, the AFK safety guard, limit stops, daily challenge completions, CAPTCHAs, sign-in prompts and a stalled queue.' };
  }

  function notifyUser(title, body, tag = 'event') {
    if (!CONFIG.notifications.enabled || !notificationSupported() || Notification.permission !== 'granted') return false;
    const key = `nta:notify:${String(tag || 'event').slice(0, 40)}`;
    try {
      const last = Number(localStorage.getItem(key)) || 0;
      if (Date.now() - last < 20000) return false;
      localStorage.setItem(key, String(Date.now()));
    } catch { /* private mode: still reported */ }
    try {
      const notice = new Notification(String(title || 'Nitro Wraith'), {
        body: String(body || '').slice(0, 220),
        tag: String(tag || 'event'),
      });
      notice.onclick = () => {
        try { window.focus(); } catch { /* unfocused window */ }
        try { notice.close(); } catch { /* already closed */ }
      };
      noteFlight('notify', `${tag}: ${title}`);
      return true;
    } catch {
      return false;
    }
  }

  function setNotifications(on) {
    const next = on === true;
    const previous = CONFIG.notifications.enabled === true;
    const apply = () => {
      if (!applyPersistedToggle('Desktop alerts', previous, next,
        (value) => { CONFIG.notifications.enabled = value; },
        () => savePrefFlag('notifications', next), paintConfig)) return false;
      paintConfig();
      log(next
        ? 'Desktop alerts: on. Permission granted; DQ, site blocks, the AFK guard, limit stops, CAPTCHAs and sign-in prompts will notify.'
        : 'Desktop alerts: off.');
      noteFlight('settings', `notifications ${next ? 'on' : 'off'}`);
      return true;
    };

    if (!next) {
      if (previous === next) return false;
      return apply();
    }
    if (!notificationSupported()) {
      log('Desktop alerts: this browser does not expose the Notification API.');
      return false;
    }
    if (Notification.permission === 'denied') {
      log('Desktop alerts: permission is blocked in the browser; allow notifications for this site first.');
      paintConfig();
      return false;
    }
    if (Notification.permission === 'granted') {
      return apply();
    }

    // The click of the switch is the gesture that the browser requires to request
    // permission. If rejected, the switch remains off.
    try {
      Notification.requestPermission().then((permission) => {
        if (permission === 'granted') apply();
        else {
          log(`Desktop alerts: permission ${permission}; the switch stays off.`);
          paintConfig();
        }
      }).catch(() => paintConfig());
    } catch {
      paintConfig();
    }
    return true;
  }

  // A setup that already ran AFK without audio should not lose hidden races when
  // the interlock ships: on startup the preference is armed and audio is tried.
  // If the browser leaves it suspended, the first click on the page (the gesture
  // it requires) starts it; meanwhile it waits instead of risking the race.
  function armAfkAudioOnGesture() {
    if (!backgroundFarm()) return false;
    if (CONFIG.queue.afkRequireKeepAlive !== true) return false;
    if (CONFIG.queue.keepAlive === true) return false;

    CONFIG.queue.keepAlive = true;
    saveKeepAlivePref(true);
    bindKeepAliveGesture();
    primeKeepAlive();
    syncKeepAlive();
    paintConfig();
    log('AFK interlock needs audio: the keep-alive is armed; the next click in this page starts it.');
    return true;
  }

  function bindKeepAliveGesture() {
    if (keepAliveGestureBound) return;
    keepAliveGestureBound = true;
    const unlock = () => {
      if (CONFIG.queue.keepAlive !== true || !backgroundFarm()) return;
      primeKeepAlive();
      syncKeepAlive();
      // The first gesture can move audio from `ready` to `on`: the AFK summary
      // should reflect that on the same click, not on the next repaint.
      if (typeof paintConfig === 'function') paintConfig();
      requestGaragePaint();
    };
    try {
      addEventListener('pointerdown', unlock, true);
      addEventListener('keydown', unlock, true);
      addEventListener('touchstart', unlock, { capture: true, passive: true });
    } catch { /* browser without events */ }
  }

  function primeKeepAlive() {
    if (!keepAliveSupported()) return false;
    if (keepAliveCtx && keepAliveCtx.state === 'closed') {
      keepAliveCtx = null;
      keepAliveSource = null;
      keepAliveGain = null;
      keepAliveMode = '';
    }
    if (!keepAliveCtx) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const gain = ctx.createGain();
        // The same level used by known silent keep-alives: a DC
        // constant at 0.001 produces no audible tone, but the browser sees
        // audio activity.
        gain.gain.value = 0.001;
        let source;
        if (typeof ctx.createConstantSource === 'function') {
          source = ctx.createConstantSource();
          keepAliveMode = 'constant';
        } else {
          source = ctx.createOscillator();
          source.frequency.value = 20;
          keepAliveMode = 'oscillator';
        }
        source.connect(gain);
        gain.connect(ctx.destination);
        source.start();
        keepAliveCtx = ctx;
        keepAliveSource = source;
        keepAliveGain = gain;
        keepAliveError = '';
        reportKeepAlive(ctx.state);
        ctx.onstatechange = () => {
          if (!CONFIG.queue.keepAlive) return;
          reportKeepAlive(ctx.state);
          if (ctx.state === 'suspended') keepAliveResumeAt = 0;
          if (typeof paintConfig === 'function') paintConfig();
          if (panel.refs && typeof updatePanel === 'function') updatePanel();
        };
      } catch (error) {
        keepAliveError = error && error.message ? error.message : 'AudioContext failed';
        keepAliveCtx = null;
        keepAliveSource = null;
        keepAliveGain = null;
        keepAliveMode = '';
        return false;
      }
    }

    bindKeepAliveGesture();
    startKeepAliveHeartbeat();
    if (keepAliveCtx.state === 'suspended' || keepAliveCtx.state === 'interrupted') {
      const now = Date.now();
      if (now - keepAliveResumeAt > 5000) {
        keepAliveResumeAt = now;
        try {
          const resumed = keepAliveCtx.resume();
          if (resumed && typeof resumed.then === 'function') {
            resumed.then(() => {
              reportKeepAlive('running');
              if (typeof paintConfig === 'function') paintConfig();
            }).catch(() => { /* the next gesture retries it */ });
          }
        } catch { /* no valid gesture */ }
      }
    }
    if (keepAliveCtx.state === 'running') reportKeepAlive('running');
    return keepAliveCtx.state === 'running';
  }

  function stopKeepAlive() {
    if (keepAliveSource) {
      try { keepAliveSource.stop(); } catch { /* already stopped */ }
    }
    if (keepAliveCtx) {
      keepAliveCtx.onstatechange = null;
      try {
        const closed = keepAliveCtx.close();
        if (closed && typeof closed.catch === 'function') closed.catch(() => {});
      } catch { /* already closed */ }
    }
    keepAliveCtx = null;
    keepAliveSource = null;
    keepAliveGain = null;
    keepAliveMode = '';
    keepAliveResumeAt = 0;
    stopKeepAliveHeartbeat();
    reportKeepAlive('none');
  }

  function syncKeepAlive() {
    if (CONFIG.queue.keepAlive !== true || !backgroundFarm()) {
      if (keepAliveCtx) stopKeepAlive();
      return false;
    }
    // An AudioContext is not created from a heartbeat: without a gesture it would
    // be suspended and fill the console with warnings. The first click creates it
    // and unlocks it.
    bindKeepAliveGesture();
    if (!keepAliveCtx) return false;
    return primeKeepAlive();
  }

  function setKeepAlive(on, options = {}) {
    const next = on === true;
    if (CONFIG.queue.keepAlive === next) return false;

    if (!applyPersistedToggle('AFK keep-alive', CONFIG.queue.keepAlive, next,
      (value) => { CONFIG.queue.keepAlive = value; },
      options.persist === false ? null : () => saveKeepAlivePref(next), paintConfig)) return false;
    if (next) {
      // The switch click is the gesture Chrome requires for audio. Without AFK it is
      // not created: the option is saved and waits for AFK to be turned on.
      if (backgroundFarm()) primeKeepAlive();
      syncKeepAlive();
    } else {
      stopKeepAlive();
    }
    paintConfig();
    log(next
      ? 'AFK keep-alive: on. Near-silent audio can keep a hidden tab awake; browsers may still block or ignore it.'
      : 'AFK keep-alive: off.');
    return true;
  }

  // AFK farming is the only switch that can cause a DQ without the loop having
  // a bug: a hidden tab can freeze and then no keys are possible. That is why it
  // is off by default and the warning is explicit.
  function setBackgroundFarm(on, options = {}) {
    const next = on === true;
    if (CONFIG.queue.backgroundFarm === next) return false;

    if (!applyPersistedToggle('AFK farming', CONFIG.queue.backgroundFarm, next,
      (value) => { CONFIG.queue.backgroundFarm = value; },
      options.persist === false ? null : () => saveBackgroundFarmPref(next), paintConfig)) return false;
    // A single switch: AFK without audio is the easiest way to lose a race to a
    // freeze. The AFK click on this panel is the gesture the browser requires for
    // AudioContext, so it turns on keep-alive and the interlock in the same gesture.
    // A remote app (persist:false, another tab) does not touch foreign settings or
    // create audio without a gesture: it only synchronizes.
    if (next && options.persist !== false) {
      if (CONFIG.queue.keepAlive !== true) setKeepAlive(true);
      if (CONFIG.queue.afkRequireKeepAlive !== true) setAfkRequireKeepAlive(true);
    }
    syncKeepAlive();
    paintConfig();
    log(next
      ? 'AFK farming: on, with the keep-alive and the interlock in the same click.'
      : 'AFK farming: off. New races only start while this tab is visible.');
    return true;
  }

  function setAfkRequireKeepAlive(on, options = {}) {
    const next = on === true;
    if (CONFIG.queue.afkRequireKeepAlive === next) return false;

    if (!applyPersistedToggle('AFK interlock', CONFIG.queue.afkRequireKeepAlive, next,
      (value) => { CONFIG.queue.afkRequireKeepAlive = value; },
      options.persist === false ? null : () => savePrefFlag('afkRequireKeepAlive', next), paintConfig)) return false;
    paintConfig();
    log(next
      ? 'AFK interlock: hidden races now require a confirmed running keep-alive.'
      : 'AFK interlock: off. Hidden races can start even when the keep-alive is not running.');
    noteFlight('settings', `AFK interlock ${next ? 'on' : 'off'}`);
    return true;
  }

  function setAfkFreezeGuard(on, options = {}) {
    const next = on !== false;
    if (CONFIG.queue.afkFreezeGuard === next) return false;

    if (!applyPersistedToggle('AFK safety guard', CONFIG.queue.afkFreezeGuard, next,
      (value) => { CONFIG.queue.afkFreezeGuard = value; },
      options.persist === false ? null : () => savePrefFlag('afkFreezeGuard', next), paintConfig)) return false;
    paintConfig();
    log(next
      ? 'AFK safety guard: on. A DQ within 15 min of a freeze turns AFK farming off.'
      : 'AFK safety guard: off.');
    noteFlight('settings', `AFK freeze guard ${next ? 'on' : 'off'}`);
    return true;
  }
