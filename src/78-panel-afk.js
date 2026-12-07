  // Audio keep-alive opcional para AFK. Chrome exime del congelado profundo a
  // las pestanas que estan reproduciendo audio; una fuente constante a un
  // nivel casi inaudible mantiene la pagina despierta sin tono audible. No es
  // una garantia: el usuario puede silenciar la pestana, el navegador puede
  // bloquear el AudioContext antes del primer gesto o el sistema puede
  // suspenderlo. Por eso el ajuste viene apagado y el estado se muestra tal
  // cual, sin prometer que el freeze desaparece.
  let keepAliveCtx = null;
  let keepAliveSource = null;
  let keepAliveGain = null;
  let keepAliveMode = '';
  let keepAliveError = '';
  let keepAliveResumeAt = 0;
  let keepAliveGestureBound = false;
  const KEEPALIVE_SHARED_KEY = 'nta:keepAliveState';
  // El latido se escribe cada 15 s; oculto, Chrome puede frenarlo a ~1 min.
  // Dos minutos de margen evitan que el garaje muestre «blocked» con el audio
  // aun corriendo durante una carrera larga.
  const KEEPALIVE_SHARED_TTL = 120000;
  let keepAliveReportAt = 0;
  let keepAliveHeartbeat = 0;

  // El audio vive en la ventana que recibio el gesto (el iframe o el garaje).
  // Este latido comparte solo el estado para que TUNE y el garaje no digan
  // «blocked» cuando otra ventana ya tiene el contexto en `running`.
  function keepAliveShared() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEEPALIVE_SHARED_KEY) || 'null');
      if (!saved || !Number.isFinite(Number(saved.at))) return null;
      if (Date.now() - Number(saved.at) > KEEPALIVE_SHARED_TTL) return null;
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
    let shared = null;
    try {
      const raw = JSON.parse(localStorage.getItem(KEEPALIVE_SHARED_KEY) || 'null');
      if (raw && Date.now() - Number(raw.at) < KEEPALIVE_SHARED_TTL) shared = raw;
    } catch { /* modo privado */ }
    const now = Date.now();
    try {
      if (state === 'none') {
        if (!shared || shared.owner === INSTANCE_ID || now - Number(shared.at) > KEEPALIVE_SHARED_TTL) {
          localStorage.removeItem(KEEPALIVE_SHARED_KEY);
        }
        return;
      }
      if (state !== 'running' && shared && shared.state === 'running' && shared.owner !== INSTANCE_ID) {
        // Otra ventana ya mantiene la pestana despierta: no se degrada el aviso.
        return;
      }
      if (now - keepAliveReportAt < 5000 && shared && shared.owner === INSTANCE_ID && shared.state === state) return;
      keepAliveReportAt = now;
      localStorage.setItem(KEEPALIVE_SHARED_KEY, JSON.stringify({
        owner: INSTANCE_ID,
        state,
        at: now,
      }));
    } catch { /* modo privado */ }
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
    if (!keepAliveCtx) {
      if (shared && shared.state === 'running') {
        return {
          enabled: true,
          label: 'on',
          title: 'AFK keep-alive: on in another window. That AudioContext keeps the tab active; this window has no local context.',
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
        title: 'AFK keep-alive: on in another window. That AudioContext keeps the tab active; this window is suspended but does not need its own context.',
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

  // Resumen corto para TUNE: no promete que una pestana oculta este a salvo si
  // el keep-alive esta apagado, bloqueado o pendiente de gesto. Los freezes se
  // cuentan con el evento Page Lifecycle y se guardan en este navegador.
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

  // Avisos del sistema: opcionales y con permiso explicito. Se deduplican por
  // etiqueta porque la misma DQ puede verla el iframe y el garaje; sin esto
  // sonarian dos notificaciones por un solo evento.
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
      return { label: 'off', title: 'Desktop alerts: off. Only DQ, site blocks and the AFK safety guard use them.' };
    }
    if (permission !== 'granted') {
      return { label: 'ready', title: 'Desktop alerts: click the switch to ask the browser for permission.' };
    }
    return { label: 'on', title: 'Desktop alerts: on. They are sent for disqualifications, site blocks and the AFK safety guard.' };
  }

  function notifyUser(title, body, tag = 'event') {
    if (!CONFIG.notifications.enabled || !notificationSupported() || Notification.permission !== 'granted') return false;
    const key = `nta:notify:${String(tag || 'event').slice(0, 40)}`;
    try {
      const last = Number(localStorage.getItem(key)) || 0;
      if (Date.now() - last < 20000) return false;
      localStorage.setItem(key, String(Date.now()));
    } catch { /* modo privado: se avisa igual */ }
    try {
      const notice = new Notification(String(title || 'Nitro Wraith'), {
        body: String(body || '').slice(0, 220),
        tag: String(tag || 'event'),
      });
      notice.onclick = () => {
        try { window.focus(); } catch { /* ventana sin foco */ }
        try { notice.close(); } catch { /* ya cerrada */ }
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
        ? 'Desktop alerts: on. Permission granted; DQ, site blocks and the AFK guard will notify.'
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

    // El clic del interruptor es el gesto que exige el navegador para pedir
    // permiso. Si se rechaza, el interruptor se queda apagado.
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

  // Una instalacion que ya hacia AFK sin audio no debe quedarse sin carreras
  // ocultas al estrenar el interlock: al arrancar se arma la preferencia y se
  // intenta el audio. Si el navegador lo deja suspendido, el primer clic en la
  // pagina (el gesto que exige) lo arranca; mientras tanto se espera en vez de
  // arriesgar la carrera.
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
      // El primer gesto puede pasar el audio de `ready` a `on`: el resumen AFK
      // debe reflejarlo en el mismo clic, no en el siguiente repintado.
      if (typeof paintConfig === 'function') paintConfig();
      requestGaragePaint();
    };
    try {
      addEventListener('pointerdown', unlock, true);
      addEventListener('keydown', unlock, true);
      addEventListener('touchstart', unlock, { capture: true, passive: true });
    } catch { /* navegador sin eventos */ }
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
        // El mismo nivel que usan los keep-alive silenciosos conocidos: un DC
        // constante a 0.001 no produce tono audible, pero el navegador ve
        // actividad de audio.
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
            }).catch(() => { /* el proximo gesto lo reintenta */ });
          }
        } catch { /* sin gesto valido */ }
      }
    }
    if (keepAliveCtx.state === 'running') reportKeepAlive('running');
    return keepAliveCtx.state === 'running';
  }

  function stopKeepAlive() {
    if (keepAliveSource) {
      try { keepAliveSource.stop(); } catch { /* ya parado */ }
    }
    if (keepAliveCtx) {
      keepAliveCtx.onstatechange = null;
      try {
        const closed = keepAliveCtx.close();
        if (closed && typeof closed.catch === 'function') closed.catch(() => {});
      } catch { /* ya cerrado */ }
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
    // No se crea un AudioContext desde un latido: sin gesto quedaria suspendido
    // y llenaria la consola de avisos. El primer clic lo crea y lo desbloquea.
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
      // El click del interruptor es el gesto que Chrome exige para el audio.
      // Sin AFK no se crea: la opcion queda guardada y espera a que AFK se
      // encienda.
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

  // AFK farming es el unico interruptor que puede provocar un DQ sin que el
  // bucle tenga un fallo: una pestana oculta puede congelarse y entonces no hay
  // teclas posibles. Por eso viene apagado y el aviso es explicito.
  function setBackgroundFarm(on, options = {}) {
    const next = on === true;
    if (CONFIG.queue.backgroundFarm === next) return false;

    if (!applyPersistedToggle('AFK farming', CONFIG.queue.backgroundFarm, next,
      (value) => { CONFIG.queue.backgroundFarm = value; },
      options.persist === false ? null : () => saveBackgroundFarmPref(next), paintConfig)) return false;
    // Un solo interruptor: AFK sin audio es la forma mas facil de perder una
    // carrera por un freeze. El clic de AFK en este panel es el gesto que el
    // navegador exige para el AudioContext, asi que enciende el keep-alive y el
    // interlock en el mismo gesto. Una aplicacion remota (persist:false, otra
    // pestana) no toca ajustes ajenos ni crea audio sin gesto: solo sincroniza.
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
