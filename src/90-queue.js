
  /* ==========================================================================
   * 14. QUEUE AND RECOVERY (TOP WINDOW ONLY)
   * ========================================================================== */
  // Before this was the "Auto Redirect" userscript. Now it is the top half of the
  // same file and its only job is to keep the bot from hanging: enter
  // from the garage, resolve the "you are already in a race" modal, go back to
  // /race if the CAPTCHA asks, and leave a stuck page.
  //
  // What it does NOT do: open races with the typer off (those would be races at
  // 0 WPM in the history) or touch "Race Again" while the typer is alive,
  // because the iframe rules there with its clock and its breaks.
  function runQueue() {
    if (!CONFIG.queue.enabled) return;

    const PREFIX = 'ntQueue:';
    const CONTINUE = new Set(['continue', 'race again', 'play again']);
    const queueLog = (...args) =>
      console.log('%c[NTAuto · queue]', 'color:#4ea1ff;font-weight:bold', ...args);

    // Reason for the last decision that moved the page or turned the queue off. The
    // console is no use here: by the time the panel paints, the document has already
    // changed and the log went with the previous one. It lives in sessionStorage, so
    // it survives navigation inside the tab and does not mix with other tabs.
    const WHY = 'why';

    const store = {
      get(key, fallback) {
        try {
          const raw = sessionStorage.getItem(PREFIX + key);
          return raw === null ? fallback : JSON.parse(raw);
        } catch {
          return fallback;
        }
      },
      set(key, value) {
        try { sessionStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* blocked */ }
      },
      remove(key) {
        try { sessionStorage.removeItem(PREFIX + key); } catch { /* blocked */ }
      },
    };

    // Like queueLog, but it also leaves the reason where the panel can read it.
    // read after navigating.
    function queueWhy(text) {
      queueLog(text);
      try { store.set(WHY, { text: String(text), at: Date.now() }); } catch { /* blocked */ }
    }

    // Last real FAILURE: what broke, with what detail and at what time. It is not
    // the same as `why` (the last decision, which is almost always routine: "to the
    // box", "to the race"). It is written only when something goes wrong, and it lives
    // in localStorage because the most useful failure is exactly the one that causes
    // a reload or re-login: in sessionStorage it would be lost with the tab.
    const LAST_FAIL = 'ntQueue:lastFail';
    const LAST_FAIL_TTL_MS = 12 * 3600000;

    function noteFailure(kind, detail) {
      try {
        localStorage.setItem(LAST_FAIL, JSON.stringify({
          kind: String(kind || 'unknown'),
          detail: String(detail || '').slice(0, 140),
          at: Date.now(),
        }));
      } catch { /* storage blocked: the report loses only this row */ }
    }

    function lastFailure() {
      try {
        const raw = localStorage.getItem(LAST_FAIL);
        const saved = raw ? JSON.parse(raw) : null;
        if (!saved || !saved.kind || !Number.isFinite(Number(saved.at))) return null;
        const at = Number(saved.at);
        // A failure from two days ago explains nothing about what is happening now.
        if (Date.now() - at > LAST_FAIL_TTL_MS) return null;
        return { kind: String(saved.kind), detail: String(saved.detail || ''), at };
      } catch {
        return null;
      }
    }

    let redirecting = false;
    // State of the DQ modal close. There is no permanent latch: the game
    // repaints the modal by itself, so a click that does not land must be able to
    // retry instead of leaving the page stuck forever.
    let dqPressAt = 0;          // last close attempt time
    let dqPressTries = 0;       // consecutive attempts with the modal on screen
    let dqPressTimer = null;    // scheduled close (the button is looked up on press)
    let dqBlockReloaded = false; // one check per page load, whatever happens
    const DQ_RETRY_MS = 3500;   // wait between attempts while the modal remains
    let standbyNoted = false;   // the duplicate-copy notice is printed once
    let tabStandbyNoted = false; // another tab has the lease (noticed once)
    let queueId = null;         // this queue copy in the window registry
    let queueSince = 0;         // when it registered (election tie-break)
    let queuePrimary = true;    // false = another queue copy owns this window
    let queueRoleNoted = false;
    let captchaHandled = false;
    let captchaScanAt = 0;
    let idleTimer = null;
    let continueTimer = null;
    let raceNowTimer = null;
    let raceNowAt = 0;          // when "Race Now" should be pressed (0 = nothing scheduled)
    let raceNowDelay = 0;       // randomized delay for the countdown bar
    let raceNowHoldUntil = 0;   // cancelled by hand: do not reschedule until this time passes
    let bounceNoted = false;    // "Race Now" without a race: notice given once
    let accountWaitNoted = false; // waiting for the account read: notice given once
    let activeClosedNoted = false; // hours window closed: notice given once
    let assetWarned = false;    // game files that do not load: notice given once
    let loginHumanAt = 0;       // last real click/key on /login (0 = bot screen)
    let loggedOutNoted = false;
    let loginReasonNoted = null;
    let reloginTimer = null;
    let reloginGaveUp = false;
    let reloginManualNoted = false; // last manual login: no SSO pressed by itself
    let loginSeenAt = 0;            // first time this load saw /login
    let loginReloadTimer = null;    // scheduled reload for a stuck login
    let loginReloadAt = 0;          // when the scheduled reload fires
    let loginReloadGaveUp = false;  // reload budget spent
    let loginRetryTimer = null;     // unattended login retry
    let loginRetryAt = 0;           // when that retry fires
    let loginRecoveryCleared = false; // good session: budget already settled
    let loginTimeoutHash = '';      // hash #timeout-... already removed this load
    let loginRefreshBadge = null;   // small notice while the login reloads
    let loginRefreshTick = null;    // countdown clock for the notice
    let loginCancelledNotice = null; // brief confirmation after Cancel
    let loginCancelledTimer = null;  // removes that confirmation
    let loginManualHold = false;    // human cancelled the refresh this load
    let lastUrl = location.href;
    let armedCache = null;      // last value passed to setArmed (avoid writing every tick)
    const lastPress = Object.create(null);

    // What was just pressed on /login: a one-click SSO or the form. It is
    // saved with its time so the same path can be repeated if the session drops by itself.
    // Pressing the logo, any link or a "Sign up" button does not count.
    const LOGIN_PROVIDERS = ['google', 'classlink', 'clever'];

    function loginMethodFromNode(node) {
      if (!node || typeof node.closest !== 'function') return null;
      const target = node.closest('button, a, input');
      if (!target) return null;

      if (target.tagName === 'INPUT') {
        const label = normalize(target.value || target.getAttribute('aria-label') || '');
        if (/sign ?up|register|create an account/.test(label)) return null;

        const classes = String(target.className || '').toLowerCase();
        for (const method of LOGIN_PROVIDERS) {
          if (classes.includes(`btn--${method}`)) return method;
        }
        for (const method of LOGIN_PROVIDERS) {
          if (label.includes(method) && /log ?in|sign ?in|continue with/.test(label)) return method;
        }

        const type = String(target.type || '').toLowerCase();
        if (type === 'submit' && target.form && target.form.querySelector('input[type="password"]')) return 'manual';
        return null;
      }

      const text = normalize(target.textContent || '');
      if (/sign ?up|register|create an account/.test(text)) return null;

      const classes = String(target.className || '').toLowerCase();
      for (const method of LOGIN_PROVIDERS) {
        if (classes.includes(`btn--${method}`)) return method;
      }
      for (const method of LOGIN_PROVIDERS) {
        if (text.includes(method) && /log ?in|sign ?in/.test(text)) return method;
      }

      // The username/password form button: only that form.
      const type = String(target.type || '').toLowerCase();
      if (type === 'submit' && target.form && target.form.querySelector('input[type="password"]')) return 'manual';
      return null;
    }

    function rememberLoginMethod(method) {
      const saved = savedLogin();
      // localStorage, not sessionStorage: the memory has to survive closing
      // the tab for the next racing day.
      disk.set(LOGIN_MEMORY_KEY, JSON.stringify({ method, at: Date.now() }));
      if (saved && saved.method === method) return;
      queueLog(method === 'manual'
        ? 'Login: remembered username and password; the bot will not press an SSO by itself next time.'
        : `Login: remembered ${SSO_LABEL[method]}; that is the provider the bot will press next time.`);
    }

    // A real click or key (isTrusted) on /login: the screen belongs to the
    // human and the bot presses nothing there. The bot synthetic click does not count.
    const noteHumanLogin = (event) => {
      if (!event.isTrusted) return;
      if (!location.pathname.startsWith('/login')) return;
      // The notice buttons are part of the bot: they do not count as a human
      // touch that removes the notice before its click gets to run.
      if (event.target instanceof Element && event.target.closest('[data-nta-login-refresh]')) return;
      loginHumanAt = Date.now();
      // If the human takes the screen, the reload notice no longer applies: the
      // timer will see the touch and will not reload on top of it.
      hideLoginRefreshBadge();

      let method = loginMethodFromNode(event.target);
      // Submitting the form with Enter is not a click on the button: the
      // key on a password field.
      if (!method && event.type === 'keydown' && event.key === 'Enter') {
        const field = event.target instanceof Element ? event.target.closest('input') : null;
        if (field && field.form && field.form.querySelector('input[type="password"]')) method = 'manual';
      }
      if (method) rememberLoginMethod(method);
    };
    document.addEventListener('pointerdown', noteHumanLogin, true);
    document.addEventListener('keydown', noteHumanLogin, true);

    // Inert hooks for the bench: read the memory and classify a node without
    // opening a real login screen.
    window.__ntaDebug = window.__ntaDebug || {};
    window.__ntaDebug.loginMethodFor = (node) => loginMethodFromNode(node);
    window.__ntaDebug.autoSsoProvider = () => autoSsoProvider();

    const pageText = () => (document.body ? normalize(document.body.innerText) : '');

    /* ---- contract with the race iframe ---- */


    // The typer break (DQ, guard, human pause) is saved in its counters,
    // but its frame disappears when leaving the race. Without reading that
    // copy, the garage opened another race in the middle of a break and the server
    // disqualified for inactivity: that is how five DQs in a row were reached.
    function savedBreakUntil() {
      try {
        const saved = JSON.parse(localStorage.getItem(KEYS.session) || 'null');
        const until = Number(saved && saved.breakUntil) || 0;
        return until > Date.now() ? until : 0;
      } catch {
        return 0;
      }
    }

    // Two copies of the TYPER in the same tab cannot be seen from here (each frame
    // has its own window and its own instance registry), but their publications
    // can: both overwrite window.top.__ntaFrame and the publisher ALTERNATES from
    // one tick to the next (A, B, A, B...). A reload of the race frame changes the
    // id as well, but it never alternates: the old publisher is gone for good and
    // the new one stays. Only the A-B-A pattern counts, so reloading between races
    // can no longer be mistaken for a second copy (that false alarm used to stop a
    // whole session mid-race and left an inactivity DQ behind).
    let typerId = null;
    let typerSeenAt = 0;
    let typerPrevId = null;
    let typerAlts = 0;

    function noteTyperPublisher(state) {
      const now = Date.now();
      if (!state || !state.instance) return false;

      const fresh = now - typerSeenAt < 2500;

      if (fresh && state.instance !== typerId) {
        // Taking turns with the publisher seen two publications ago.
        typerAlts = state.instance === typerPrevId ? typerAlts + 1 : 1;
        typerPrevId = typerId;
      } else if (!fresh) {
        typerAlts = 0;
        typerPrevId = null;
      }

      typerId = state.instance;
      typerSeenAt = now;

      // The one that just published is the one still typing, and the other is asked
      // for the turn. It is a notice with an expiry -it refreshes while the
      // alternation lasts-, not a stop: the bot is not turned off, it only stops sending
      // duplicate keys. The previous version stopped the whole bot, and that stop
      // left the race in progress without keys (DQ for inactivity) and the bot mute
      // until the page was reloaded.
      if (typerAlts < CONFIG.guard.typerFlips) return false;

      requestStandby(state.instance, 'two typer copies publishing at the same time');
      if (!standbyNoted) {
        standbyNoted = true;
        queueLog('Two copies of the typer are alive in this tab: the one publishing now keeps typing, the other stands by.');
        storeNotice('Two copies of the script detected: one keeps typing, the other waits.');
      }

      return false;
    }

    // Choice of queue copy in this window: two queues pressing at once
    // is the same failure as two typers. The one that is not in charge touches nothing.
    function refreshQueueRole() {
      const { count, primary } = electInstance(
        '__ntaQueueInstances',
        queueId || (queueId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
        queueSince || (queueSince = Date.now()),
        CONFIG.guard.instanceStaleMs,
      );

      if (primary !== queuePrimary) {
        queuePrimary = primary;
        if (!primary) {
          queueLog(`Another copy of the queue is running in this page (${count} alive); this one stays quiet and takes over if it stops.`);
        } else if (queueRoleNoted) {
          queueLog('The other copy is gone; this queue takes over.');
        }
        queueRoleNoted = !primary;
      }

      return primary;
    }

    // While the typer is alive (not stopped), opening and closing races is
    // its business: it is the only one that knows the breaks and the light clock.
    function typerOwnsRaces() {
      const state = typerState();
      return Boolean(state) && !state.stopped;
    }

    // armedAt is a HEARTBEAT, not the length of the run: while the typer lets
    // itself be seen it is renewed, and armedTtlMs still means the same (ten
    // minutes without seeing it = open nothing). It used to be written only when the
    // value CHANGED, and that guard left the queue stuck at 10 min with the typer
    // alive: isArmed() went false, the queue stopped pressing Continue and "Race Now"
    // and claiming the box, and re-arming did nothing because setArmed(true)
    // exited again through the guard. Until the page was reloaded, nothing.
    let lastArmedWrite = 0;

    function setArmed(on) {
      const changed = armedCache !== on;
      armedCache = on;

      if (!on) {
        if (changed) store.set('armedAt', 0);
        return;
      }

      const now = Date.now();
      if (!changed && now - lastArmedWrite < 60000) return;

      lastArmedWrite = now;
      store.set('armedAt', now);
    }

    // Bounces of "Race Now" that return to the garage without a race. They expire by
    // themselves: one from half an hour ago does not describe what is happening now (it may have been the
    // server). The expiry lives here and not inside the "Race Now" scheduler,
    // because the scheduler does not run when the queue is disarmed: it was exactly the
    // door the counter had to clear, so an old bounce left the
    // garage unarmed until MODE was pressed. One reader for both halves.
    function raceNowBounces() {
      const n = Number(store.get('raceNowBounces', 0)) || 0;
      if (n <= 0) return 0;

      const at = Number(store.get('raceNowBounceAt', 0)) || 0;
      if (Date.now() - at > CONFIG.queue.raceNowBounceResetMs) {
        store.remove('raceNowBounces');
        store.remove('raceNowBounceAt');
        return 0;
      }
      return n;
    }

    // Doors that can currently keep the queue quiet, with what remains. It lives
    // here, and not spread across the places that decide, so the panel does not
    // tell a different story from the one that actually stops the bot. All of them
    // expire by themselves: the list is "what is waiting for me", not "what is broken".
    function activeGates() {
      const now = Date.now();
      const gates = [];

      const hours = activeGate(now);
      if (hours) gates.push({ key: 'hours', label: hours.label, left: hours.left });

      const stop = stoppedInfo();
      if (stop) {
        const hold = Math.min(Number(stop.holdMs) || 0, 24 * 3600000) || CONFIG.queue.stopHoldMs;
        const left = stop.at + hold - now;
        if (left > 0) gates.push({ key: 'stop', label: stop.reason || 'stopped', left });
      }

      const blockLeft = blockUntil() - now;
      if (blockLeft > 0) gates.push({ key: 'block', label: 'site block', left: blockLeft });

      const retryLeft = loginRetryAt - now;
      if (retryLeft > 0) gates.push({ key: 'login', label: 'login retry', left: retryLeft });

      const bounces = raceNowBounces();
      if (bounces > 0) {
        const at = Number(store.get('raceNowBounceAt', 0)) || 0;
        gates.push({
          key: 'bounces',
          label: `«Race Now» ${bounces}/${CONFIG.queue.raceNowBounceMax}`,
          left: Math.max(0, at + CONFIG.queue.raceNowBounceResetMs - now),
        });
      }

      const attempts = Number(store.get('captchaAttempts', 0)) || 0;
      if (attempts > 0) {
        const at = Number(store.get('captchaAt', 0)) || 0;
        const left = Math.max(0, at + CONFIG.queue.captchaAttemptsResetMs - now);
        gates.push({ key: 'captcha', label: `CAPTCHA ${attempts}/${CONFIG.queue.captchaMaxRedirects}`, left });
      }

      const reloads = reloadBudget();
      if (reloads.n > 0) {
        gates.push({
          key: 'reloads',
          label: `reloads ${reloads.n}/${CONFIG.queue.reloadMax}`,
          left: Math.max(0, reloads.at + CONFIG.queue.reloadWindowMs - now),
        });
      }

      const files = assetFailures();
      if (files.n > 0) {
        gates.push({
          key: 'files',
          label: `game files ${files.n}/${CONFIG.queue.assetErrorMax}`,
          left: Math.max(0, files.at + CONFIG.queue.assetErrorResetMs - now),
        });
      }

      // The longest first: it is the one that really explains the wait.
      return gates.filter((gate) => gate.left > 0).sort((a, b) => b.left - a.left);
    }

    // Without having seen the typer active, no race is opened: if the bot
    // is off (Esc), chaining races would only fill the history with
    // races at 0 WPM.
    function isArmed() {
      const at = store.get('armedAt', 0);
      return Boolean(at) && Date.now() - at < CONFIG.queue.armedTtlMs;
    }

    /* ---- site session ---- */

    // Is there a session to play with? The token decides; the "Log In" that the site
    // paints in the header is the proof that there is none. Without this door, the
    // guest garage armed itself, pressed "Race Now" and the site returned
    // the same page every few seconds (it looked like reloads) while the
    // login button did nothing.
    let signedCacheAt = 0;
    let signedCacheValue = true;
    let signedOutNoted = false;

    function signedIn() {
      // The token is the strong proof and costs no DOM.
      if (readToken()) return true;

      const now = Date.now();
      if (now - signedCacheAt < 1500) return signedCacheValue;

      // Without a token, "guest" is asserted only if the site shows "Log In" and there is no
      // saved player: a markup change cannot turn the bot off.
      const user = siteUser();
      const hasUser = Boolean(user && (user.username || user.userID || user.id));
      const logIn = hasUser ? null : findButton((label) => label === 'log in' || label === 'login' || label === 'sign in');

      signedCacheAt = now;
      signedCacheValue = !logIn;
      return signedCacheValue;
    }

    function handleSignedOut() {
      clearRaceNow();
      clearContinue();
      clearIdleTimer();
      setArmed(false);
      if (signedOutNoted) return;
      signedOutNoted = true;
      noteFailure('session', 'signed out while the queue was armed');
      queueWhy('Signed out: there is no session to race with. Press «Log In» and the queue starts again by itself.');
      storeNotice('Signed out: log in and the bot resumes on its own.');
      if (typeof notifyUser === 'function') {
        notifyUser('Nitro Wraith: sign in needed', 'The Nitro Type session ended. Log in and the bot resumes by itself.', 'signin');
      }
    }


    // Full sequence: some frameworks listen for pointerdown or mouseup on
    // instead of click, and others require prior focus.
    function dispatchClick(el) {
      // Any real click is movement: it counts for the anti-stuck watchdog
      // (before, only `press` did it, and a claimed box or a Continue could
      // leave the "nothing moves" clock running for no reason).
      noteProgress();
      try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch { /* noop */ }
      fire(el, 'pointerover', 0);
      fire(el, 'mouseover', 0);
      fire(el, 'pointerdown', 1);
      fire(el, 'mousedown', 1);
      if (typeof el.focus === 'function') {
        try { el.focus({ preventScroll: true }); } catch { /* noop */ }
      }
      // A real click does not keep the pointer still: a movement with the button
      // pressed separates the sequence from an instant down/up.
      fire(el, 'pointermove', 1);
      fire(el, 'mousemove', 1);
      fire(el, 'pointerup', 0);
      fire(el, 'mouseup', 0);
      fire(el, 'click', 0);
    }

    /* ---- acciones ---- */

    function queuePress(key, el) {
      // With AFK farming the queue also presses in the background; it only stops
      // if the mode is off (there, opening a hidden race is giving away a DQ).
      if (hiddenBlocked()) return false;

      const now = Date.now();
      if (now - (lastPress[key] || 0) < CONFIG.queue.actionCooldownMs) return false;
      lastPress[key] = now;
      queueLog(`Click: «${normalize(el.textContent)}»`);
      dispatchClick(el);
      noteProgress();
      return true;
    }

    /* ---- vigilante anti-atasco ---- */

    // With the bot armed, no live race, no break and not a single click in
    // CONFIG.queue.stuckMs, something the script does not understand is on screen: a
    // new modal, a dead frame or an endless loading. It is the case that left the
    // tab stuck asking for a manual F5. It does it alone, with a cap on
    // reloads per window so it cannot become a loop.

    /* ---- achievements rewards (round 76) ------------------------------------
     * On the achievements page the site lists every achievement; an earned one
     * with an unclaimed reward has its own "Claim Prize Now!" button. The live
     * page draws every card without data ids, so the scan keys a card by its id
     * when it has one and by its text when it does not, and the button lookup
     * follows the same rule. The worker reads the list, claims one reward at a
     * time, and the pause between two claims is human (CONFIG.achievements.gapMs):
     * the claim leaves `armAt` in storage and the next look does not press
     * anything before it. When the page shows rows with real ids but no usable
     * button, the same claim call the API exposes is used
     * (GET /api/achievements/claim/id/<id>, the v2 path first). It never solves
     * a CAPTCHA: the scan above already left the page when one appeared.
     * Everything is stored in localStorage so a reload cannot count twice.
     */
    const ACH_STATE = 'ntQueue:achState';
    const ACH_NEXT = 'ntQueue:achNextAt';
    const ACH_ARM = 'ntQueue:achArmAt';
    const ACH_FAIL = 'ntQueue:achFailAt';
    const ACH_FORCE = 'ntQueue:achForceAt';

    let achLooping = false;
    let achClaimsThisVisit = 0;
    let achVisitPath = '';
    let achVisitAt = 0;

    function achRead() {
      const saved = boxStore.get(ACH_STATE, null);
      if (saved && typeof saved === 'object') {
        return {
          enabled: saved.enabled !== false,
          state: typeof saved.state === 'string' ? saved.state : 'waiting',
          claimed: Number(saved.claimed) >= 0 ? Number(saved.claimed) : 0,
          left: Number(saved.left) >= 0 ? Number(saved.left) : 0,
          locked: Number(saved.locked) >= 0 ? Number(saved.locked) : 0,
          total: Number(saved.total) >= 0 ? Number(saved.total) : 0,
          lastAt: Number(saved.lastAt) || 0,
          lastId: saved.lastId == null ? null : String(saved.lastId),
          retryAt: Number(saved.retryAt) || 0,
          err: saved.err || '',
          line: typeof saved.line === 'string' ? saved.line : '',
          todayKey: typeof saved.todayKey === 'string' ? saved.todayKey : '',
          todayCount: Number(saved.todayCount) > 0 ? Number(saved.todayCount) : 0,
          rewardLine: typeof saved.rewardLine === 'string' ? saved.rewardLine : '',
        };
      }
      return { enabled: true, state: 'waiting', claimed: 0, left: 0, locked: 0, total: 0,
        lastAt: 0, lastId: null, retryAt: 0, err: '', line: '', todayKey: '', todayCount: 0, rewardLine: '' };
    }

    function achText(view) {
      return achievementsLine(
        { claimed: view.claimed, left: view.left, locked: view.locked },
        achievementsStatusText(view),
      );
    }

    function achSave(view) {
      const next = { ...view, line: achText(view) };
      boxStore.set(ACH_STATE, next);
      return next;
    }

    // One reason code for the status line; `err` keeps the detail for the console.
    function achSet(state, extra = {}) {
      const view = { ...achRead(), ...extra, state };
      if (state !== 'error' && state !== 'limited') view.err = '';
      return achSave(view);
    }

    function achievementsPageHere() {
      const p = String(location.pathname || '');
      return p === CONFIG.achievements.scanPath || p.startsWith(`${CONFIG.achievements.scanPath}/`);
    }

    function achRemainingMs() {
      const now = Date.now();
      const next = Number(boxStore.get(ACH_NEXT, 0)) || 0;
      if (next > now && next <= now + 86400000) return next - now;
      const retry = achRead().retryAt;
      if (retry > now && retry <= now + 86400000) return retry - now;
      return 0;
    }

    // After a claim (click or API) the next one waits one human gap.
    function achWaitGap() {
      boxStore.set(ACH_ARM, Date.now() + achievementsDelay(Math.random, CONFIG.achievements.gapMs));
    }

    function achGapLeft() {
      const arm = Number(boxStore.get(ACH_ARM, 0)) || 0;
      const now = Date.now();
      return arm > now && arm <= now + 3600000 ? arm - now : 0;
    }

    function achClaimByApi(id) {
      const token = readToken();
      const headers = achievementsHeaders(token);
      const urls = achievementClaimUrls(id, 2);
      let index = 0;
      const tryNext = async () => {
        while (index < urls.length) {
          const url = urls[index];
          index += 1;
          const controller = typeof AbortController === 'function' ? new AbortController() : null;
          const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
          try {
            const response = await fetch(url, {
              method: 'GET', credentials: 'include', headers,
              signal: controller ? controller.signal : undefined,
            });
            if (timer) clearTimeout(timer);
            if (response.status === 429) return { ok: false, status: 429, id, url, limited: true };
            if (response.status === 401 || response.status === 403) {
              return { ok: false, status: response.status, id, url, auth: true };
            }
            if (response.status === 404) continue;
            let body = null;
            try { body = await response.json(); } catch { /* 200 without a body */ }
            if (response.ok && achievementClaimAccepted(body, response.status)) {
              return { ok: true, status: response.status, id, url };
            }
            return { ok: false, status: response.status, id, url };
          } catch (error) {
            if (timer) clearTimeout(timer);
            return { ok: false, status: null, id, url, network: String(error && error.message ? error.message : 'network') };
          }
        }
        return { ok: false, status: 404, id, url: null };
      };
      return tryNext();
    }

    // What the scan sees right now, for the panel and for the headless harness.
    function achievementsScanNow() {
      try {
        return achievementsFromDocument(document);
      } catch {
        return [];
      }
    }

    // The button for one row, found inside the card that carries this id. The
    // id can live in a data attribute or only in the claim link, so the lookup
    // uses the same rule as the scan.
    function achievementsScanButton(id) {
      if (!id) return null;
      try {
        const cards = document.querySelectorAll('[data-achievement-id], [data-achievement], [data-id], .achievement, .achievement-card, .achievement-row, .achv, .achv-row, .achievement-item');
        for (const card of cards) {
          const key = achievementIdFromNode(card);
          if (String(key || '').trim() !== String(id).trim()) continue;
          for (const el of card.querySelectorAll('button, a, [role="button"]')) {
            if (!usable(el)) continue;
            if (/claim|collect|open|reward/i.test(normalize(el.textContent))) return el;
          }
          return null;
        }
      } catch { /* markup without matches */ }
      return null;
    }

    // The claim button for a live card that has no data attributes: the scan
    // keys that card by its text, so the lookup uses the same rule. A card
    // with a real id is found through achievementsScanButton first.
    function achievementsScanButtonByKey(key) {
      if (!key) return null;
      try {
        const cards = document.querySelectorAll('[data-achievement-id], [data-achievement], [data-id], .achievement, .achievement-card, .achievement-row, .achv, .achv-row, .achievement-item');
        for (const card of cards) {
          if (achievementKeyFromNode(card) !== String(key)) continue;
          for (const el of card.querySelectorAll('button, a, [role="button"]')) {
            if (!usable(el)) continue;
            if (/claim|collect|open|reward/i.test(normalize(el.textContent))) return el;
          }
          return null;
        }
      } catch { /* markup without matches */ }
      return null;
    }

    // After a click the site updates the card by itself: wait until the same
    // row no longer offers a claim, or until the timeout runs out.
    function achWaitForRow(match, timeoutMs) {
      return new Promise((resolve) => {
        const started = Date.now();
        const check = () => {
          const rows = achievementsScanNow();
          const row = rows.find(match);
          if (!row || row.state !== 'ready') return resolve(true);
          if (Date.now() - started >= timeoutMs) return resolve(false);
          setTimeout(check, 250);
        };
        setTimeout(check, 250);
      });
    }

    function achWaitForClaim(id, timeoutMs) {
      if (!id) return Promise.resolve(false);
      return achWaitForRow((item) => item.id === id, timeoutMs);
    }

    // Same wait for a live card keyed by its text instead of an id.
    function achWaitForClaimKey(key, timeoutMs) {
      if (!key) return Promise.resolve(false);
      return achWaitForRow((item) => item.key === key, timeoutMs);
    }

    // One look at the page: counts, then at most one claim. `force` is the
    // panel's "claim now" and the harness; it skips the wait estimates, not
    // the pause the human gap put on the page (CONFIG.achievements.minGapMs).
    async function handleAchievementsOnce(force = false) {
      const cfg = CONFIG.achievements;
      const herePath = String(location.pathname || '');
      if (herePath !== achVisitPath || Date.now() - achVisitAt > (cfg.lookAgainMs || 600000)) {
        achVisitPath = herePath;
        achVisitAt = Date.now();
        achClaimsThisVisit = 0;
      }
      if (!cfg.enabled) {
        achSet('off');
        return false;
      }
      if (location.pathname === '/login' || location.pathname.startsWith('/login/')) {
        achSet('login');
        return false;
      }
      if (!signedIn()) {
        achSet('signed-out');
        return false;
      }
      if (!onlineNow()) {
        achSet('offline');
        return false;
      }
      const gapLeft = achGapLeft();
      if (!force) {
        if (achRemainingMs() > 0) return false;
        const fail = Number(boxStore.get(ACH_FAIL, 0)) || 0;
        if (fail > 0 && Date.now() - fail < cfg.retryAfterMs) return false;
      }

      const rows = achievementsScanNow();
      const summary = achievementsSummary(rows);
      const base = { total: summary.total, claimed: summary.claimed, locked: summary.locked };

      if (!rows.length) {
        const wait = cfg.lookAgainMs;
        boxStore.set(ACH_FORCE, 0);
        if (!achievementsPageHere()) {
          // No list on this page: nothing is guessed and nothing is claimed.
          boxStore.set(ACH_NEXT, Date.now() + wait);
          achSet('waiting', { ...base, left: 0, retryAt: Date.now() + wait });
          return false;
        }
        // On the page with an empty list: no reward is left to claim.
        boxStore.set(ACH_NEXT, Date.now() + wait);
        return achSet('done', { ...base, left: 0, retryAt: Date.now() + wait });
      }

      const readyRow = rows.find((row) => row.state === 'ready');
      if (!readyRow) {
        boxStore.set(ACH_NEXT, Date.now() + cfg.lookAgainMs);
        boxStore.set(ACH_FORCE, 0);
        return achSet('empty', { ...base, left: 0, retryAt: Date.now() + cfg.lookAgainMs });
      }

      if (gapLeft > 0) {
        // A claim just went out: the pause is running. Only the status paints.
        boxStore.set(ACH_FORCE, 0);
        achSet('ready', { ...base, left: summary.left, retryAt: Date.now() + gapLeft });
        return false;
      }
      if (achLooping) return false;
      achLooping = true;
      try {
        const freshRows = achievementsScanNow();
        const freshSummary = achievementsSummary(freshRows);
        const target = achievementsClaimOrder(freshRows)[0];
        const freshBase = { total: freshSummary.total, claimed: freshSummary.claimed, locked: freshSummary.locked, rewardLine: achievementsReadyReward(freshRows).text };
        if (!target) {
          boxStore.set(ACH_NEXT, Date.now() + cfg.lookAgainMs);
          return achSet('empty', { ...freshBase, left: 0, retryAt: Date.now() + cfg.lookAgainMs });
        }

        const button = target.label && /claim|collect|open|reward/i.test(target.label)
          ? (achievementsScanButton(target.id) || achievementsScanButtonByKey(target.key)) : null;
        if (button) {
          achLooping = false;
          dispatchClick(button);
          achWaitGap();
          boxStore.set(ACH_FORCE, 0);
          achClaimsThisVisit += 1;
          achSet('running', { ...freshBase, left: freshSummary.left, lastAt: Date.now(), lastId: target.id || null });
          const maxRunClick = Math.max(1, Math.round(Number(cfg.maxPerRun) || 5));
          const waitClaim = target.id
            ? achWaitForClaim(target.id, 8000)
            : achWaitForClaimKey(target.key, 8000);
          waitClaim.then((settled) => {
            if (!settled) return;
            const after = achievementsSummary(achievementsScanNow());
            const now = achRead();
            const view = achSet(after.left ? 'ready' : 'done', {
              ...after, claimed: now.claimed + 1, lastAt: Date.now(), lastId: target.id || null,
              retryAt: Date.now() + cfg.gapMs[0],
              todayKey: todayKey(), todayCount: achievementsToday(now, todayKey()) + 1,
            });
            achievementsLogAppend(target.id, view.lastAt);
            queueLog(view.line);
          }).catch(() => { /* the next look recounts */ });
          if (achClaimsThisVisit >= maxRunClick) {
            boxStore.set(ACH_NEXT, Date.now() + (cfg.maxPerRunPauseMs || 120000));
            queueLog(`achievements rewards: ${achClaimsThisVisit} claims this visit, pausing`);
          } else {
            boxStore.set(ACH_NEXT, Date.now() + cfg.gapMs[0]);
          }
          return true;
        }

        const apiTarget = achievementApiTarget(freshRows);
        if (!apiTarget) {
          // A ready row without an id and without a usable button: nothing to
          // send and nothing to press. It is left for the next full look.
          boxStore.set(ACH_NEXT, Date.now() + cfg.lookAgainMs);
          return achSet('waiting', { ...freshBase, left: freshSummary.left, retryAt: Date.now() + cfg.lookAgainMs });
        }
        const outcome = await achClaimByApi(apiTarget.id);
        boxStore.set(ACH_FORCE, 0);
        if (outcome.ok) {
          const left = Math.max(0, freshSummary.left - 1);
          achWaitGap();
          achClaimsThisVisit += 1;
          const view = achSet(left ? 'ready' : 'done', {
            ...freshBase, left, claimed: freshSummary.claimed + 1,
            lastAt: Date.now(), lastId: apiTarget.id, retryAt: Date.now() + cfg.gapMs[0],
            todayKey: todayKey(), todayCount: achievementsToday(achRead(), todayKey()) + 1,
          });
          const maxRunApi = Math.max(1, Math.round(Number(cfg.maxPerRun) || 5));
          if (achClaimsThisVisit >= maxRunApi) {
            boxStore.set(ACH_NEXT, Date.now() + (cfg.maxPerRunPauseMs || 120000));
            queueLog(`achievements rewards: ${achClaimsThisVisit} claims this visit, pausing`);
          } else {
            boxStore.set(ACH_NEXT, Date.now() + cfg.gapMs[0]);
          }
          achievementsLogAppend(apiTarget.id, view.lastAt);
          queueLog(`${view.line} (api ${outcome.status})`);
          return view;
        }
        if (outcome.limited) {
          const view = achSet('limited', {
            ...freshBase, left: freshSummary.left, lastAt: Date.now(), lastId: apiTarget.id,
            retryAt: Date.now() + cfg.rateLimitMs, err: `http 429 ${outcome.url || ''}`.trim(),
          });
          boxStore.set(ACH_NEXT, Date.now() + cfg.rateLimitMs);
          queueLog(`achievements rewards: HTTP 429, backing off ${Math.round(cfg.rateLimitMs / 60000)} min`);
          return view;
        }
        if (outcome.auth) {
          const view = achSet('signed-out', {
            ...freshBase, left: freshSummary.left, lastAt: Date.now(), lastId: apiTarget.id,
            retryAt: Date.now() + cfg.lookAgainMs,
          });
          boxStore.set(ACH_NEXT, Date.now() + cfg.lookAgainMs);
          queueLog(`achievements rewards: HTTP ${outcome.status}, waiting for a signed-in session`);
          return view;
        }
        boxStore.set(ACH_FAIL, Date.now());
        const view = achSet('error', {
          ...freshBase, left: freshSummary.left, lastAt: Date.now(), lastId: apiTarget.id,
          retryAt: Date.now() + cfg.retryAfterMs,
          err: outcome.network ? `network: ${outcome.network}` : `http ${outcome.status}`,
        });
        boxStore.set(ACH_NEXT, Date.now() + cfg.retryAfterMs);
        queueLog(`achievements rewards: claim failed (${view.err}); retry later`);
        return view;
      } finally {
        achLooping = false;
      }
    }

    // Called by the queue heartbeat: the look is cheap and the pause pins are
    // all in storage, so a tick between two claims only paints the status.
    async function handleAchievements() {
      return handleAchievementsOnce(false);
    }

    // The panel's "claim now": one look that skips the estimates.
    async function scanAchievements() {
      boxStore.set(ACH_FORCE, 1);
      try {
        return await handleAchievementsOnce(true);
      } catch {
        return false;
      }
    }

    /* ---- achievements full auto (round 93) ----------------------------------
     * Start, play, collect, repeat. With the queue armed and a look due (the
     * saved next-look time has passed), the queue opens /achievements from a
     * safe moment between races, remembers where it came from, lets
     * handleAchievements() claim one reward per human gap, and goes back to
     * racing once nothing is left or the visit claims cap is reached. A live
     * race is never abandoned: with the typer typing, the visit waits.
     */
    const ACH_AUTO = 'ntQueue:achAuto';
    const ACH_RETURN = 'achReturn';
    const ACH_VISIT_AT = 'achVisitAt';
    const ACH_SWEEP = 'achSweep';
    // 8.31: summary of the last finished sweep (categories checked, rewards
    // claimed during the visit) so the full auto row can name it while it
    // waits for the next check.
    const ACH_SWEEP_LAST = 'achSweepLast';
    let achAutoTimer = null;

    function achAutoSave(state, line, nextAt) {
      const prev = boxStore.get(ACH_AUTO, null) || {};
      const counted = prev.state === state ? 0 : 1;
      const view = {
        state: String(state || 'idle'),
        line: String(line || ''),
        nextAt: Number(nextAt) || 0,
        visits: (Number(prev.visits) || 0) + (state === 'visit' ? counted : 0),
        returns: (Number(prev.returns) || 0) + (state === 'return' ? counted : 0),
        at: Date.now(),
      };
      boxStore.set(ACH_AUTO, view);
      return view;
    }

    function achAutoNextAt() {
      const now = Date.now();
      const saved = Number(boxStore.get(ACH_NEXT, 0)) || 0;
      return saved > now && saved <= now + 86400000 ? saved : 0;
    }

    // The safe moment: the results screen on /race, with a fresh typer state
    // that is not typing and already typed characters. A break, a live race,
    // a stale publication, the garage or no typer at all wait: without that
    // proof the bot does not leave the page.
    function achAutoBetween(state) {
      const onRacePath = location.pathname === '/race' || location.pathname.startsWith('/race/');
      if (!onRacePath) return false;
      if (!state) return false;
      const fresh = Date.now() - (Number(state.at) || 0) < 4000;
      if (!fresh) return false;
      if (state.stopped) return false;
      if (state.typing) return false;
      if (state.breakUntil && Number(state.breakUntil) > Date.now()) return false;
      if (!(Number(state.chars) > 0)) return false;
      return true;
    }

    function achAutoInputs(state) {
      const cfg = CONFIG.achievements;
      const here = String(location.pathname || '');
      const onAch = here === cfg.scanPath || here.startsWith(`${cfg.scanPath}/`);
      const view = achRead();
      const readyNow = onAch
        ? (view.state === 'ready' ? Math.max(1, Number(view.left) || 1) : 0)
        : (view.total ? Number(view.left) || 0 : 0);
      return {
        enabled: cfg.enabled !== false && cfg.autoVisit !== false,
        armed: isArmed(),
        signedIn: signedIn(),
        online: onlineNow(),
        onAchievements: onAch,
        racing: Boolean(state && !state.stopped && state.typing),
        between: achAutoBetween(state),
        claimsThisVisit: achClaimsThisVisit,
        maxPerRun: cfg.maxPerRun,
        gapLeft: achGapLeft(),
        ready: readyNow,
        nextAt: achAutoNextAt(),
        now: Date.now(),
        blocked: blockUntil() > Date.now() ? 'site block' : '',
      };
    }

    // Called on every heartbeat after the achievements look. Returns true when
    // it navigated and the tick must stop there.
    function achAutoTick(state) {
      const cfg = CONFIG.achievements;
      if (!cfg || cfg.autoVisit === false) return false;
      if (achAutoTimer || redirecting || achLooping) return false;
      const plan = achAutoPlan(achAutoInputs(state));
      const nextAt = achAutoNextAt();
      const sweepLast = boxStore.get(ACH_SWEEP_LAST, null);
      const sweepText = sweepLast && sweepLast.text ? String(sweepLast.text) : '';
      if (plan.action !== 'return') achAutoSave(plan.action, achAutoLine(plan, nextAt, Date.now(), sweepText), nextAt);
      if (plan.action === 'claim') return false;
      if (plan.action === 'visit') {
        // One redirect in flight at a time: a navigation that never completes
        // must not turn the heartbeat into a reload loop.
        const lastTry = Number(store.get(ACH_VISIT_AT, 0)) || 0;
        if (Date.now() - lastTry < 15000) return false;
        store.set(ACH_VISIT_AT, Date.now());
        const from = location.pathname + location.search;
        store.set(ACH_RETURN, achAutoReturnPath(from, '/race'));
        store.set(ACH_SWEEP, [String(cfg.scanPath || '/achievements').toLowerCase()]);
        boxStore.set(ACH_SWEEP_LAST, null);
        boxStore.set(ACH_NEXT, 0);
        queueWhy('Achievements full auto: checking rewards.');
        achAutoSave('visit', 'full auto · going to collect now', 0);
        navigate(cfg.scanPath);
        return true;
      }
      if (plan.action === 'return' && achievementsPageHere()) {
        // Category sweep: the achievements list is split across tabs such as
        // /achievements/winning. When this page has nothing left, the next tab
        // on the page is opened before going back; `seen` keeps the sweep
        // bounded so the bot always returns to racing.
        const herePath = String(location.pathname || '').replace(/\/+$/, '').toLowerCase();
        let sweptDone = [herePath];
        if (cfg.autoSweep !== false) {
          const visited = (store.get(ACH_SWEEP, []) || [])
            .map((entry) => String(entry || '').replace(/\/+$/, '').toLowerCase());
          if (!visited.includes(herePath)) visited.push(herePath);
          sweptDone = visited.slice();
          const maxPages = Math.max(1, Math.min(24, Math.round(Number(cfg.autoSweepMax) || 12)));
          const tabs = achievementsCategoryLinks(document, herePath, Math.max(1, maxPages - 1));
          const nextPath = visited.length < maxPages ? achSweepNext(tabs, visited, herePath) : null;
          if (nextPath) {
            visited.push(nextPath);
            store.set(ACH_SWEEP, visited);
            store.remove(ACH_VISIT_AT);
            const view = achRead();
            // Round 112: a 429 rate-limit backoff or a failed-claim pause
            // survives the sweep. The next category is read, but the saved
            // pause is kept so no claim goes out before it passes; an ordinary
            // empty page clears the timer as before.
            const held = view.state === 'limited' || view.state === 'error';
            if (held) {
              boxStore.set(ACH_NEXT, Math.max(Number(boxStore.get(ACH_NEXT, 0)) || 0, view.retryAt || 0));
            } else {
              boxStore.set(ACH_NEXT, 0);
              achSet('waiting', {
                total: view.total, claimed: view.claimed, locked: view.locked, left: 0, retryAt: 0,
              });
            }
            const totalPages = Math.min(maxPages, Math.max(visited.length, tabs.length + 1));
            achAutoSave('sweep', achSweepLine(visited.length - 1, totalPages), 0);
            queueWhy(`Achievements full auto: ${plan.reason} here; checking ${nextPath}.`);
            achAutoTimer = later(() => {
              achAutoTimer = null;
              if (!achievementsPageHere() || redirecting) return;
              navigate(nextPath);
            }, Math.max(600, Number(cfg.autoReturnDelayMs) || 1800));
            return true;
          }
          store.remove(ACH_SWEEP);
        }
        const back = achAutoReturnPath(store.get(ACH_RETURN, ''), '/race');
        store.remove(ACH_RETURN);
        store.remove(ACH_VISIT_AT);
        const wait = Math.max(600, Number(cfg.autoReturnDelayMs) || 1800);
        // Round 112: never shorten a saved backoff (429 or refused claim).
        const savedBackoff = Math.max(Number(boxStore.get(ACH_NEXT, 0)) || 0, Number(achRead().retryAt) || 0);
        const every = Number(cfg.autoEveryMs) || cfg.lookAgainMs || 600000;
        const laterAt = typeof achAutoNextLook === 'function'
          ? achAutoNextLook(Date.now(), wait, every, savedBackoff)
          : Date.now() + wait + every;
        boxStore.set(ACH_NEXT, laterAt);
        const sweepDone = achSweepSummary(sweptDone, achClaimsThisVisit);
        boxStore.set(ACH_SWEEP_LAST, sweepDone.text ? sweepDone : null);
        achAutoSave('return', achAutoLine({ action: 'wait', reason: 'next check later' }, laterAt, Date.now(), sweepDone.text), laterAt);
        queueWhy(`Achievements full auto: ${plan.reason}; back to ${back}.`);
        achAutoTimer = later(() => {
          achAutoTimer = null;
          if (!achievementsPageHere() || redirecting) return;
          navigate(back);
        }, wait);
        return true;
      }
      return false;
    }

    // A small read-only hook for the headless harness and the panel.
    window.__ntaAchievements = {
      read: achRead,
      scan: achievementsScanNow,
      once: () => handleAchievementsOnce(true),
      scanNow: scanAchievements,
      line: () => achText(achRead()),
      autoPlan: (state) => achAutoPlan(achAutoInputs(state)),
      autoState: () => boxStore.get(ACH_AUTO, null),
    };

    let lastProgressAt = Date.now();
    let stuckWarned = false;

    function noteProgress() {
      lastProgressAt = Date.now();

      // Any real movement disproves the stuck state: the mark painted by the
      // panel is cleared and the notice can be given again next time.
      if (stuckWarned) {
        stuckWarned = false;
        try { localStorage.removeItem(STUCK_STATE); } catch { /* private mode */ }
      }
    }

    function reloadBudget() {
      const now = Date.now();
      const saved = store.get('reloads', null);
      if (!saved || !Number.isFinite(saved.at) || now - saved.at > CONFIG.queue.reloadWindowMs) {
        return { at: now, n: 0 };
      }
      return { at: saved.at, n: Math.max(0, saved.n | 0) };
    }

    function watchStuck() {
      // The AFK interlock can keep the queue quiet on purpose: it is not a
      // dead frame. Reloading here would only spend the reload budget and
      // would open again the hidden race that was just blocked.
      if (hiddenBlocked()) {
        noteProgress();
        return;
      }
      // "Clear ban" leaves the queue paused on purpose: it is not a dead frame or
      // a stuck state that needs a reload. Only a manual Resume/Alt+A arms it.
      if (banClearHeld()) {
        noteProgress();
        return;
      }
      if (!isArmed()) {
        // Disarmed on purpose (recent stop, run cap): there is nothing
        // to unstick and the watchdog stays quiet.
        if (stoppedRecently() || limitReached()) {
          noteProgress();
          return;
        }
        // Disarmed only because the typer heartbeat expired (armedTtlMs): that
        // is not a decision, it is a dead frame. The watchdog used to turn off
        // silently at 10 min and the tab stayed stuck with no notice or
        // reload; now it keeps watching.
      }
      if (Date.now() - lastProgressAt < CONFIG.queue.stuckMs) return;

      // Anything that explains the wait counts as progress: a race
      // in progress, a break, a scheduled press or the DQ modal itself.
      const state = typerState();
      if (state && (state.typing || state.chars > 0 || state.breakUntil > Date.now())) {
        noteProgress();
        return;
      }
      if (savedBreakUntil()) {
        noteProgress();
        return;
      }
      // The wait for the site punishment (15-90 min) is a deliberate wait,
      // not a stuck state: the garage stays quiet on purpose. Without this the
      // watchdog reloaded the page every `stuckMs` for the whole block,
      // spent the 3-reload budget and then warned that the bot was
      // stuck when it was only enduring the punishment. Worse: the budget
      // was spent for a real stuck state in the same window.
      //
      // The hidden tab is handled separately: with AFK off `hiddenBlocked()`
      // stops the queue before opening a race; with AFK on the Worker clock is used
      // and this wait must not reload the page.
      if (blockUntil() > Date.now()) {
        noteProgress();
        return;
      }
      if (redirecting || raceNowTimer || continueTimer || reloginTimer || boxTimer || dqPressTimer || loginRetryAt > Date.now()) {
        noteProgress();
        return;
      }
      // A start cancelled by hand also explains the wait: without this the
      // watchdog reloaded the page in the middle of the margin and the garage started
      // by itself again, which is exactly what was just cancelled.
      if (Date.now() < raceNowHoldUntil) {
        noteProgress();
        return;
      }
      // The DQ modal explains the wait only while its close is in progress;
      // if the attempts are already exhausted, it is not progress: the watchdog must
      // be able to reload (with its budget) to get out of the hole.
      if (looksDisqualified(modalText()) && dqPressTries < 3) {
        noteProgress();
        return;
      }

      // Never while the turn belongs to the human: reloading the login (or the CAPTCHA)
      // would erase what they are typing.
      if (location.pathname.startsWith('/login') || captchaHandled) {
        noteProgress();
        return;
      }

      const budget = reloadBudget();

      // Reload budget spent: the bot no longer knows how to unstick itself. Instead
      // of staying quiet -which was exactly what left the tab
      // stuck without knowing why- it warns once: it sounds (if sound is
      // on) and leaves the mark that the panel paints as "stuck".
      if (budget.n >= CONFIG.queue.reloadMax) {
        if (!stuckWarned) {
          stuckWarned = true;
          try {
            localStorage.setItem(STUCK_STATE, JSON.stringify({ at: Date.now(), reloads: budget.n }));
          } catch { /* private mode */ }
          noteFailure('reload', 'nothing moved and the reload budget is spent');
          queueLog('Nothing has moved and the reload budget is spent: press F5 or check the page.');
          storeNotice('The bot is stuck (reloads spent): press F5.');
          beep('block');
          if (typeof notifyUser === 'function') {
            notifyUser('Nitro Wraith: queue stuck', 'The bot could not unstick the page after the reloads. Press F5.', 'stuck');
          }
        }
        return;
      }

      store.set('reloads', { at: budget.at, n: budget.n + 1 });
      noteFailure('reload', `nothing moved for ${Math.round(CONFIG.queue.stuckMs / 60000)} min (${budget.n + 1}/${CONFIG.queue.reloadMax})`);
      queueLog(`Nothing has moved for ${Math.round(CONFIG.queue.stuckMs / 60000)} min; reloading the page (${budget.n + 1}/${CONFIG.queue.reloadMax} in this window).`);
      storeNotice('Nothing was moving, so the page was reloaded once to unstick the bot.');
      noteProgress();
      location.reload();
    }

    function scheduleContinue(button) {
      if (continueTimer) return;
      if (blockUntil() > Date.now()) return;

      const hours = activeGate();
      if (hours) {
        queueWhy(`Active hours: the next race waits until ${hours.nextText}.`);
        scheduleActiveResume();
        return;
      }
      // Break pending even though the typer no longer has a frame: another race
      // is not opened (the results button would start a race without hands).
      if (savedBreakUntil()) return;
      const now = Date.now();
      if (now - (lastPress.continue || 0) < CONFIG.queue.actionCooldownMs) return;

      const delay = humanDelay(
        CONFIG.queue.continueDelayMs,
        CONFIG.queue.continueLongChance,
        CONFIG.queue.continueLongMs
      );
      queueLog(`Button «${normalize(button.textContent)}»: pressing in ${Math.round(delay / 1000)}s.`);

      continueTimer = later(async () => {
        const pressed = await runTabAction('continue', () => {
          if (!button.isConnected) {
            queueLog('The button is gone from the DOM; cancelling.');
            return false;
          }
          if (hiddenBlocked()) {
            queueLog('The tab went to the background; the next race waits.');
            return false;
          }
          if (typerOwnsRaces()) {
            queueLog('The typer has taken over; pressing nothing.');
            return false;
          }
          if (savedBreakUntil()) {
            queueLog('A break is in progress; the next race waits for it.');
            return false;
          }
          if (blockUntil() > Date.now()) {
            queueLog('Site block: the next race waits for it.');
            return false;
          }
          const hours = activeGate();
          if (hours) {
            queueWhy(`Active hours: the next race waits until ${hours.nextText}.`);
            scheduleActiveResume();
            return false;
          }
          clearIdleTimer();
          lastPress.continue = Date.now();
          dispatchClick(button);
          return true;
        });
        continueTimer = null;
        if (!pressed) queueLog('Another tab has the turn; the next race waits.');
      }, delay);
    }

    function clearContinue() {
      if (continueTimer) {
        clearLater(continueTimer);
        continueTimer = null;
      }
    }

    // Only used as a safety net: if there is no live race and no typer on /race,
    // better to return to the garage than stare at nothing.
    function startIdleTimer() {
      if (idleTimer) return;
      idleTimer = later(() => {
        idleTimer = null;
        if (typerOwnsRaces()) {
          startIdleTimer();
          return;
        }
        queueWhy('No live race on /race; going back to the garage.');
        navigate('/garage');
      }, CONFIG.queue.idleToGarageMs);
    }

    function clearIdleTimer() {
      if (idleTimer) {
        clearLater(idleTimer);
        idleTimer = null;
      }
    }

    function navigate(path) {
      if (redirecting) return;
      path = raceSafePath(path);
      // `location.assign` to the same URL is a reload: if you are already where it
      // was going, nothing is touched (that was another way of "only the page reloads").
      if (location.pathname + location.search === path) {
        queueLog(`Already at ${path}; not reloading.`);
        return;
      }
      const before = location.href;
      redirecting = true;
      clearIdleTimer();
      clearContinue();
      clearRaceNow();
      queueLog(`Redirecting to ${path}…`);
      location.assign(path);

      // If navigation does not happen, we do not leave the loop frozen.
      later(() => {
        if (location.href === before) {
          redirecting = false;
          queueLog('The redirect never completed; resuming the loop.');
        }
      }, CONFIG.queue.navWatchdogMs);
    }

    /* ---- rules by page state ---- */

    // Budget for the warning about files that do not load. If the CDN is down,
    // garage -> Race Now -> error is a loop: on the fourth it stops pressing and
    // it says why, instead of spinning. A race that starts clears it.
    function assetFailures() {
      const now = Date.now();
      const saved = store.get('assetFailAt', 0) || 0;
      const stale = !saved || now - Number(saved) > CONFIG.queue.assetErrorResetMs;
      return { at: stale ? now : Number(saved), n: stale ? 0 : Number(store.get('assetFails', 0)) || 0 };
    }

    // Spends one attempt from the budget and writes the log. Returns false when
    // none is left: then it only warns (once) and touches nothing else.
    function noteAssetFailure(what) {
      const budget = assetFailures();
      if (budget.n >= CONFIG.queue.assetErrorMax) {
        if (!assetWarned) {
          assetWarned = true;
          queueLog('The game keeps failing to load its files: not clicking through it again. Check the connection or the site.');
          storeNotice('The game files are not loading; the bot is waiting instead of looping.');
        }
        return false;
      }

      assetWarned = false;
      store.set('assetFailAt', budget.at);
      store.set('assetFails', budget.n + 1);
      noteFailure('files', `${what} (${budget.n + 1}/${CONFIG.queue.assetErrorMax} in this window)`);
      queueWhy(`The game could not load its files (${budget.n + 1}/${CONFIG.queue.assetErrorMax} in this window): ${what}.`);
      return true;
    }

    function handleAssetError() {
      const budget = assetFailures();
      if (budget.n >= CONFIG.queue.assetErrorMax) {
        noteAssetFailure('waiting');
        return true;
      }

      const target = findButton((label) => label.includes('garage'))
        || findButton((label) => label.includes('try again'));
      if (target && queuePress('assets', target)) noteAssetFailure('going to the garage');
      return true;
    }

    // Bridge to the race frame. Inside the frame, pressing a button that
    // leads to the garage only navigates THE FRAME: an embedded garage is left on /race
    // with the top page believing it is still in the race, and the bot
    // waiting minutes for the inactivity timer to pull it out. The
    // typer reports here and the queue does the real navigation.
    let lastNeedGarageAt = 0;
    let lastNeedLoginAt = 0;

    function handleFrameMessage(data, source) {
      if (!data) return false;

      let fromFrame = false;
      try {
        for (let i = 0; i < window.frames.length; i += 1) {
          if (window.frames[i] === source) { fromFrame = true; break; }
        }
      } catch {
        /* cross-origin frame */
      }
      if (!fromFrame) return false;

      // The garage panel lives in this window, but whoever changes AFK or
      // recovers focus may be in the race frame. A minimal notice is
      // enough to repaint it without sharing the runQueue scope.
      if (data.__ntaPaintGarage === true) {
        paintGaragePanel();
        return true;
      }

      if (data.__ntaAssetError === true) {
        if (!noteAssetFailure('reported by the race frame')) return true;
        clearRaceNow();
        navigate('/garage');
        return true;
      }

      if (data.__ntaNeedGarage === true) {
        const now = Date.now();
        if (now - lastNeedGarageAt < 10000) return true;
        lastNeedGarageAt = now;
        const why = typeof data.reason === 'string' && data.reason.trim()
          ? data.reason.trim()
          : 'disqualification screen';
        queueWhy(`The race frame asked for the garage (${why}); taking the whole page there.`);
        clearRaceNow();
        navigate('/garage');
        return true;
      }

      // The frame ended on /login: no race is possible there and from inside
      // it cannot log in. The whole window is taken to the login screen with the
      // reason it already knows how to read (#expired), so SSO retries by the
      // usual path and does not wait for the 4-minute watchdog.
      if (data.__ntaNeedLogin === true) {
        const now = Date.now();
        if (now - lastNeedLoginAt < 10000) return true;
        lastNeedLoginAt = now;
        queueLog('The race frame landed on the login page: the session is gone; opening the login screen.');
        storeNotice('Session closed inside the race screen: opening the login page.');
        clearRelogin();
        navigate('/login#expired');
        return true;
      }

      // CAPTCHA seen INSIDE the frame. The queue scan belongs to the top
      // document, so without this notice the watchdog reloaded the page at
      // 4 minutes just while you were solving it. With the mark set,
      // the queue stays quiet and leaves it in your hands.
      if (data.__ntaCaptcha === true) {
        if (!captchaHandled) {
          captchaHandled = true;
          queueLog('CAPTCHA reported by the race frame: solve it by hand. The queue is paused.');
          storeNotice('CAPTCHA on the race screen: solve it by hand.');
          if (typeof notifyUser === 'function') {
            notifyUser('Nitro Wraith: CAPTCHA', 'Solve the CAPTCHA on the race screen to keep racing.', 'captcha');
          }
          noteProgress();
        }
        return true;
      }

      return false;
    }

    window.addEventListener('message', (event) => {
      if (event.origin !== location.origin) return;
      handleFrameMessage(event.data, event.source);
    });


    let terminalBanQueueNoted = false;

    function noteTerminalBan(modalBody) {
      if (!looksTerminalBan(modalBody)) return false;
      if (!terminalBanQueueNoted) {
        terminalBanQueueNoted = true;
        markStopped('account permanently banned; queue stopped', STOP_HOLD_MAX);
        queueLog('Account permanently banned: the queue stopped and will not retry.');
        storeNotice('Account permanently banned: the bot stopped and will not retry.');
        beep('block');
        if (typeof notifyUser === 'function') {
          notifyUser('Nitro Wraith: account banned', 'Nitro Type closed the account. The queue stopped and will not retry.', 'banned');
        }
        paintGaragePanel();
      }
      return true;
    }

    function handleModal(modalBody) {
      // Account closed: not even a button is looked for in the modal. Any
      // clicking here can only make the page state worse.
      if (noteTerminalBan(modalBody)) return true;

      // The streak punishment is handled before any modal button:
      // it does not press "Try Again" or navigate behind the notice.
      if (looksDqBlocked(modalBody)) {
        noteDqBlock();
        return true;
      }

      // The race server closed the connection. If the notice is painted in
      // this window, its exit is taken; the frame reports through `__ntaNeedGarage`.
      if (looksLikeConnectionError(modalBody)) {
        const target = findButton((label) => label.includes('garage'))
          || findButton((label) => label.includes('try again'));
        if (target) queuePress('connection', target);
        queueWhy('Lost the connection to the race server; going back to the garage.');
        return true;
      }

      // Other race error cards from the live bundle. Session errors open the
      // login page; accuracy, full and join errors leave through the garage;
      // cookies need a person, so the queue stops instead of looping.
      const raceError = raceErrorKind(modalBody);
      if (raceError === 'session') {
        const target = findButton((label) => label.includes('garage'));
        if (target) queuePress('raceError', target);
        queueWhy('Race error: the session is not valid; opening the login page.');
        clearRelogin();
        navigate('/login#expired');
        return true;
      }
      if (raceError === 'accuracy' || raceError === 'full' || raceError === 'join') {
        const target = findButton((label) => label.includes('garage'))
          || findButton((label) => label.includes('try again'));
        if (target) queuePress('raceError', target);
        queueWhy(`Race error (${raceError}); going back to the garage.`);
        return true;
      }
      if (raceError === 'cookies') {
        markStopped('cookies required; queue stopped', STOP_HOLD_MAX);
        queueLog('Race error: cookies are required; the queue stopped.');
        storeNotice('Cookies are required: enable cookies and reload Nitro Type.');
        beep('block');
        if (typeof notifyUser === 'function') {
          notifyUser('Nitro Wraith: cookies required', 'Enable cookies in the browser and reload Nitro Type.', 'cookies');
        }
        return true;
      }

      // Cash gift card: a friend sent cash and the site shows a "You've Got
      // Cash" card with a "Claim Your Gift" button. Pressing it claims the gift
      // and closes the card; the Mystery Box reader ignores this card.
      if (cashGiftModal(modalBody)) {
        if (!CONFIG.gifts || CONFIG.gifts.claim !== false) {
          const target = findButton((label) => label === 'claim your gift');
          if (target) queuePress('cashGift', target);
          queueWhy('Cash gift: claiming it.');
        }
        return true;
      }

      if (modalBody.includes('currently in a race')) {
        const target = findButton((label) => label.includes('try again'))
          || findButton((label) => label.includes('your garage'));
        if (target) queuePress('modal', target);
        return true;
      }

      // Event car modal: while an event is on and the account is not driving
      // an event car, "Race Now" opens this card instead of the race. It has
      // no close button; "Race Without Event Car" closes it and opens the
      // race. "Go to the Shop" is never pressed.
      if (isEventCarModal(modalBody)) {
        const target = findButton((label) => label.includes('race without event car'));
        if (target) queuePress('eventCar', target);
        queueWhy('Event car modal: racing without an event car.');
        return true;
      }

      // Game notice when its files do not load. It used to go unrecognized:
      // the frame stayed dead and the only exit was for the watchdog to
      // reload the page after 4 minutes.
      if (/game file failed to load|problem loading game files/i.test(modalBody)) {
        return handleAssetError();
      }

      return false;
    }

    function handleCaptcha(bodyText) {
      // A permanent ban may come in the page text and not inside
      // `.modal`; this scan already exists for the CAPTCHA, so it is reused
      // without adding another `innerText` to the heartbeat.
      if (noteTerminalBan(bodyText)) return true;
      if (!bodyText.includes('captcha is not resolved')) return false;

      // We are already where it must be solved: it is the human business.
      if (location.pathname === '/race') {
        if (!captchaHandled) {
          captchaHandled = true;
          queueLog('CAPTCHA on /race: solve it by hand. The queue is paused.');
          if (typeof notifyUser === 'function') {
            notifyUser('Nitro Wraith: CAPTCHA', 'Solve the CAPTCHA on the race screen to keep racing.', 'captcha');
          }
        }
        return true;
      }

      if (captchaHandled) return true;
      captchaHandled = true;

      const now = Date.now();
      if (now - store.get('captchaAt', 0) < CONFIG.queue.captchaCooldownMs) {
        queueLog('Recent CAPTCHA: not redirecting again.');
        return true;
      }

      // The attempt counter was cleared only when seeing "Validated! Play on.", and
      // that screen navigates by itself as soon as you press it: the queue often does not
      // get to see it and the counter stayed at max. Then, on the next CAPTCHA
      // (another day, same tab) it refused to take the page to
      // /race -where it can only be solved- with nothing to solve in front.
      // It expires with time, like the other counters.
      const lastCaptchaAt = Number(store.get('captchaAt', 0)) || 0;
      let attempts = Number(store.get('captchaAttempts', 0)) || 0;
      if (attempts > 0 && now - lastCaptchaAt > CONFIG.queue.captchaAttemptsResetMs) {
        store.remove('captchaAttempts');
        store.remove('captchaAt');
        attempts = 0;
      }

      if (attempts >= CONFIG.queue.captchaMaxRedirects) {
        queueLog(`CAPTCHA: ${attempts} failed attempts. Leaving this to you.`);
        if (typeof notifyUser === 'function') {
          notifyUser('Nitro Wraith: CAPTCHA', 'The CAPTCHA is still there. Solve it on the race screen to keep racing.', 'captcha');
        }
        return true;
      }

      store.set('captchaAt', now);
      store.set('captchaAttempts', attempts + 1);
      noteFailure('captcha', `attempt ${attempts + 1}/${CONFIG.queue.captchaMaxRedirects} at /race`);
      queueLog(`CAPTCHA detected: going to /race (attempt ${attempts + 1}/${CONFIG.queue.captchaMaxRedirects}).`);
      navigate('/race');
      return true;
    }

    function handleRacePage() {
      // While the punishment lasts no race button is touched and the
      // mark is not cleared: a /race with the notice on top is not a good race.
      if (blockUntil() > Date.now()) {
        clearContinue();
        return;
      }

      // It counts only if the modal is visible: a hidden node with the validated text
      // sent to /garage and the queue returned to /race in a loop.
      const validated = [...document.querySelectorAll('.tc-i')]
        .find((el) => /validated!\s*play on/i.test(el.textContent || '') && isVisible(el));

      if (validated) {
        store.remove('captchaAttempts');
        store.remove('captchaAt');
        queueWhy('CAPTCHA validated; going back to the garage.');
        navigate('/garage');
        return;
      }

      // The typer is alive: it opens the next race, with its
      // breaks. Here it is only left to work.
      if (typerOwnsRaces()) {
        // The race exists: the last "Race Now" did work.
        // The race proves that "Race Now" does lead somewhere: the
        // counter goes back to zero without asking what it was worth.
        store.remove('raceNowBounces');
        store.remove('raceNowBounceAt');
        bounceNoted = false;
        // And the game files loaded: the warning budget goes back to
        // zero, so a stray failure two hours from now has the four
        // attempts again.
        if (store.get('assetFails', 0)) {
          store.remove('assetFails');
          store.remove('assetFailAt');
          assetWarned = false;
        }
        // And if the site had blocked the account, this race proves that the
        // punishment has passed: the next wait returns to the 15 min base.
        if (blockUntil()) {
          disk.remove(DQ_BLOCK_UNTIL);
          disk.remove(DQ_BLOCK_CHECKED_AT);
          disk.remove(DQ_BLOCK_STAGE);
        }
        bounceNoted = false;
        clearIdleTimer();
        clearContinue();
        return;
      }

      const button = findButton((label) => CONTINUE.has(label))
        || findButton((label) => /continue|race again|play again/.test(label));

      if (button && isArmed()) scheduleContinue(button);
      if (isArmed()) startIdleTimer();
    }

    function handleGaragePage() {
      if (!isArmed()) return;

      // With AFK farming it is also scheduled in the background; when off, the
      // timer would wake right when you return and open a race without hands.
      if (hiddenBlocked()) return;

      // DQ streak punishment in progress: opening another race only repeats the
      // notice and spends one more attempt than the site counts. The "Race Now"
      // already scheduled before the notice is also cancelled.
      if (blockUntil() > Date.now()) {
        clearRaceNow();
        return;
      }

      // Outside the hours window "Race Now" is not scheduled. The queue
      // heartbeat passes here again; when it opens, the race starts by itself.
      const hours = activeGate();
      if (hours) {
        clearRaceNow();
        if (!activeClosedNoted) {
          activeClosedNoted = true;
          queueWhy(`Active hours: races resume at ${hours.nextText}.`);
          queueLog(`Active hours closed (${hours.label}); «Race Now» waits until ${hours.nextText}.`);
        }
        scheduleActiveResume();
        return;
      }
      if (activeClosedNoted) {
        activeClosedNoted = false;
        queueLog('Active hours open; the queue resumes.');
      }

      // No race without an account read: the race frame refuses to type
      // without one, so the race would end in a disqualification. The read is
      // retried here and the queue waits for it.
      if (!hasAccountRead()) {
        clearRaceNow();
        maybeCalibrate();
        if (!accountWaitNoted) {
          accountWaitNoted = true;
          queueLog('Garage: waiting for the account read before opening a race.');
        }
        return;
      }
      if (accountWaitNoted) {
        accountWaitNoted = false;
        queueLog('Garage: account read ready; the queue resumes.');
      }

      // "Race Now" that returns to the garage without a race (dropped session, account without
      // access, server rejecting it): after N rounds it stops pressing instead
      // to reload the page in a loop.
      const bounces = raceNowBounces();
      // Once the counter expires, the next bounce warns again: otherwise the
      // notice was given once per page and then stopped silently.
      if (!bounces) bounceNoted = false;
      if (bounces >= CONFIG.queue.raceNowBounceMax) {
        clearRaceNow();
        setArmed(false);
        if (!bounceNoted) {
          bounceNoted = true;
          noteFailure('race now', `came back to the garage ${bounces} times without a race`);
          queueLog(`«Race Now» came back to the garage without a race ${bounces} times: stopping. Check the session, then press Alt+A.`);
          storeNotice('Race Now is not sticking (session?): the queue stopped.');
          beep('block');
          if (typeof notifyUser === 'function') {
            notifyUser('Nitro Wraith: queue stopped', 'Race Now came back to the garage without a race. Check the session, then press Alt+A.', 'queue-stopped');
          }
        }
        return;
      }

      // Typer gap in progress (normal break, DQ streak or guard): no
      // a race is opened until it ends. The typer resumes it by itself, but its
      // frame does not exist between races: the saved copy is read too or the
      // garage would open a race in the middle of a break (DQ for inactivity).
      const state = typerState();
      if (state && state.breakUntil > Date.now()) return;
      if (savedBreakUntil()) return;

      // "Race Now" is not pressed when landing in the garage: a person looks at the
      // screen for a moment before opening a race. The delay also covers the
      // return from the session notice, which reloads the app and left the chain
      // too instant.
      if (raceNowTimer) return;
      if (Date.now() < raceNowHoldUntil) return;
      if (Date.now() - (lastPress.raceNow || 0) < CONFIG.queue.raceNowCooldownMs) return;

      const button = findButton((label) => label === 'race now')
        || findButton((label) => label.includes('race now'));
      if (!button) return;

      // Another tab may claim the turn during the delay: the final click
      // validates it again inside the short action lock.
      const delay = humanDelay(CONFIG.queue.raceNowDelayMs);
      raceNowDelay = delay;
      raceNowAt = Date.now() + delay;
      raceNowTimer = later(async () => {
        const pressed = await runTabAction('race now', () => {
          if (!isArmed() || !button.isConnected) return false;
          if (hiddenBlocked()) return false;
          if (blockUntil() > Date.now()) return false;
          if (queuePress('raceNow', button)) {
            // It adds to the already expired counter: if the last bounce is old,
            // this one starts at one instead of carrying a streak that no longer applies.
            store.set('raceNowBounces', raceNowBounces() + 1);
            store.set('raceNowBounceAt', Date.now());
          }
          return true;
        });
        raceNowTimer = null;
        raceNowAt = 0;
        raceNowDelay = 0;
        if (!pressed) queueLog('Another tab has the turn; the race waits.');
      }, delay);

      queueLog(`Garage: «Race Now» in ${Math.round(delay / 1000)}s.`);
    }

    function clearRaceNow() {
      if (raceNowTimer) {
        clearLater(raceNowTimer);
        raceNowTimer = null;
      }
      raceNowAt = 0;
      raceNowDelay = 0;
    }

    // Cancelling from the panel does not turn the bot off: the queue stays armed (and with it
    // the Mystery Box), only this start is delayed. After the margin it offers
    // it again, so one extra click does not leave the garage mute forever.
    function cancelRaceNow() {
      if (!raceNowTimer) return false;

      clearRaceNow();
      raceNowHoldUntil = Date.now() + CONFIG.queue.raceNowCancelHoldMs;
      // Cancelling is your action: if it did not count as progress, the anti-stuck
      // watchdog could reload the page to unstick a bot that was already
      // you were controlling.
      noteProgress();
      queueLog(`Garage: «Race Now» cancelled; the bot stays armed and offers it again in ${Math.round(CONFIG.queue.raceNowCancelHoldMs / 1000)} s.`);
      return true;
    }

    /* ---- Mystery Box (daily garage reward) ---- */

    // The site hands out one box roughly every 21 hours. When the garage is on
    // screen the box is claimed by clicking the site's own button, exactly like a
    // person would; while the bot is busy racing (no garage to click) the same
    // endpoint the site calls is used instead, so a long session does not miss the
    // day. Everything is scheduled from localStorage, so a reload cannot spam it.
    const BOX_NEXT = 'ntQueue:boxNextAt';
    const BOX_LAST = 'ntQueue:boxLastAt';
    const BOX_TRY = BOX_STATE_TRY;
    // Time of the last failed attempt: a button the site left in the DOM
    // is not pressed again on the same page (it was an "already
    // checked" loop every 45 s), but it is on the next visit.
    const BOX_FAIL = BOX_STATE_FAIL;

    // Cash gifts while racing: the site only asks for pending gifts when the
    // profile mounts, so a long race session can leave a gift waiting. The same
    // endpoint is called here at most once per apiCheckMs.
    const GIFT_API_AT = 'ntQueue:giftApiAt';

    let boxTimer = null;
    let boxHandling = false;         // one handleMysteryBox() owns the current tick
    let boxTestHold = false;         // a claim probe owns the box; ticks stay out
    let boxApiInFlight = false;      // one API claim at a time, even across ticks
    let boxCountdownLogged = null;   // last implausible rewardCountdown already warned
    let giftApiInFlight = false;     // one cash gift API call at a time
    let giftApiNextMemory = 0;       // in-memory deadline when storage is blocked

    // One claim per line: date and reward, so the panel can say
    // how much dropped last time without opening the console.
    function boxRecord(text) {
      const entry = { at: Date.now(), text: String(text || 'reward received') };

      const saved = boxStore.get(BOX_STATE_LOG, []);
      const list = Array.isArray(saved) ? saved.filter((item) => item && item.at) : [];
      list.unshift(entry);
      boxStore.set(BOX_STATE_LOG, list.slice(0, 8));

      return entry;
    }

    // The reward is reported by the modal the site opens; it is read before closing it.
    // The box modal, not the first one on the page: another one may be open
    // (session notice, DQ) and reading its text would give a false reward.
    function boxModal() {
      // Same selectors as modalText: if the site migrates the modals to ARIA,
      // the session notice and the box cannot see different things.
      const seen = new Set();
      const list = [];
      for (const modal of document.querySelectorAll('.modal, [role="dialog"], [role="alertdialog"]')) {
        if (seen.has(modal)) continue;
        seen.add(modal);
        if (modal.closest('[hidden], [aria-hidden="true"]')) continue;
        // A closed modal can stay in the DOM (the garage reward
        // is born with display:none): it is not read or closed until it is visible.
        if (!isVisible(modal)) continue;
        const text = normalize(modal.innerText || modal.textContent);
        // An error, DQ or session modal is not the box: it used to be enough that
        // said "error" or "reward" and the wrong one was read (and closed).
        if (/(disqualif|logout warning|session will expire|currently in a race)/i.test(text)) continue;
        if (cashGiftModal(text)) continue;
        list.push({ modal, text });
      }
      // The live garage modal carries the `modal--mysterybox` theme, including
      // its loading card. Prefer it over a text match on another open card.
      const themed = list.find((item) => /modal--mysterybox/.test(String(item.modal.className || '')));
      if (themed) return themed.modal;
      for (const item of list) {
        if (/mystery|daily reward/i.test(item.text)) return item.modal;
        if (/reward/i.test(item.text) && /box|collect|checked/i.test(item.text)) return item.modal;
      }
      return null;
    }

    // Test hook (inert): lets you check that an error modal does not
    // confused with the box without opening a real box.
    window.__ntaDebug = window.__ntaDebug || {};
    window.__ntaDebug.rewardPopup = () => closeRewardPopup();
    window.__ntaDebug.achievementReward = () => closeAchievementReward();
    window.__ntaDebug.challengePopup = () => closeChallengePopup();
    window.__ntaDebug.eventCarModal = () => handleModal(modalText());
    window.__ntaDebug.cashGift = () => handleModal(modalText());
    window.__ntaDebug.cashGiftApi = () => claimGiftByApi();
    window.__ntaDebug.siteNotice = () => closeSiteNotice();
    window.__ntaDebug.boxModal = () => boxModal();
    window.__ntaDebug.boxRewardFromText = (text) => boxRewardFromText(text);
    window.__ntaDebug.boxCarName = (id, cars) => boxCarName(id, cars);
    window.__ntaDebug.boxStateText = () => boxStateText();
    window.__ntaDebug.boxWaitText = (ms) => boxWaitText(ms);
    // Two calls in the same task: the test for one claim, not two presses.
    // The test starts from a clean due state, so a leftover wait from the
    // automatic tick cannot hide the single-flight guard.
    window.__ntaDebug.claimBoxTwice = async () => {
      // An automatic tick may already own the guard when the probe starts. Wait
      // for it, then hold the automatic path so the two calls below are the only
      // ones that can claim. Without this the two calls both saw boxHandling and
      // returned true with zero presses.
      boxTestHold = true;
      const diag = [{ stage: 'start', timer: Boolean(boxTimer), handling: boxHandling, due: boxDue() }];
      try {
        for (let i = 0; i < 200 && (boxHandling || boxTimer); i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        boxStore.set(BOX_TRY, 0);
        boxStore.set(BOX_NEXT, 0);
        boxStore.set(BOX_FAIL, 0);
        setBoxForce(true);
        diag.push({ stage: 'ready', timer: Boolean(boxTimer), handling: boxHandling, due: boxDue() });
        const results = await Promise.all([handleMysteryBox(true), handleMysteryBox(true)]);
        diag.push({ stage: 'calls', timer: Boolean(boxTimer), handling: boxHandling, due: boxDue(), results });
        return { results, diag };
      } finally {
        // The scheduled press and its modal close run on boxTimer, which keeps
        // automatic ticks out. Release the hold once that work is done.
        setTimeout(() => { boxTestHold = false; }, 6000);
      }
    };
    // Read-only probe for the same test: it names the guard that said no.
    window.__ntaDebug.claimProbe = () => ({
      enabled: CONFIG.mysteryBox.enabled === true,
      online: onlineNow(),
      signed: signedIn(),
      locks: typingLocksAvailable(),
      due: boxDue(),
      timer: Boolean(boxTimer),
      handling: boxHandling,
      button: Boolean(boxButton()),
    });

    function boxRewardFromModal() {
      const modal = boxModal();
      const text = modal ? normalize(modal.innerText || modal.textContent) : '';
      return boxRewardFromText(text);
    }

    // localStorage on purpose, not the sessionStorage `store` above: the panel
    // lives inside the race frame and shares localStorage with this window.
    const boxStore = {
      get(key, fallback) {
        try {
          const raw = localStorage.getItem(key);
          return raw === null ? fallback : JSON.parse(raw);
        } catch {
          return fallback;
        }
      },
      set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
      },
    };

    function boxDue() {
      const now = Date.now();

      // The site profile rules: `rewardCountdown` is the time (epoch, in
      // seconds) when the box is ready again. If it is still missing, it is not
      // touched; if it has passed, the local estimate is not waited for.
      const profile = siteUser();
      const countdownRaw = Number(profile && profile.rewardCountdown);
      const site = countdownRaw > 0
        ? boxWaitFromNext(countdownRaw, CONFIG.mysteryBox.retryAfterMs, { pastMeansReady: true, epochOnly: true })
        : null;
      // An implausible value warns once per raw value, not on every heartbeat.
      if (site && site.bad && site.bad !== 'past' && boxCountdownLogged !== countdownRaw) {
        boxCountdownLogged = countdownRaw;
        queueLog(`Mystery Box: rewardCountdown ${site.bad} (${JSON.stringify(countdownRaw)}); ignoring it.`);
      }
      // It only blocks a plausible epoch: the `boxWaitFromNext` fallback is not
      // a real wait that should be repeated on every heartbeat.
      if (site && !site.bad && site.wait > 0) return false;
      if (now - (Number(boxStore.get(BOX_TRY, 0)) || 0) < CONFIG.mysteryBox.minGapMs) return false;

      // A manually requested claim (or the return to the garage already decided) skips the
      // local estimate, not what the site itself says: its countdown
      // `rewardCountdown` is always respected.
      if (boxForcePending()) return true;

      const next = Number(boxStore.get(BOX_NEXT, 0)) || 0;
      // An absurdly distant local date (an earlier version added the
      // epoch seconds to the clock) must not block the box forever.
      if (next > now && next <= now + CONFIG.mysteryBox.retryAfterMs + 3600000) return false;
      return true;
    }

    function boxSchedule(ms) {
      boxStore.set(BOX_NEXT, Date.now() + ms);
    }

    function giftApiDue() {
      const next = giftApiNext(boxStore.get(GIFT_API_AT, 0), giftApiNextMemory);
      return !next || Date.now() >= next;
    }

    function giftApiSchedule(ms) {
      const wait = Math.max(1000, Number(ms) || CONFIG.gifts.apiCheckMs);
      const next = Date.now() + wait;
      giftApiNextMemory = next;
      boxStore.set(GIFT_API_AT, next);
    }

    // One attempt = one console line + the object read by diagnosticReport
    // (field `box.attempt`). `next` is saved raw, as it came from the site.
    function boxAttempt(entry) {
      const at = Date.now();
      const scheduledAt = Number(entry.scheduledAt) || 0;
      const reward = entry.reward === true ? true : entry.reward === false ? false : null;
      const record = {
        at,
        via: entry.via || null,
        status: entry.status == null ? null : Number(entry.status),
        reward,
        next: entry.next === undefined ? null : entry.next,
        scheduledAt: scheduledAt || null,
        reason: entry.reason || null,
        detail: entry.detail || null,
      };

      const line = [
        `via=${record.via || 'n/a'}`,
        `status=${record.status == null ? 'n/a' : record.status}`,
        `reward=${reward == null ? 'n/a' : String(reward)}`,
        `next=${record.next == null ? 'n/a' : JSON.stringify(record.next)}`,
        `scheduled=${scheduledAt ? new Date(scheduledAt).toISOString() : 'n/a'}`,
        record.reason ? `reason=${record.reason}` : '',
        record.detail ? `detail=${record.detail}` : '',
      ].filter(Boolean).join(' · ');
      queueLog(`Mystery Box attempt: ${line}`);

      try { localStorage.setItem(BOX_STATE_DIAG, JSON.stringify(record)); } catch { /* storage blocked */ }
      return record;
    }




    // The box can be claimed even if the queue is not armed: it is the daily
    // garage reward, not a race, and it writes nothing. `requireArmed`
    // demands it again if enabled in CONFIG.
    function claimBoxByClick(button) {
      claimTrace('click begin', Boolean(boxTimer), boxApiInFlight);
      // The panel button calls here directly: if the queue already has an
      // attempt running, the second timer would step on the first.
      if (boxTimer || boxApiInFlight) {
        claimTrace('skip click: claim already running');
        return;
      }

      // The same node can reach this path twice (a panel press and a queue
      // tick). The stamp keeps the side effect to one press per node while the
      // card stays in the DOM. It is a plain expando, not site markup.
      const pressedAt = Number(button.__ntaPressAt) || 0;
      if (pressedAt && Date.now() - pressedAt < CONFIG.mysteryBox.minGapMs) {
        claimTrace('skip click: same button pressed recently');
        return;
      }
      const delay = humanDelay(CONFIG.mysteryBox.delayMs);
      claimTrace('click scheduled', button && button.textContent ? normalize(button.textContent) : 'button');

      boxTimer = later(async () => {
        const pressed = await runTabAction('mystery box', () => {
          // The claim was approved before the human delay. Calling boxDue()
          // again here always failed: the caller saves BOX_TRY just before
          // scheduling, so the 45 s gap blocked the only press.
          if (!button.isConnected) {
            const wait = CONFIG.mysteryBox.retryAfterErrorMs;
            boxSchedule(wait);
            boxStore.set(BOX_FAIL, Date.now());
            setBoxForce(false);
            boxAttempt({
              via: 'click', status: null, reward: null, next: null,
              scheduledAt: Date.now() + wait,
              reason: 'markup: claim button disappeared before pressing',
            });
            return false;
          }
          boxStore.set(BOX_TRY, Date.now());
          button.__ntaPressAt = Date.now();
          claimTrace('press click', button.textContent ? normalize(button.textContent) : 'button');
          dispatchClick(button);
          return true;
        });
        boxTimer = null;
        if (!pressed) return;

        // The site answers with a reward modal: it is read and closed the way a
        // player would, a moment later, so the queue can go back to racing.
        const closeDelay = humanDelay(CONFIG.mysteryBox.closeDelayMs);
        const finish = (triesLeft) => {
          boxTimer = null;
          const modal = boxModal();
          const text = modal ? normalize(modal.innerText || modal.textContent) : '';

          if (!modal) {
            const wait = CONFIG.mysteryBox.retryAfterErrorMs;
            boxSchedule(wait);
            boxStore.set(BOX_FAIL, Date.now());
            setBoxForce(false);
            boxAttempt({
              via: 'click', status: null, reward: null, next: null,
              scheduledAt: Date.now() + wait,
              reason: 'modal: none after clicking Claim Now!',
            });
            storeNotice('Mystery Box: no answer from the site; trying later.');
            return;
          }

          // The live modal opens in a loading state before the reward paints.
          // Wait for the reward instead of counting the loading card as a claim.
          if (boxModalLoading(text)) {
            if (triesLeft > 0) {
              boxTimer = later(() => finish(triesLeft - 1), 900);
              return;
            }
            const wait = CONFIG.mysteryBox.retryAfterErrorMs;
            boxSchedule(wait);
            boxStore.set(BOX_FAIL, Date.now());
            setBoxForce(false);
            boxAttempt({
              via: 'click', status: null, reward: null, next: null,
              scheduledAt: Date.now() + wait,
              reason: 'modal: reward still loading',
            });
            storeNotice('Mystery Box: the reward is still loading; trying later.');
            return;
          }

          const close = boxCloseModal(modal);

          // The site answers with an error modal if the box was no longer there:
          // then it is neither counted nor blocked for 21 h.
          if (/already checked|there was an error|problem claiming|try again/i.test(text)) {
            if (close) dispatchClick(close);
            boxStore.set(BOX_FAIL, Date.now());
            setBoxVisit(false);
            setBoxForce(false);
            const wait = CONFIG.mysteryBox.retryAfterErrorMs;
            boxSchedule(wait);
            boxAttempt({
              via: 'click', status: null, reward: false, next: null,
              scheduledAt: Date.now() + wait,
              reason: `modal: ${text.slice(0, 90) || 'error'}`,
            });
            storeNotice('Mystery Box: not claimed this time.');
            return;
          }

          const reward = boxRewardFromModal();
          if (close) dispatchClick(close);

          // The site updates its own `rewardCountdown` when claiming; it is read
          // without cache to schedule with its data, not with an estimate.
          const profile = siteUser(0);
          const rawNext = Number(profile && profile.rewardCountdown) || 0;
          const next = rawNext > 0
            ? boxWaitFromNext(rawNext, CONFIG.mysteryBox.retryAfterMs, { epochOnly: true })
            : { wait: CONFIG.mysteryBox.retryAfterMs, raw: null, bad: 'missing' };

          boxStore.set(BOX_LAST, Date.now());
          boxStore.set(BOX_FAIL, 0);
          boxStore.set(BOX_STATE_READY, 0);
          setBoxVisit(false);
          setBoxForce(false);
          boxSchedule(next.wait);
          todayBump({ boxes: 1 });
          const entry = boxRecord(reward || 'claimed');
          claimTrace('click claimed', entry.text);
          boxAttempt({
            via: 'click', status: null, reward: true,
            next: rawNext || null,
            scheduledAt: Date.now() + next.wait,
            reason: next.bad ? `rewardCountdown ${next.bad}; fallback` : null,
            detail: entry.text,
          });
          storeNotice(`Mystery Box: ${entry.text}.`);
        };
        boxTimer = later(() => finish(8), closeDelay);
      }, delay);
    }

    // The site's own call: GET /api/v2/rewards/daily. The site adds the bearer
    // token and x-uid only when `player_token` exists; without it the session
    // still travels in cookies (ClassLink/SSO), so the request is made anyway.
    async function claimBoxByApi(origin = '') {
      if (boxApiInFlight) {
        claimTrace('skip api: request already in flight');
        return false;
      }
      boxApiInFlight = true;
      const token = readToken();
      const note = origin ? `${origin}; ` : '';
      const headers = {
        accept: 'application/json, text/plain, */*',
        'content-type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        const claims = jwtClaims(token);
        if (claims && claims.sub) headers['x-uid'] = String(claims.sub);
      }

      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;

      claimTrace('api start', origin || 'auto');
      try {
        const response = await fetch('/api/v2/rewards/daily', {
          method: 'GET', credentials: 'include', headers,
          signal: controller ? controller.signal : undefined,
        });
        const status = response.status;
        if (response.ok) {
          let body = null;
          try { body = await response.json(); } catch { /* 200 without a body */ }

          // The site resolves `data` (or `results`) and requires `reward: true` to
          // accept it; a 200 without a reward means "not yet".
          const data = (body && (body.data || body.results)) || body || null;
          const rawNext = data && data.next !== undefined
            ? data.next
            : (body ? body.next : null);

          if (!data || data.reward !== true) {
            const wait = CONFIG.mysteryBox.readyCheckMs;
            boxSchedule(wait);
            boxStore.set(BOX_FAIL, Date.now());
            boxAttempt({
              via: 'api', status, reward: false, next: rawNext,
              scheduledAt: Date.now() + wait,
              reason: `${note}HTTP ${status} without reward:true`,
            });
            // The visit already happened: the API answered, even if there was no reward.
            // If the mark stays set, the typer holds "Race Again" and the
            // queue returns to the garage after EVERY race for 15 min for a
            // a box that is not there.
            setBoxVisit(false);
            return false;
          }

          boxStore.set(BOX_LAST, Date.now());
          boxStore.set(BOX_FAIL, 0);
          boxStore.set(BOX_STATE_READY, 0);
          setBoxVisit(false);
          setBoxForce(false);
          const next = boxWaitFromNext(rawNext, CONFIG.mysteryBox.retryAfterMs);
          boxSchedule(next.wait);
          todayBump({ boxes: 1 });
          const entry = boxRecord(boxRewardText(data, boxCarName(data && data.value, bootstrapValue('CARS') || [])));
          claimTrace('api claimed', entry.text);
          boxAttempt({
            via: 'api', status, reward: true, next: rawNext,
            scheduledAt: Date.now() + next.wait,
            reason: [note.trim(), next.bad ? `next ${next.bad}; fallback` : ''].filter(Boolean).join(' ') || null,
            detail: entry.text,
          });
          storeNotice(`Mystery Box claimed (${entry.text}).`);
          return true;
        }

        // 429 means the site is holding the box back; anything else (403 with a
        // stale token, 5xx...) is worth one more attempt later, never a loop.
        if (status === 429) {
          const wait = CONFIG.mysteryBox.retryAfterMs + 10800000;
          boxSchedule(wait);
          boxAttempt({
            via: 'api', status, reward: null, next: null,
            scheduledAt: Date.now() + wait,
            reason: `${note}HTTP 429`,
          });
        } else {
          const wait = CONFIG.mysteryBox.retryAfterErrorMs;
          boxSchedule(wait);
          boxStore.set(BOX_FAIL, Date.now());
          const cookieNote = !token && (status === 401 || status === 403)
            ? 'no player_token and cookie session refused; '
            : '';
          boxAttempt({
            via: 'api', status, reward: null, next: null,
            scheduledAt: Date.now() + wait,
            reason: `${note}${cookieNote}HTTP ${status}`,
          });
        }
        // Same as above: the attempt was settled and there is no need to keep
        // holding the race start for a visit that already happened.
        setBoxVisit(false);
        return false;
      } catch (error) {
        const wait = CONFIG.mysteryBox.retryAfterErrorMs;
        boxSchedule(wait);
        boxStore.set(BOX_FAIL, Date.now());
        boxAttempt({
          via: 'api', status: null, reward: null, next: null,
          scheduledAt: Date.now() + wait,
          reason: `${note}network: ${error && error.message ? error.message : 'unknown'}`,
        });
        setBoxVisit(false);
        return false;
      } finally {
        boxApiInFlight = false;
        if (timer) clearTimeout(timer);
      }
    }

    // @returns {boolean} true while the box is being handled, so the queue does
    // not press "Race Now" in the same breath.
    async function handleMysteryBox(testCall = false) {
      if (boxTestHold && !testCall) {
        claimTrace('skip: claim probe holds the box');
        return false;
      }
      // Two queue ticks or the garage paint can arrive in the same task. The
      // old guard only saw the click timer, which is created after an await:
      // both callers got through and the site received two claim presses.
      if (boxTimer || boxHandling) {
        claimTrace('skip: claim handler already running');
        return true;
      }
      boxHandling = true;
      try {
        return await handleMysteryBoxOnce();
      } finally {
        boxHandling = false;
      }
    }

    async function handleMysteryBoxOnce() {
      claimTrace('start', location.pathname, Boolean(boxTimer), boxDue());
      if (!CONFIG.mysteryBox.enabled) return false;
      // Without network the attempt only spends the button and leaves an artificial wait.
      if (!onlineNow()) return false;
      // Explicit switch: by default the box is claimed even if the bot is not
      // armed; with requireArmed = true it demands an armed queue again.
      if (CONFIG.mysteryBox.requireArmed && !isArmed()) return false;
      // On /login there is no useful session: asking for the reward only spends an attempt.
      if (location.pathname === '/login' || location.pathname.startsWith('/login/')) return false;
      // Guest: the API would answer 401 and the garage button does not exist.
      if (!signedIn()) return false;
      if (boxTimer) return true;

      // The site button rules over the local estimate: a failed attempt
      // left 30 min (or 21 h) of waiting with the box right there. But the button
      // may stay in the DOM for a moment after claiming, so this
      // path respects the same minimum rest as the rest.
      let button = boxButton();
      claimTrace('button?', Boolean(button));
      // The garage card appears before its gold button on a slow page. Wait
      // once for the real node instead of giving up and coming back in 10 min.
      if (!button && document.querySelector('.mysteryBox.is-here') && !boxTimer) {
        button = await waitForBoxButton(1800);
      }
      if (button) {
        const now = Date.now();
        const lastTry = Number(boxStore.get(BOX_TRY, 0)) || 0;
        const lastClaim = Number(boxStore.get(BOX_LAST, 0)) || 0;
        if (now - Math.max(lastTry, lastClaim) < CONFIG.mysteryBox.minGapMs) return false;
        // A card that survives the claim (the site takes time to
        // repaint it) is not a new box: without this it was pressed again at
        // 45 s and the site answered "already checked" all day.
        if (lastClaim && now - lastClaim < CONFIG.mysteryBox.claimSettleMs) return false;
        // A failed attempt has a site answer, but it must not block the page
        // forever: after the retry window the queue tries again, and the panel
        // button forces an attempt at any time. The old check compared the
        // failure with PAGE_AT, so one bad press needed a reload.
        const lastFail = Number(boxStore.get(BOX_FAIL, 0)) || 0;
        if (boxFailHolds(lastFail, now, CONFIG.mysteryBox.retryAfterErrorMs)
          && !boxForcePending()) return false;

        const acted = await runTabAction('mystery box', () => {
          claimTrace('action', boxDue());
          if (!boxDue()) return false;
          boxStore.set(BOX_TRY, now);
          setBoxVisit(false);
          setBoxForce(false);
          claimBoxByClick(button);
          return true;
        });
        claimTrace('action result', acted);
        return acted;
      }

      const state = typerState();
      // Only a fresh state counts: the results screen becomes the
      // next race as soon as the typer presses, and navigating mid-
      // countdown would be a free DQ.
      const fresh = Boolean(state) && Date.now() - (Number(state.at) || 0) < 2000;
      const racing = Boolean(fresh && !state.stopped && state.typing);
      const results = Boolean(fresh && !state.stopped && !state.typing && state.chars > 0);
      const onGarage = location.pathname === '/garage' || location.pathname.startsWith('/garage/');
      const wantGarage = boxVisitPending() || boxDue();

      // Live race: the only path that does not abandon the race is the API. The
      // return mark is also left, because the real button is in the garage.
      if (racing) {
        if (!boxDue()) return false;
        return runTabAction('mystery box', () => {
          if (!boxDue()) return false;
          setBoxVisit(true);
          boxStore.set(BOX_TRY, Date.now());
          if (CONFIG.mysteryBox.apiFallback) claimBoxByApi();
          return true;
        });
      }

      // Outside the race the box is claimed where the site puts it: the
      // garage. If the bot is on the home page (or in the results, which will open
      // another race), it goes there, instead of waiting for the API to agree.
      if (wantGarage && !onGarage && (results || !state)) {
        return runTabAction('mystery box', () => {
          if (!boxDue()) return false;
          setBoxForce(true);
          setBoxVisit(true);
          queueWhy('Mystery Box is ready: going to the garage to claim it.');
          navigate('/garage');
          return true;
        });
      }

      // A live race without results (the bot is stopped halfway) is not
      // abandoned for the box: navigating there would be a free disqualification.
      if (state && !results) return false;

      if (!boxDue()) {
        setBoxForce(false);
        return false;
      }

      // Garage on screen with the box still on cooldown: read its banner and come
      // back later instead of hammering the page. The site just said no
      // yet, so a manual claim has nothing to press either.
      if (document.querySelector('.mysteryBox')) {
        const banner = boxBanner();
        boxSchedule(CONFIG.mysteryBox.readyCheckMs);
        setBoxVisit(false);
        setBoxForce(false);
        queueLog(`Mystery Box: not ready yet${banner ? ` (${banner})` : ''}.`);
        return false;
      }

      return runTabAction('mystery box', () => {
        if (!boxDue()) return false;
        boxStore.set(BOX_TRY, Date.now());

        // Box marked ready but with no recognizable button (new markup):
        // the site API is still a valid path so the reward is not lost.
        if (document.querySelector('.mysteryBox.is-here')) {
          if (CONFIG.mysteryBox.apiFallback) {
            claimBoxByApi('markup: claim button not recognized');
          } else {
            const wait = CONFIG.mysteryBox.readyCheckMs;
            boxSchedule(wait);
            boxAttempt({
              via: 'click', status: null, reward: null, next: null,
              scheduledAt: Date.now() + wait,
              reason: 'markup: claim button not recognized',
            });
          }
          return true;
        }

        // Request launched: it is taken as done for this same heartbeat
        // so it does not also open a race with the reward in the air (the next
        // one, with the attempt recorded, lets the garage through).
        if (CONFIG.mysteryBox.apiFallback) {
          claimBoxByApi();
          return true;
        }
        return false;
      });
    }

    /* ---- garage panel ---- */

    // The typer lives inside the race iframe, so in the garage (where
    // the Mystery Box is) there was no panel and no way to know if the
    // queue was alive: the box seemed to never be claimed. This small panel
    // lives in the top window, only on the home page and the garage, and gives the basics:
    // state, box state and the two buttons used here.
    const QPANEL_ID = 'nt-queue-panel';

    let qpanel = null;
    let garageAutoDone = false;




    function boxStateText() {
      if (!CONFIG.mysteryBox.enabled) return 'off in settings';
      if (boxTimer) return 'claiming…';

      const now = Date.now();
      const next = Number(boxStore.get(BOX_NEXT, 0)) || 0;
      const last = Number(boxStore.get(BOX_LAST, 0)) || 0;
      const fail = Number(boxStore.get(BOX_FAIL, 0)) || 0;

      // What just happened rules over a card the site has not yet
      // repainted.
      if (last && now - last < CONFIG.mysteryBox.claimSettleMs) return 'claimed just now';
      // A failure on this page has its own wait; it is not disguised as ready.
      if (fail > 0 && fail >= PAGE_AT && now - fail < CONFIG.mysteryBox.retryAfterErrorMs) {
        return `retry in ${boxWaitText(CONFIG.mysteryBox.retryAfterErrorMs - (now - fail))}`;
      }

      // The visible card is the garage truth: if it says "Claim Now!", the
      // box is ready even if `rewardCountdown` or `boxNextAt` are old.
      if (boxButton()) return 'ready now';

      // Without a card, the site epoch is the best countdown; the local
      // fallback is labeled "check" so it is not confused with the real box.
      const profile = siteUser();
      const countdownRaw = Number(profile && profile.rewardCountdown);
      const site = countdownRaw > 0
        ? boxWaitFromNext(countdownRaw, CONFIG.mysteryBox.retryAfterMs, { pastMeansReady: true, epochOnly: true })
        : null;
      const siteWait = site && !site.bad ? site.wait : 0;
      if (siteWait > 0) return `in ${boxWaitText(siteWait)}`;
      if (site && !site.bad) return 'ready now';
      // An absurd local date (earlier version) is not painted as a century.
      if (next > now && next <= now + CONFIG.mysteryBox.retryAfterMs + 3600000) {
        return `check in ${boxWaitText(next - now)}`;
      }
      if (last) return `claimed ${boxWaitText(now - last)} ago`;
      if (document.querySelector('.mysteryBox')) return 'not ready yet';
      return 'waiting for the garage';
    }

    function raceNowText() {
      // The countdown is the answer to "why did a race open
      // suddenly": the exact second is visible and can be cancelled without touching MODE.
      if (raceNowTimer) {
        const left = Math.max(0, Math.ceil((raceNowAt - Date.now()) / 1000));
        return left > 0 ? `in ${left} s` : 'pressing…';
      }
      if (Date.now() < raceNowHoldUntil) {
        return `cancelled · ${Math.max(1, Math.ceil((raceNowHoldUntil - Date.now()) / 1000))} s`;
      }
      if (!isArmed()) return 'waiting';
      if (findButton((label) => label.includes('race now'))) return 'ready';
      return '—';
    }

    // It can be dragged (and double click returns it to its corner): the garage has
    // its own chat and its advertising at the bottom right.
    const QPANEL_POS = 'ntQueue:garagePanelPos';
    const QPANEL_SIZE = 'ntQueue:garagePanelSize';

    function placeQPanel(left, top) {
      const width = qpanel.host.offsetWidth || 292;
      const height = qpanel.host.offsetHeight || 70;
      const maxLeft = Math.max(8, innerWidth - width - 8);
      const maxTop = Math.max(8, innerHeight - height - 8);
      qpanel.host.style.left = `${clamp(left, 8, maxLeft)}px`;
      qpanel.host.style.top = `${clamp(top, 8, maxTop)}px`;
      qpanel.host.style.right = 'auto';
      qpanel.host.style.bottom = 'auto';
    }

    function restoreQPanel() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(QPANEL_POS) || 'null'); } catch { saved = null; }
      if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        placeQPanel(saved.left, saved.top);
      }
    }

    function saveQPanelPos() {
      try {
        localStorage.setItem(QPANEL_POS, JSON.stringify({
          left: Math.round(parseFloat(qpanel.host.style.left) || 0),
          top: Math.round(parseFloat(qpanel.host.style.top) || 0),
        }));
      } catch { /* storage blocked */ }
    }

    function resetQPanelPos() {
      try { localStorage.removeItem(QPANEL_POS); } catch { /* blocked */ }
      qpanel.host.style.left = 'auto';
      qpanel.host.style.top = 'auto';
      qpanel.host.style.right = '16px';
      qpanel.host.style.bottom = '16px';
    }

    // Garage size: it is saved, clipped to the viewport and double click on
    // the handle returns to automatic size. The clamp is the same as the panel
    // race panel (panelSizeClamp in 85).
    function applyQPanelSize(size) {
      const panel = qpanel.panel || (qpanel.host && qpanel.host.shadowRoot
        && qpanel.host.shadowRoot.querySelector('.p'));
      if (!panel) return;
      panel.style.width = size ? `${size.width}px` : '';
      panel.style.height = size ? `${size.height}px` : '';
    }

    function savedQPanelSize() {
      let raw = null;
      try { raw = localStorage.getItem(QPANEL_SIZE); } catch { raw = null; }
      const saved = panelSizeParse(raw);
      return saved ? panelSizeClamp(saved.width, saved.height, innerWidth, innerHeight) : null;
    }

    function restoreQPanelSize() {
      applyQPanelSize(savedQPanelSize());
    }

    function saveQPanelSize() {
      const panel = qpanel.panel || (qpanel.host && qpanel.host.shadowRoot
        && qpanel.host.shadowRoot.querySelector('.p'));
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const size = panelSizeClamp(rect.width, rect.height, innerWidth, innerHeight);
      applyQPanelSize(size);
      try { localStorage.setItem(QPANEL_SIZE, JSON.stringify(size)); } catch { /* blocked */ }
    }

    function resetQPanelSize() {
      try { localStorage.removeItem(QPANEL_SIZE); } catch { /* blocked */ }
      applyQPanelSize(null);
    }

    function dragQPanelResize(grip) {
      bindPanelResize(grip, {
        panel: () => qpanel.panel || (qpanel.host && qpanel.host.shadowRoot
          && qpanel.host.shadowRoot.querySelector('.p')),
        apply: applyQPanelSize,
        save: saveQPanelSize,
        reset: resetQPanelSize,
      });
    }

    let qpanelReclampBound = false;

    function scheduleQPanelReclamp() {
      if (!qpanel.host) return;
      restoreQPanelSize();
      restoreQPanel();
    }

    function dragQPanel(handle) {
      let dragging = false;
      let offsetX = 0;
      let offsetY = 0;

      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || (event.target.closest && event.target.closest('button'))) return;

        const rect = qpanel.host.getBoundingClientRect();
        dragging = true;
        offsetX = event.clientX - rect.left;
        offsetY = event.clientY - rect.top;
        placeQPanel(rect.left, rect.top);
        try { handle.setPointerCapture?.(event.pointerId); } catch { /* synthetic pointer */ }
        handle.style.cursor = 'grabbing';
        event.preventDefault();
      });

      handle.addEventListener('pointermove', (event) => {
        if (!dragging) return;
        placeQPanel(event.clientX - offsetX, event.clientY - offsetY);
      });

      const stop = () => {
        if (!dragging) return;
        dragging = false;
        handle.style.cursor = 'grab';
        saveQPanelPos();
      };

      handle.addEventListener('pointerup', stop);
      handle.addEventListener('pointercancel', stop);

      handle.addEventListener('dblclick', resetQPanelPos);

      // The header is also a keyboard control, like the race
      // panel header: arrows move 8 px, Shift 24 and Home returns the panel to its
      // corner. placeQPanel clips and saveQPanelPos persists, so pointer
      // and keyboard cannot end in two different positions.
      handle.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
        if (event.target !== handle && event.target.closest
          && event.target.closest('button, input, select, textarea, a')) return;
        event.preventDefault();
        if (event.key === 'Home') {
          resetQPanelPos();
          return;
        }
        const step = event.shiftKey ? 24 : 8;
        let left = parseFloat(qpanel.host.style.left);
        let top = parseFloat(qpanel.host.style.top);
        if (!Number.isFinite(left) || !Number.isFinite(top)) {
          const rect = qpanel.host.getBoundingClientRect();
          left = rect.left;
          top = rect.top;
        }
        if (event.key === 'ArrowLeft') left -= step;
        else if (event.key === 'ArrowRight') left += step;
        else if (event.key === 'ArrowUp') top -= step;
        else top += step;
        placeQPanel(left, top);
        saveQPanelPos();
      });
    }

    // Collapsing is not hiding the panel: the header, the LED and the AUTO chip
    // stay visible; only the rows and buttons go away. The state travels to
    // localStorage so the garage does not reopen fully on every visit.
    function applyGarageFold(folded, options = {}) {
      const next = Boolean(folded);
      if (options.persist !== false) disk.set(KEYS.garageFolded, next ? '1' : '0');
      if (!qpanel) return next;

      qpanel.panel.dataset.fold = next ? '1' : '0';
      qpanel.fold.textContent = next ? '+' : '−';
      qpanel.fold.setAttribute('aria-expanded', next ? 'false' : 'true');
      qpanel.fold.setAttribute('aria-label', next ? 'Unfold the garage panel' : 'Fold the garage panel');
      qpanel.fold.title = next ? 'Unfold the garage panel (Alt+G)' : 'Fold the garage panel (Alt+G)';
      return next;
    }

    function toggleGarageFold() {
      if (!qpanel) return false;
      applyGarageFold(qpanel.panel.dataset.fold !== '1');
      return true;
    }

    // Simple shows the context, today's numbers and the main buttons. Advanced
    // opens every row, the reason line and the Copy tool. The choice is shared
    // with the race panel through the same saved key.
    function applyGarageUiMode(mode, options = {}) {
      const next = mode === 'advanced' ? 'advanced' : 'simple';
      if (options.persist !== false) disk.set(KEYS.uiMode, next);
      if (!qpanel) return next;
      if (qpanel.panel.dataset.ui !== next) qpanel.panel.dataset.ui = next;
      if (qpanel.uiMode) {
        qpanel.uiMode.textContent = next;
        qpanel.uiMode.setAttribute('aria-pressed', next === 'advanced' ? 'true' : 'false');
        const title = next === 'advanced'
          ? 'Advanced: every row, the reason line and the Copy tool. Click for Simple.'
          : "Simple: queue status, today's numbers and the main buttons. Click for Advanced.";
        if (qpanel.uiMode.title !== title) qpanel.uiMode.title = title;
        const label = next === 'advanced' ? 'Switch to Simple mode' : 'Switch to Advanced mode';
        if (qpanel.uiMode.getAttribute('aria-label') !== label) {
          qpanel.uiMode.setAttribute('aria-label', label);
        }
      }
      return next;
    }

    function cycleGarageUiMode() {
      const next = qpanel && qpanel.panel.dataset.ui === 'advanced' ? 'simple' : 'advanced';
      applyGarageUiMode(next);
      paintGaragePanel();
    }

    function buildGaragePanel() {
      registerThemeProperties();
      installDock();
      const host = document.createElement('div');
      host.id = QPANEL_ID;
      host.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483000;';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = garagePanelHtml(panelTheme);
      document.body.appendChild(host);

      garageUpdateNode = root.querySelector('[data-f="update"]');
      garageCompactUpdateNode = root.querySelector('[data-f="updateCompact"]');
      const refs = {
        host,
        head: root.querySelector('.h'),
        grip: root.querySelector('[data-f="grip"]'),
        panel: root.querySelector('.p'),
        acts: root.querySelector('.acts'),
        heroWpm: root.querySelector('[data-f="heroWpm"]'),
        heroWpmNote: root.querySelector('[data-f="heroWpmNote"]'),
        heroRaces: root.querySelector('[data-f="heroRaces"]'),
        heroRacesNote: root.querySelector('[data-f="heroRacesNote"]'),
        context: root.querySelector('.garage-context'),
        contextTitle: root.querySelector('[data-f="contextTitle"]'),
        contextDetail: root.querySelector('[data-f="contextDetail"]'),
        contextPill: root.querySelector('[data-f="contextPill"]'),
        uiMode: root.querySelector('[data-f="uiMode"]'),
        mode: root.querySelector('.mode'),
        sub: root.querySelector('[data-f="sub"]'),
        socialFriendsRow: root.querySelector('[data-f="socialFriendsRow"]'),
        socialFriends: root.querySelector('[data-f="socialFriends"]'),
        socialOnlineRow: root.querySelector('[data-f="socialOnlineRow"]'),
        socialOnline: root.querySelector('[data-f="socialOnline"]'),
        socialRequestsRow: root.querySelector('[data-f="socialRequestsRow"]'),
        socialRequests: root.querySelector('[data-f="socialRequests"]'),
        socialTeamRow: root.querySelector('[data-f="socialTeamRow"]'),
        socialTeam: root.querySelector('[data-f="socialTeam"]'),
        socialUpdatedRow: root.querySelector('[data-f="socialUpdatedRow"]'),
        socialUpdated: root.querySelector('[data-f="socialUpdated"]'),
        state: root.querySelector('[data-f="state"]'),
        setupRow: root.querySelector('[data-f="setupRow"]'),
        setupScore: root.querySelector('[data-f="setupScore"]'),
        afkRow: root.querySelector('[data-f="afkRow"]'),
        afk: root.querySelector('[data-f="afk"]'),
        keepAliveRow: root.querySelector('[data-f="keepAliveRow"]'),
        keepAlive: root.querySelector('[data-f="keepAlive"]'),
        paceRow: root.querySelector('[data-f="paceRow"]'),
        pace: root.querySelector('[data-f="pace"]'),
        retryRow: root.querySelector('[data-f="retryRow"]'),
        loginRetry: root.querySelector('[data-f="loginRetry"]'),
        login: root.querySelector('[data-f="login"]'),
        box: root.querySelector('[data-f="box"]'),
        boxRow: root.querySelector('[data-f="boxRow"]'),
        session: root.querySelector('[data-f="session"]'),
        challengeRow: root.querySelector('[data-f="challengeRow"]'),
        challenges: root.querySelector('[data-f="challenges"]'),
        nextRow: root.querySelector('[data-f="nextRow"]'),
        next: root.querySelector('[data-f="next"]'),
        theme: root.querySelector('[data-f="theme"]'),
        preset: root.querySelector('[data-f="preset"]'),
        presets: root.querySelector('[data-f="presets"]'),
        fold: root.querySelector('[data-f="fold"]'),
        renewedRow: root.querySelector('[data-f="renewedRow"]'),
        renewed: root.querySelector('[data-f="renewed"]'),
        waitRow: root.querySelector('[data-f="waitRow"]'),
        wait: root.querySelector('[data-f="wait"]'),
        stopRow: root.querySelector('[data-f="stopRow"]'),
        stopLabel: root.querySelector('[data-f="stopLabel"]'),
        lastStop: root.querySelector('[data-f="lastStop"]'),
        stopHistoryRow: root.querySelector('[data-f="stopHistoryRow"]'),
        stopHistory: root.querySelector('[data-f="stopHistory"]'),
        raceRow: root.querySelector('[data-f="raceRow"]'),
        race: root.querySelector('[data-f="race"]'),
        dayRow: root.querySelector('[data-f="dayRow"]'),
        dayRaces: root.querySelector('[data-f="dayRaces"]'),
        goalRow: root.querySelector('[data-f="goalRow"]'),
        goal: root.querySelector('[data-f="goal"]'),
        budgetRow: root.querySelector('[data-f="budgetRow"]'),
        dayBudget: root.querySelector('[data-f="dayBudget"]'),
        boxesRow: root.querySelector('[data-f="boxesRow"]'),
        dayBoxes: root.querySelector('[data-f="dayBoxes"]'),
        alertsRow: root.querySelector('[data-f="alertsRow"]'),
        dayAlerts: root.querySelector('[data-f="dayAlerts"]'),
        seasonRow: root.querySelector('[data-f="seasonRow"]'),
        seasonAlert: root.querySelector('[data-f="seasonAlert"]'),
        leagueRow: root.querySelector('[data-f="leagueRow"]'),
        league: root.querySelector('[data-f="league"]'),
        whyRow: root.querySelector('[data-f="whyRow"]'),
        why: root.querySelector('[data-f="why"]'),
        boxBtn: root.querySelector('[data-act="box"]'),
        raceBtn: root.querySelector('[data-act="race"]'),
        afkBtn: root.querySelector('[data-act="afk"]'),
        stopBtn: root.querySelector('[data-act="stop"]'),
        resumeBtn: root.querySelector('[data-act="resume"]'),
        retryBtn: root.querySelector('[data-act="retry"]'),
        diagBtn: root.querySelector('[data-act="diag"]'),
        update: garageUpdateNode,
        updateCompact: garageCompactUpdateNode,
      };

      // Theme cycle from the garage: the large selector lives in the race
      // iframe, but going back there only to change the skin makes no sense.
      // setTheme saves the choice and the storage event carries it to the other panel.
      refs.theme.addEventListener('click', (event) => {
        event.stopPropagation();
        cycleTheme();
      });

      if (refs.preset) {
        refs.preset.addEventListener('click', (event) => {
          event.stopPropagation();
          cyclePreset();
          paintGaragePanel();
        });
      }
      if (refs.presets) {
        refs.presets.addEventListener('click', (event) => {
          const button = event.target && event.target.closest ? event.target.closest('[data-preset]') : null;
          if (!button) return;
          event.stopPropagation();
          applyPreset(button.dataset.preset);
          paintGaragePanel();
        });
      }

      if (refs.uiMode) {
        refs.uiMode.addEventListener('click', (event) => {
          event.stopPropagation();
          cycleGarageUiMode();
        });
      }

      refs.update.addEventListener('click', (event) => {
        event.stopPropagation();
        openUpdateDownload();
      });
      refs.updateCompact.addEventListener('click', (event) => {
        event.stopPropagation();
        openUpdateDownload();
      });

    // The daily goal is its own row: one click moves to the next step
    // (off, 5, 10, 15, 20, 25, off) and saves it, so it turns on without
    // open the console.
    refs.goal.addEventListener('click', (event) => {
      event.preventDefault();
      if (event.shiftKey) {
        const stop = goalStopWrite(!goalStopValue());
        queueWhy(stop
          ? "Goal stop on: the queue stops when today's goal is reached."
          : 'Goal stop off.');
        paintGaragePanel();
        return;
      }
      const next = goalWrite(goalNext(goalValue()));
      queueWhy(next > 0
        ? `Daily goal: ${next} races today (click the row to change it).`
        : 'Daily goal off (click the row to set one).');
      paintGaragePanel();
    });

    refs.diagBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        const report = queueDiagnostic();
        console.log(`%c[NTAuto · queue] diagnostic\n${report}`, 'color:#4ea1ff;font-weight:bold');
        const label = refs.diagBtn.textContent;
        refs.diagBtn.textContent = 'Copying…';
        const copied = await copyText(report);
        refs.diagBtn.textContent = copied ? 'Copied' : 'In console';
        refs.diagBtn.dataset.copied = copied ? '1' : '0';
        setTimeout(() => {
          refs.diagBtn.textContent = label;
          delete refs.diagBtn.dataset.copied;
        }, 1600);
      });

      // The box is requested by hand and collected the same way as when the queue
      // catches it by itself: same site button, same modal and same record. If the
      // site button is not on this page, the claim is marked and the queue goes to
      // the garage by itself: a button that does nothing is worse than not having it.
      refs.boxBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (!onlineNow()) {
          queueLog('Mystery Box: no network; the claim waits.');
          paintGaragePanel();
          return;
        }
        // Without a session there is no box to claim: it says so, instead of leaving the button
        // mute.
        if (!signedIn()) {
          queueLog('Mystery Box: log in first; the box belongs to the account.');
          paintGaragePanel();
          return;
        }
        if (!boxButton() && document.querySelector('.mysteryBox.is-here')) {
          await waitForBoxButton(1800);
        }
        const acted = await runTabAction('manual mystery box', () => {
          const button = boxButton();
          if (button) {
            boxStore.set(BOX_TRY, Date.now());
            setBoxForce(false);
            claimBoxByClick(button);
            return true;
          }

          // The site already said it is missing (or the minimum rest has not passed): it does not
          // navigate for nothing, it says why in the log.
          if (!boxDue()) {
            setBoxForce(false);
            queueLog('Mystery Box: the site has not handed it out yet; nothing to claim.');
            return true;
          }

          setBoxForce(true);
          if (location.pathname === '/garage' || location.pathname.startsWith('/garage/')) {
            queueLog('Mystery Box: the garage has not painted the box yet; claiming as soon as it does.');
          } else {
            queueWhy('Mystery Box: going to the garage to claim it.');
            navigate('/garage');
          }
          return true;
        });
        if (!acted) queueLog('Another tab has the turn; the box stays with it.');
        paintGaragePanel();
      });

      // AFK can be changed without entering a race. The change is saved and the
      // storage event carries it to the iframe and the other tabs; the top
      // queue already has it in its own CONFIG.
      if (refs.afkBtn) {
        refs.afkBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          const next = !backgroundFarm();
          setBackgroundFarm(next);
          queueWhy(next
            ? 'AFK farming: on from the garage; a hidden tab keeps racing.'
            : 'AFK farming: off from the garage; new races wait for a visible tab.');
          paintGaragePanel();
          if (next && document.visibilityState === 'hidden') loop();
        });
      }

      // The button opens a race now: if a countdown was running it is cleared
      // before pressing, so no second click is left scheduled on a
      // button that no longer exists (or on the next race).
      refs.raceBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (!onlineNow()) {
          queueLog('Offline: the race waits for the network to return.');
          paintGaragePanel();
          return;
        }
        if (blockUntil() > Date.now()) {
          queueLog('Site block: the account cannot race yet; wait for the block to pass.');
          paintGaragePanel();
          return;
        }
        const hours = activeGate();
        if (hours) {
          queueLog(`Active hours closed; races resume at ${hours.nextText}.`);
          paintGaragePanel();
          return;
        }
        const button = findButton((label) => label.includes('race now'));
        if (!button) return;
        const acted = await runTabAction('manual race', () => {
          clearRaceNow();
          raceNowHoldUntil = 0;
          queuePress('raceNow', button);
          return true;
        });
        if (!acted) queueLog('Another tab has the turn; the race stays with it.');
        paintGaragePanel();
      });

      // Stop from the garage: with a live typer Alt+S is sent again, which lets
      // the race in progress finish before turning off (cutting it would be a DQ).
      // Without a live frame there is no one to send the key to: the queue is disarmed and
      // the stop mark is left, which is what prevents opening another race by itself.
      refs.stopBtn.addEventListener('click', (event) => {
        event.stopPropagation();

        const live = typerState();
        if (live && !live.stopped) {
          const sent = forwardHotkeyToFrames('KeyS', 's');
          queueWhy(sent
            ? 'Stop: Alt+S sent to the race; no new race will be opened.'
            : 'Stop: no race frame answered; click inside the race and press Alt+S.');
          paintGaragePanel();
          return;
        }

        clearRaceNow();
        setArmed(false);
        garageAutoDone = true;
        markStopped('stopped from the garage', CONFIG.queue.stopHoldMs, true);
        queueWhy('Stop: queue stopped from the garage; use Resume or Alt+A to start again.');
        paintGaragePanel();
      });

      // Resume from the garage without remembering Alt+A. With a live typer the
      // same key is sent and the frame decides (daily cap, hours, run): the
      // stop mark is not touched here, so a rejection does not clear it. Without
      // a typer there is no frame listening, so the mark is cleared and the
      // queue is armed; "Race Now" keeps its human delay.
      refs.resumeBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (!signedIn()) {
          queueLog('Resume: log in first; the queue cannot race a guest.');
          paintGaragePanel();
          return;
        }

        // A terminal ban is not resumed by accident. The button changes to
        // "Clear ban" and only clears the stop: the account stays banned until
        // the site says otherwise, and afterwards the queue must be armed by hand.
        if (terminalBanActive()) {
          clearStopped();
          setArmed(false);
          setBanClearHeld(true);
          garageAutoDone = true;
          queueWhy('Terminal ban: stop cleared manually. The account remains banned unless the site lifts it.');
          queueLog('Terminal ban stop cleared manually; the queue stays paused until you arm it again.');
          paintGaragePanel();
          return;
        }

        const live = typerState();
        if (live) {
          const sent = forwardHotkeyToFrames('KeyA', 'a');
          queueWhy(sent
            ? 'Resume: Alt+A sent to the race; the race decides if it can start.'
            : 'Resume: no race frame answered; click inside the race and press Alt+A.');
          paintGaragePanel();
          return;
        }

        const acted = await runTabAction('manual resume', () => {
          clearStopped();
          setBanClearHeld(false);
          setArmed(true);
          garageAutoDone = true;
          queueWhy('Resume: stop cleared from the garage panel; the queue is armed.');
          return true;
        });
        if (!acted) queueLog('Another tab has the turn; the resume stays with it.');
        paintGaragePanel();
      });

      // The countdown is cancelled from the row itself, without turning the bot off.
      // It moves the login appointment forward with the same remembered SSO. It does not change
      // provider nor writes credentials; the guards live in retryLoginNow.
      refs.retryBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        retryLoginNow();
        paintGaragePanel();
      });

      refs.race.addEventListener('click', (event) => {
        event.stopPropagation();
        if (!cancelRaceNow()) return;
        paintGaragePanel();
      });

      qpanel = refs;
      applyGarageUiMode(disk.get(KEYS.uiMode) === 'advanced' ? 'advanced' : 'simple', { persist: false });
      try {
        addEventListener('storage', (event) => {
          if (event.key !== KEYS.uiMode) return;
          applyGarageUiMode(event.newValue === 'advanced' ? 'advanced' : 'simple', { persist: false });
        });
      } catch { /* no storage events */ }
      // At phone widths start folded: the header is the whole overlay.
      // On the real site, 1366 px is not enough room for the open garage next to
      // the guest card. The folded header keeps the badge and the state visible
      // without covering the card or its Race Now button. The automatic start
      // is not saved, so a later 1920 visit opens the full panel; a manual choice
      // still saves through toggleGarageFold.
      const nitroHost = /(^|\.)nitrotype\.com$/i.test(location.hostname);
      const savedGarageFold = disk.get(KEYS.garageFolded);
      const autoGarageFold = savedGarageFold == null
        && (window.innerWidth < 600 || (nitroHost && window.innerWidth < 1500));
      // When returning to the tab a read is forced: the heartbeat may have
      // state slowed in the background and the social counters must not
      // gone stale right when the user is looking.
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) socialWake();
      });
      window.addEventListener('focus', () => socialWake());
      applyGarageFold(autoGarageFold || savedGarageFold === '1', { persist: false });
      refs.fold.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleGarageFold();
        refs.fold.blur();
      });
      restoreQPanel();
      restoreQPanelSize();
      dragQPanel(refs.head);
      if (refs.grip) dragQPanelResize(refs.grip);
      if (!qpanelReclampBound) {
        qpanelReclampBound = true;
        window.addEventListener('resize', scheduleQPanelReclamp);
      }

      // The garage is where the user usually is when waiting for a new
      // version. The check is the same one used by the race panel and the
      // interval relies on its timestamp: if it was checked recently,
      // it does not request the meta again. On regaining focus it asks again.
      checkForUpdate();
      setInterval(checkForUpdate, UPDATE_RECHECK_MS);
      window.addEventListener('focus', () => checkForUpdate());
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForUpdate();
      });

      // If the window shrinks, the saved panel may end up off
      // screen: it is moved back in with the same position.
      addEventListener('resize', () => {
        if (!qpanel || !qpanel.host.style.left) return;
        placeQPanel(parseFloat(qpanel.host.style.left) || 0, parseFloat(qpanel.host.style.top) || 0);
      });
      return refs;
    }


    function sessionInfo() {
      const exp = tokenExpiryAt();
      if (!exp) {
        // Without a token "expired" cannot be distinguished from "guest"; the "Log In" in the
        // header if it says so.
        if (!signedIn()) {
          return {
            text: 'signed out',
            warn: 2,
            title: 'No session: press «Log In» (top right). The queue resumes by itself once you are in.',
          };
        }
        return {
          text: 'unknown',
          warn: 0,
          title: 'No readable player_token in localStorage: the site is signed out, or the token is stored another way.',
        };
      }

      const left = exp - Date.now();
      const expires = new Date(exp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const margin = Math.round(CONFIG.queue.sessionRefreshBeforeMs / 1000);
      const renews = margin > 0
        ? `auto-renews ${margin} s before expiry, only between races`
        : 'automatic renewal disabled';

      if (left <= 0) {
        return {
          text: 'expired',
          warn: 2,
          title: `Session token expired at ${expires}. Reloading it (or logging in again) creates a new one.`,
        };
      }

      return {
        text: sessionClockText(left),
        warn: left <= 5 * 60000 ? 1 : 0,
        title: `Session expires at ${expires} · ${renews}.`,
      };
    }

    // Short report to paste in a chat when the bot "does nothing": mode and
    // armed state, state, active doors with their time, last decision, day
    // summary and budgets. It comes from the same functions that decide, not from a
    // copy, so it cannot tell a different story from the panel.
    function queueDiagnostic() {
      const gates = activeGates();
      const day = todayRead();
      const typer = typerState();
      const reloads = reloadBudget();
      const files = assetFailures();
      const why = store.get(WHY, null);
      const fail = lastFailure();
      // It is not called `session`: it shadowed the module session object.
      const info = sessionInfo();
      const stop = stoppedInfo();
      const avg = day.races > 0 ? (day.sumWpm / day.races) : null;

      return [
        `Nitro Type autotyper ${VERSION} · queue diagnostic`,
        `when    ${new Date().toLocaleString()}`,
        `page    ${location.pathname}`,
        `mode    AUTO (always) · ${isArmed() ? 'armed' : 'not armed'} · ${signedIn() ? 'signed in' : 'signed out'}`,
        `state   ${garageStateText()}`,
        `gates   ${gates.length ? gates.map((gate) => `${gate.label} (${shortWait(gate.left)})`).join(' · ') : 'none'}`,
        `last    ${why && why.text ? `${why.text} (${clockText(why.at)})` : 'none'}`,
        `fail    ${fail ? `${fail.kind} · ${fail.detail} (${clockText(fail.at)})` : 'none'}`,
        `today   ${day.races} races${avg ? ` · ${avg} wpm avg` : ''} · ${day.boxes} box${day.boxes === 1 ? '' : 'es'} · ${day.dq} DQ`,
        `session ${info.text}`,
        `break   ${session.breakUntil > Date.now() ? `in ${shortWait(session.breakUntil - Date.now())}` : 'none'}`,
        `box     ${boxStateText()}`,
        `typer   ${typer ? `${typer.mode} · ${typer.typing ? 'typing' : 'not typing'}${typer.paused ? ' · paused' : ''}${typer.stopped ? ' · stopped' : ''}` : 'no frame'}`,
        `budget  reloads ${reloads.n}/${CONFIG.queue.reloadMax} · files ${files.n}/${CONFIG.queue.assetErrorMax} · captcha ${Number(store.get('captchaAttempts', 0)) || 0}/${CONFIG.queue.captchaMaxRedirects} · bounces ${raceNowBounces()}/${CONFIG.queue.raceNowBounceMax}`,
        `stop    ${stop ? `${stop.reason || 'stopped'} · ${shortWait(Math.max(0, Date.now() - stop.at))} ago` : 'none'}`,
      ].join('\n');
    }



    // The garage state, in one sentence. It lives outside painting because the
    // diagnostic that is copied must say exactly the same: two copies
    // of this chain would end up telling different stories.
    // The AFK indicator does not invent a second state: it translates the same
    // doors the queue uses. "on" only when there is a session and the queue is
    // armed; if there is a login retry, that appointment rules over the rest.
    function afkStatus() {
      const retryLeft = Math.max(0, loginRetryAt - Date.now());
      const signed = signedIn();
      const blocked = Math.max(0, blockUntil() - Date.now());
      const stop = stoppedInfo();
      const hold = stop
        ? Math.min(Number(stop.holdMs) || 0, 24 * 3600000) || CONFIG.queue.stopHoldMs
        : 0;
      const stopLeft = stop ? Math.max(0, stop.at + hold - Date.now()) : 0;
      const hours = activeGate();
      const bounces = raceNowBounces();

      if (retryLeft > 0) {
        return {
          text: 'waiting',
          warn: 1,
          title: `${signed ? 'Signed in' : 'Signed out'}; the next ${SSO_LABEL[ssoProvider()]} sign-in retry is in ${sessionClockText(retryLeft)}.`,
        };
      }
      if (!signed) {
        return {
          text: 'signed out',
          warn: 2,
          title: 'No session: log in once; the queue then re-arms by itself.',
        };
      }
      if (blocked > 0) {
        return {
          text: 'hold',
          warn: 2,
          title: `Site block after too many disqualifications; ${shortWait(blocked)} left.`,
        };
      }
      if (!onlineNow()) {
        return {
          text: 'offline',
          warn: 2,
          title: 'No network: the queue and the next race wait until the connection returns.',
        };
      }
      if (hours) {
        return {
          text: 'scheduled',
          warn: 1,
          title: `Outside active hours; races resume at ${hours.nextText}.`,
        };
      }
      if (stopLeft > 0) {
        return {
          text: 'stopped',
          warn: 1,
          title: `Stopped${stop && stop.reason ? ` (${stop.reason})` : ''}; ${shortWait(stopLeft)} left before the queue can start again.`,
        };
      }
      if (bounces >= CONFIG.queue.raceNowBounceMax) {
        return {
          text: 'stuck',
          warn: 2,
          title: '«Race Now» is not sticking; the queue is waiting for the site to recover.',
        };
      }
      // The `afk` row says the mode, not just that the queue is armed. It used
      // to say "on" even with AFK off, which is exactly the opposite of what
      // the user just configured. When it is on, `hidden` warns
      // that the queue still does not depend on the tab being visible.
      if (!backgroundFarm()) {
        return {
          text: 'off',
          warn: isArmed() ? 1 : 0,
          title: isArmed()
            ? 'AFK farming is off: races only start while this tab is visible. Turn it on from the garage button or TUNE.'
            : 'AFK farming is off; the queue is waiting and re-arms by itself when it can.',
        };
      }
      if (isArmed()) {
        const hidden = pageHidden();
        return {
          text: hidden ? 'on · hidden' : 'on',
          warn: 0,
          title: hidden
            ? 'AFK cycle active: farming is on and this tab is hidden; the queue keeps racing on the Worker clock.'
            : 'AFK cycle active: farming is on; hiding this tab keeps the queue racing, and the background clock checks itself before opening a race.',
        };
      }
      return {
        text: 'on · waiting',
        warn: 1,
        title: 'AFK farming is on; the queue is waiting and starts again by itself.',
      };
    }

    function garageStateText() {
      const signed = signedIn();
      const armed = signed && isArmed();
      const blockedMin = Math.max(0, Math.ceil((blockUntil() - Date.now()) / 60000));
      const stop = stoppedInfo();

      if (loginRetryAt > Date.now()) return 'waiting · login retry';
      if (!signed) return 'waiting · sign in';
      if (terminalBanActive()) return 'hold · account ban';
      if (banClearHeld()) return 'paused · ban cleared';
      if (blockedMin > 0) return `hold · site block ${blockedMin}m`;
      if (!onlineNow()) return 'waiting · offline';
      if (activeGate()) return 'waiting · active hours';
      if (armed) return 'on · armed';
      if (stop) {
        // The reason and the countdown are already painted by the amber row ("waiting on"),
        // that comes out of activeGates. Repeating "limit 30 races · back in 8 min" in
        // two rows was noise and split the text into two lines.
        return 'waiting';
      }
      if (raceNowBounces() >= CONFIG.queue.raceNowBounceMax) return 'waiting · «Race Now» not sticking';
      return 'waiting · starts by itself';
    }

    // The garage context and primary button are pure and live in
    // 36-queue-policy.js, where `tests/unit` covers them without a browser. The bench
    // keeps this shortcut because it receives the whole patch and already knows the state.
    window.__ntaDebug.garageActionFor = (patch = {}) => {
      const context = deriveGarageContext(patch);
      return {
        context,
        primary: garagePrimaryFor(context, {
          box: patch.box !== false,
          resume: patch.resume !== false,
          retry: Boolean(patch.hasRetry),
          race: Boolean(patch.armed && patch.race !== false),
        }),
      };
    };

    function paintGaragePanel() {
      if (!qpanel) return;

      const storedUi = disk.get(KEYS.uiMode) === 'advanced' ? 'advanced' : 'simple';
      if (qpanel.panel.dataset.ui !== storedUi) applyGarageUiMode(storedUi, { persist: false });
      if (qpanel.panel.dataset.theme !== panelTheme) qpanel.panel.dataset.theme = panelTheme;
      applyVisualTheme(qpanel.panel);
      if (typeof paintPresets === 'function') paintPresets();
      const rgbTyper = typerState();
      const raceState = rgbTyper && !rgbTyper.stopped && rgbTyper.typing ? 'running' : 'waiting';
      if (qpanel.panel.dataset.state !== raceState) qpanel.panel.dataset.state = raceState;
      paintUpdateHealth();
      paintUpdateBadge(qpanel.update, true);
      paintUpdateBadge(qpanel.updateCompact, false, true);

      const signed = signedIn();
      const armed = signed && isArmed();
      const social = socialPanelRoute();
      if (qpanel.panel.dataset.social !== (social ? '1' : '0')) {
        qpanel.panel.dataset.social = social ? '1' : '0';
      }
      setText(qpanel.sub, social ? `${socialPageLabel()} · read-only` : 'garage · queue');
      // No OFF: the chip always says AUTO and the LED says whether it is running
      // or waiting. In Friends/Team the chip says READ: there are no actions
      // social nor a queue to arm.
      if (qpanel.panel.dataset.mode !== 'auto') qpanel.panel.dataset.mode = 'auto';
      const armedFlag = armed ? '1' : '0';
      if (qpanel.panel.dataset.armed !== armedFlag) qpanel.panel.dataset.armed = armedFlag;
      setText(qpanel.mode, social ? 'READ' : 'AUTO');
      if (social) {
        if (qpanel.mode.getAttribute('aria-label') !== 'Read-only social panel') {
          qpanel.mode.setAttribute('aria-label', 'Read-only social panel');
        }
      } else if (qpanel.mode.hasAttribute('aria-label')) {
        qpanel.mode.removeAttribute('aria-label');
      }
      setTitle(qpanel.mode, social
        ? 'Read-only: friends and team data. Accept, deny, invite and send are not available.'
        : (armed
          ? 'Automation runs by itself (always AUTO). To stop it, use Stop / Esc in the race.'
          : 'Waiting; it starts again by itself. There is no off switch: the mode is always AUTO.'));
      setText(qpanel.state, social ? 'read-only' : garageStateText());
      // Setup score: the same seven facts as the race panel and Check my setup.
      // It reads local state only and names the first failed fact in the title.
      const garageSetupUp = updateHealth();
      const garageSetupKeep = keepAliveInfo();
      const garageSetupAfk = afkHealthInfo();
      const garageSetupBoxLast = Number(disk.get(BOX_STATE_LAST, 0)) || 0;
      const garageSetupBoxFail = Number(disk.get(BOX_STATE_FAIL, 0)) || 0;
      const garageSetupClaimOn = CONFIG.mysteryBox.enabled === true;
      const garageSetupClaimFailed = garageSetupClaimOn && garageSetupBoxFail > garageSetupBoxLast
        && Date.now() - garageSetupBoxFail < CONFIG.mysteryBox.retryAfterErrorMs;
      const garageSetupAccount = accountStats
        ? `${accountStats.wpm || '?'} avg · ${accountStats.races || '?'} races`
        : calibratedRange ? `${calibratedRange.min}-${calibratedRange.max} wpm` : 'no data';
      const garageSetup = setupCheckFrom({
        account: Boolean(accountStats || calibratedRange),
        accountText: garageSetupAccount,
        updateOk: garageSetupUp.good !== false,
        updateText: garageSetupUp.text,
        afkOk: !(backgroundFarm() && (garageSetupAfk.state === 'blocked' ||
          (CONFIG.queue.afkRequireKeepAlive === true && garageSetupKeep.label !== 'on'))),
        afkText: backgroundFarm() ? `${garageSetupAfk.state} · ${garageSetupKeep.label}` : 'visible-only',
        storageOk: true,
        storageText: 'local settings readable',
        panelOk: true,
        panelText: 'garage mounted',
        claimOk: !garageSetupClaimFailed,
        claimText: !garageSetupClaimOn ? 'off'
          : garageSetupClaimFailed ? 'on · last attempt failed; retry later'
            : garageSetupBoxLast ? `on · last claim ${elapsedText(garageSetupBoxLast, true)}` : 'on · no claim yet',
      });
      setText(qpanel.setupScore, garageSetup.score);
      if (qpanel.setupRow) {
        const garageSetupState = garageSetup.failed.length ? 'warn' : 'ok';
        if (qpanel.setupRow.dataset.state !== garageSetupState) {
          qpanel.setupRow.dataset.state = garageSetupState;
        }
        setTitle(qpanel.setupRow, `Setup health: ${garageSetup.passed} of ${garageSetup.total} checks pass. ${garageSetup.note}`);
      }
      paintSocialRows(social);

      // AFK indicator and real login-retry countdown. The date lives
      // in sessionStorage, so it is not lost on reload or navigation.
      const afk = afkStatus();
      setText(qpanel.afk, afk.text);
      setWarn(qpanel.afk, String(afk.warn));
      const freeze = refreshAfkFreezeStats();
      const freezeNote = freeze.count
        ? ` This browser froze the tab ${freeze.count} time${freeze.count === 1 ? '' : 's'} in the recorded history.`
        : ' No Page Lifecycle freeze has been recorded in this browser.';
      setTitle(qpanel.afkRow, `${afk.title}${freezeNote}`);
      const keepAlive = keepAliveInfo();
      const keepAliveLabel = keepAlive.enabled ? keepAlive.label : 'off';
      setText(qpanel.keepAlive, keepAliveLabel);
      setWarn(qpanel.keepAlive, keepAliveLabel === 'blocked'
        ? '2'
        : (keepAliveLabel === 'ready' || keepAliveLabel === 'waiting' ? '1' : '0'));
      setTitle(qpanel.keepAliveRow, keepAlive.title);
      if (qpanel.afkBtn) {
        setText(qpanel.afkBtn, backgroundFarm() ? 'AFK on' : 'AFK off');
        setTitle(qpanel.afkBtn, (backgroundFarm()
          ? 'AFK farming is on: hiding this tab keeps the queue running. Turn it off to stop starting races in the background.'
          : 'AFK farming is off: races only start while this tab is visible. Turn it on to keep the queue running hidden; a frozen tab can still end a race in a DQ.')
          + ` Keep-alive: ${keepAliveLabel}.`);
      }
      const retryLeft = Math.max(0, loginRetryAt - Date.now());
      const hasRetry = Boolean(loginRetryAt);
      setHidden(qpanel.retryRow, !hasRetry);
      setHidden(qpanel.retryBtn, !hasRetry);
      if (hasRetry) {
        setText(qpanel.loginRetry, retryLeft > 0 ? sessionClockText(retryLeft) : 'now');
        setWarn(qpanel.loginRetry, retryLeft > 0 ? '1' : '2');
        setTitle(qpanel.retryRow, retryLeft > 0
          ? `Next ${SSO_LABEL[ssoProvider()]} sign-in retry in ${sessionClockText(retryLeft)}.`
          : `Retrying ${SSO_LABEL[ssoProvider()]} now.`);
        setTitle(qpanel.retryBtn, `Use ${SSO_LABEL[ssoProvider()]} now; skips the remaining wait.`
          + ' The same remembered provider is used.');
      }

      // Which login the bot will use if the session drops, read from the same memory that
      // decides the re-login. This shows whether it will send Google, the form or CONFIG.
      const saved = savedLogin();
      const remembered = lastLoginMethod();
      if (remembered === 'manual') {
        setText(qpanel.login, 'manual · no SSO');
        setTitle(qpanel.login, 'The last sign-in used the username and password form; the bot will not press an SSO by itself.');
      } else if (remembered) {
        const left = Math.max(0, LAST_LOGIN_MAX_AGE - (Date.now() - Number(saved.at)));
        const days = Math.max(1, Math.ceil(left / 86400000));
        const label = SSO_LABEL[remembered];
        setText(qpanel.login, `${label} · ${days}d`);
        setTitle(qpanel.login, `The bot will press ${label} if the session drops; this memory expires in ${days} day${days === 1 ? '' : 's'}.`);
      } else {
        const label = SSO_LABEL[configuredSsoProvider()];
        setText(qpanel.login, `${label} · config`);
        setTitle(qpanel.login, 'No recent sign-in saved; if the session drops, the bot uses the provider in CONFIG.');
      }

      const boxText = boxStateText();
      setText(qpanel.box, boxText);
      if (qpanel.boxRow) {
        const boxLog = boxStore.get(BOX_STATE_LOG, []);
        const lastBox = Array.isArray(boxLog) && boxLog[0] ? boxLog[0] : null;
        setTitle(qpanel.boxRow, lastBox
          ? `Mystery Box: ${boxText}. Last claim: ${lastBox.text} · ${elapsedText(lastBox.at)}${boxLog.length > 1 ? ` · ${boxLog.length} recorded` : ''}`
          : `Mystery Box: ${boxText}.`);
      }
      // Bridge to the race panel: while the garage sees Claim Now!, the
      // other window must not paint an old wait. It is removed on collection or
      // when the garage stops seeing it; the TTL covers the page change.
      const readyAt = Number(boxStore.get(BOX_STATE_READY, 0)) || 0;
      if (signed && boxText === 'ready now' && boxButton()) {
        boxStore.set(BOX_STATE_READY, Date.now());
      } else if (!boxTimer && readyAt) {
        boxStore.set(BOX_STATE_READY, 0);
      }
      // The visible card rules: the panel also triggers the claim, so a
      // stopped or stuck queue does not leave the box unclaimed. handleMysteryBox
      // already has its guards (boxTimer, minGap, lease) against duplicates.
      if (signed && CONFIG.mysteryBox.enabled && !boxTimer && boxButton()) {
        handleMysteryBox().catch(() => { /* the next heartbeat retries */ });
      }
      // It is never disabled: without the site button on screen, the click leads to
      // the garage and claims there (it used to be dead outside the garage, which is what
      // made the box "never be claimed" by hand).
      qpanel.boxBtn.disabled = false;
      setTitle(qpanel.boxBtn, !signed
        ? 'Sign in first: the Mystery Box belongs to the account'
        : (boxButton()
          ? 'Press the site\'s claim button now'
          : 'Go to the garage and claim the daily Mystery Box'));
      const terminalBan = terminalBanActive();
      setText(qpanel.resumeBtn, terminalBan ? 'Clear ban' : 'Resume');
      setTitle(qpanel.resumeBtn, terminalBan
        ? 'Account permanently banned: clear the stop only after reviewing the account; the bot stays paused until you arm it again'
        : (banClearHeld()
          ? 'Terminal ban stop cleared; press Resume to arm the queue again'
          : (stoppedRecently()
            ? 'Clear the stop and start now; with a live race this sends the same Alt+A'
            : 'Send Alt+A to a live race, or re-arm the queue from the garage')));

      // Stop is not a switch: once stopped, Resume is the way out. It is
      // disabled so two quick clicks do not confuse the stop with a
      // start or leave the mark half-done. With a live race its state rules,
      // not the old mark: if it was resumed by hand, the button must be able to
      // stop it again.
      const liveTyper = typerState();
      const alreadyStopped = liveTyper ? Boolean(liveTyper.stopped) : stoppedRecently();
      if (qpanel.stopBtn.disabled !== alreadyStopped) qpanel.stopBtn.disabled = alreadyStopped;
      setTitle(qpanel.stopBtn, alreadyStopped
        ? 'Already stopped; use Resume or Alt+A to start again'
        : 'Stop the bot; mid-race it waits for the current race to end (same as Alt+S)');

      // Night summary: what the day has added up (races, average, boxes
      // and DQ). It lives in localStorage and both halves write it, so
      // survives reloads and re-logins without keeping parallel counts.
      const day = todayRead();
      const hasDay = day.races > 0 || day.boxes > 0 || day.dq > 0;

      // The three Daily Challenges, in the garage: it is where starting or
      // continuing is decided. The LOG card already showed them, but it had to be opened
      // big panel. They are read from persist:nt/NTGLOBALS; nothing is claimed.
      const challengeList = readChallengeProgress();
      const challengesDone = challengeList.filter((item) => item.goal > 0 && item.progress >= item.goal).length;
      setHidden(qpanel.challengeRow, challengeList.length === 0);
      if (challengeList.length) {
        const resetLeft = chResetAt > Date.now() ? chResetAt - Date.now() : 0;
        const accFloor = accuracyChallengeFloor(challengeList, CONFIG.challenges.accuracyAssist !== false);
        const winBoost = winChallengeBoost(challengeList, CONFIG.challenges.winAssist !== false);
        const sessionFloor = sessionChallengeFloor(challengeList, CONFIG.challenges.sessionAssist !== false);
        const sessionLimit = sessionLimitWithFloor(session.raceLimit, sessionFloor.floor);
        const sessionGap = sessionChallengeGap(challengeList, session.raceLimit);
        const rewardLeft = challengeRewardLeft(challengeList);
        const boostTarget = winBoost.boost && typeof winBoostTargetNow === 'function' ? winBoostTargetNow() : 0;
        setText(qpanel.challenges, `${challengesDone}/${challengeList.length}`
          + (resetLeft > 0 ? ` · ${shortWait(resetLeft)} left` : ''));
        setTitle(qpanel.challengeRow, `${challengesDone} of ${challengeList.length} Daily Challenges complete.`
          + challengeList.map((item) => ` ${item.title}: ${item.goal ? `${Math.min(item.progress, item.goal)}/${item.goal}` : item.progress}${item.reward ? ` (+${item.reward.toLocaleString('en-US')} XP)` : ''}.`).join('')
          + (accFloor.floor ? ` Accuracy assist: races aim at ${accFloor.floor}%+ until "${accFloor.reason}" completes.` : '')
          + (winBoost.boost ? ` ${winBoost.kind === 'top3' ? 'Top 3' : 'Win'} assist: races aim at ${boostTarget} WPM until "${winBoost.reason}" completes.` : '')
          + (sessionFloor.floor && sessionLimit > session.raceLimit
            ? ` Session assist: the session limit is raised from ${session.raceLimit} to ${sessionLimit} until "${sessionFloor.reason}" completes.`
            : (sessionGap.needed ? ` Session challenge needs ${sessionGap.needed} races in one session; the session limit is ${sessionGap.limit}.` : ''))
          + (rewardLeft ? ` ${rewardLeft.toLocaleString('en-US')} XP still available.` : '')
          + (resetLeft > 0 ? ` Resets in ${shortWait(resetLeft)} (00:00 ET).` : ''));
      }

      // The incomplete challenge with the highest progress percentage: it decides whether
      // it is worth continuing or stopping. Without enough data, the row is hidden.
      const pendingChallenges = challengeList
        .filter((item) => item.goal > 0 && item.progress < item.goal)
        .sort((a, b) => (b.progress / b.goal) - (a.progress / a.goal));
      const nextChallenge = pendingChallenges[0] || null;
      setHidden(qpanel.nextRow, !nextChallenge);
      if (nextChallenge) {
        const shownProgress = Math.min(nextChallenge.progress, nextChallenge.goal);
        setText(qpanel.next, `${nextChallenge.short || 'challenge'} ${shownProgress}/${nextChallenge.goal}`);
        setTitle(qpanel.nextRow, `Closest Daily Challenge: ${nextChallenge.title} · ${shownProgress}/${nextChallenge.goal}.`
          + (chResetAt > Date.now() ? ` Resets in ${shortWait(chResetAt - Date.now())} (00:00 ET).` : ''));
      }

      // Stuck with the reloads spent: if it is still fresh, it is the most
      // important warning on the panel, above the DQ count.
      let stuck = null;
      try { stuck = JSON.parse(localStorage.getItem(STUCK_STATE) || 'null'); } catch { stuck = null; }
      const stuckFresh = Boolean(stuck && Number.isFinite(stuck.at) && Date.now() - stuck.at < 600000);

      setHidden(qpanel.dayRow, !hasDay);
      setHidden(qpanel.boxesRow, !hasDay);
      setHidden(qpanel.alertsRow, !(hasDay || stuckFresh));

      // Pace of the last hour: races per hour and minutes without a race with
      // the queue armed. The row appears only when there is a measured hour with at
      // least one race: without data, there is no number to show.
      const paceNow = racePaceFor(racePaceLog(), {
        armedAt: armed ? Number(store.get('armedAt')) || Date.now() : 0,
        at: Date.now(),
      });
      setHidden(qpanel.paceRow, !armed || !paceNow.ready || paceNow.races === 0);
      if (paceNow.ready && paceNow.races > 0) {
        setText(qpanel.pace, `${Math.round(paceNow.racesPerHour)}/h · ${Math.round(paceNow.idleMinutes)} idle min`);
        setTitle(qpanel.paceRow, `Last 60 minutes: ${paceNow.races} measured race${paceNow.races === 1 ? '' : 's'} and ${Math.round(paceNow.idleMinutes)} minutes not racing while the queue was armed. Breaks and waiting count as idle; local only.`);
      }

      if (hasDay) {
        const avg = day.races > 0 ? day.sumWpm / day.races : 0;
        const target = day.races > 0 ? day.sumTarget / day.races : 0;

        setText(qpanel.dayRaces, day.races > 0
          ? `${day.races} · ${Math.round(avg)} wpm`
          : 'no races yet');
        setTitle(qpanel.dayRow, [
          `Since midnight: ${day.races} race${day.races === 1 ? '' : 's'}`,
          day.races > 0 ? `${Math.round(avg)} wpm avg (target ${Math.round(target)})` : null,
          day.best > 0 ? `best ${Math.round(day.best)}` : null,
          day.cash > 0 ? `$${Math.round(day.cash).toLocaleString('en-US')} in race prizes` : null,
          day.firstAt ? `${clockText(day.firstAt)}–${clockText(day.lastAt)}` : null,
        ].filter(Boolean).join(' · ') + '.');

        setText(qpanel.dayBoxes, String(day.boxes));
        setTitle(qpanel.boxesRow, day.boxes > 0
          ? `${day.boxes} Mystery Box${day.boxes === 1 ? '' : 'es'} claimed since midnight.`
          : 'No Mystery Box claimed since midnight.');
      }

      // Two numbers lead the garage: the pace of the last live race (or today's
      // average when no race is open) and the races counted since midnight. The
      // detailed rows below keep the target, goal and state.
      const goalNow = goalProgressFor(day, goalValue());
      const liveWpm = liveTyper && Number(liveTyper.wpm) > 0 ? Math.round(Number(liveTyper.wpm)) : null;
      const dayAvgWpm = day.races > 0 ? Math.round(day.sumWpm / day.races) : null;
      const heroWpm = liveWpm === null ? dayAvgWpm : liveWpm;
      setText(qpanel.heroWpm, heroWpm === null ? '—' : String(heroWpm));
      setText(qpanel.heroWpmNote, liveWpm !== null
        ? 'live now'
        : (dayAvgWpm !== null ? 'today average' : 'waiting for a race'));
      setTitle(qpanel.heroWpm, liveWpm !== null
        ? `Live site WPM: ${liveWpm}.`
        : (dayAvgWpm !== null
          ? `Today's average: ${dayAvgWpm} WPM over ${day.races} measured race${day.races === 1 ? '' : 's'}.`
          : 'No measured race today; the first race sets this number.'));
      setText(qpanel.heroRaces, String(day.races));
      setText(qpanel.heroRacesNote, goalNow.on ? `goal ${goalNow.goal}` : 'no goal');
      setTitle(qpanel.heroRaces, `Races today: ${day.races}.`
        + (goalNow.on ? ` Daily goal: ${goalNow.goal}.` : ' No daily goal set.'));

      // Daily goal: a single row, only with the goal on and the queue
      // armed; off it takes no space in the garage.
      const goalArmed = isArmed();
      // The estimate comes from the same hour the pace row describes; without
      // that row the goal keeps its plain count.
      const goalEta = goalEtaText(goalNow.left, goalArmed && paceNow.ready ? paceNow.racesPerHour : 0);
      const goalClock = goalClockText(goalNow.left, goalArmed && paceNow.ready ? paceNow.racesPerHour : 0);
      setHidden(qpanel.goalRow, !goalArmed);
      if (goalArmed) {
        const goalStop = goalStopValue();
        setText(qpanel.goal, goalNow.on
          ? `${goalNow.text}${goalStop ? ' · stop' : ''}${goalEta ? ` · ${goalEta}` : ''}${goalClock ? ` · ${goalClock}` : ''}`
          : 'off, click to set');
        setTitle(qpanel.goalRow, goalNow.on
          ? (goalNow.done
            ? `Daily goal reached: ${goalNow.races} of ${goalNow.goal} races.${goalStop ? ' The queue stops until tomorrow because stop at goal is on.' : ''} Click to cycle: off, 5, 10, 15, 20, 25. Shift+click toggles stop at goal.`
            : `Daily goal: ${goalNow.races} of ${goalNow.goal} races, ${goalNow.left} to go${goalEta ? ` (${goalEta} at this hour's pace)` : ''}. Click to cycle: off, 5, 10, 15, 20, 25. Shift+click toggles stop at goal.`)
          : 'No daily goal. Click the value to set one: off, 5, 10, 15, 20, 25. Shift+click toggles stop at goal.');
      }

      // Remaining daily budget, also in the garage: from here a
      // race is opened and before you had to enter the big panel to know how much
      // was left in the day. It is painted only if some daily cap is on.
      const daily = dailyCaps();
      const hasBudget = daily.raceCap > 0 || daily.xpCap > 0 || daily.timeCap > 0;
      setHidden(qpanel.budgetRow, !hasBudget);
      if (hasBudget) {
        const parts = [];
        if (daily.raceCap) parts.push(`${Math.max(0, daily.raceCap - daily.races)} races`);
        if (daily.xpCap) {
          const left = Math.max(0, daily.xpCap - daily.xp);
          parts.push(`${left > 0 ? limitXpText(left) : '0'} XP`);
        }
        if (daily.timeCap) {
          const minLeft = Math.max(0, Math.ceil((daily.timeCap * 60000 - daily.raceMs) / 60000));
          parts.push(`${minLeft}m`);
        }
        setText(qpanel.dayBudget, parts.join(' · '));
        setWarn(qpanel.budgetRow, daily.raceHit || daily.timeHit ? '2' : (daily.warn ? '1' : '0'));
        setTitle(qpanel.budgetRow, `Daily budget left: ${parts.join(' · ')}`
          + `${daily.raceCap ? ` · ${daily.races} of ${daily.raceCap} races used` : ''}`
          + `${daily.xpCap ? ` · ${daily.xp.toLocaleString()} of ${daily.xpCap.toLocaleString()} XP used` : ''}`
          + `${daily.timeCap ? ` · ${Math.floor(daily.raceMs / 60000)} of ${daily.timeCap} min raced` : ''}`
          + '. Resets at midnight.');
      }

      if (hasDay || stuckFresh) {
        if (stuckFresh) {
          setText(qpanel.dayAlerts, 'stuck');
          setWarn(qpanel.dayAlerts, '2');
          setTitle(qpanel.alertsRow, `The bot has been stuck since ${clockText(stuck.at)} with the reload budget spent. Press F5, then MODE to start it again.`);
        } else {
          setText(qpanel.dayAlerts, day.dq > 0 ? `${day.dq} DQ` : 'none');
          setWarn(qpanel.dayAlerts, day.dq > 0 ? '1' : '0');
          setTitle(qpanel.alertsRow, day.dq > 0
            ? `${day.dq} disqualification${day.dq === 1 ? '' : 's'} since midnight${day.dqAt ? ` · last at ${clockText(day.dqAt)}` : ''}. ${day.clean} clean race${day.clean === 1 ? '' : 's'} in a row.`
            : 'No disqualifications since midnight.');
        }
      }

      // Season warning also in the garage: arriving here and not seeing that
      // two days were left for the prize was the only signal that existed only
      // inside a race. It comes from the same function as the Season card.
      const season = seasonRead();
      const seasonAlerts = seasonAlertText(season);
      setHidden(qpanel.seasonRow, seasonAlerts.length === 0);
      if (seasonAlerts.length) {
        setText(qpanel.seasonAlert, seasonAlerts.join(' · '));
        setTitle(qpanel.seasonRow, `Season ${season.seasonName || ''} · T${season.tier} · ${Number(season.xp || 0).toLocaleString()} XP. ${seasonAlerts.join('. ')}.`);
      }

      // Weekly league row: read from the same snapshot as the League card.
      if (typeof leagueMaybeRefresh === 'function') leagueMaybeRefresh();
      const league = leagueRead();
      const leagueTeamTag = leagueSelfTag();
      const leagueTeamSnap = leagueTeamTag ? leagueReadTeam() : null;
      const leagueTeam = leagueTeamMatches(leagueTeamSnap, leagueTeamTag) ? leagueTeamSnap : null;
      setHidden(qpanel.leagueRow, !league);
      if (league) {
        setText(qpanel.league, league.joined === false
          ? 'not joined'
          : `${leaguePlaceText(league)} · ${leagueZoneText(league)}`);
        const teamLine = leagueTeam && leagueTeam.joined !== false
          ? ` · team ${leagueTeamText(leagueTeam)}`
          : '';
        setTitle(qpanel.leagueRow, league.joined === false
          ? 'Weekly league: race once this week to join a league.'
          : `${league.leagueName} · ${leaguePlaceText(league)} · ${leagueXpText(league.xp)} XP · ${leagueGapText(league)} · ${leagueEndsText(league.endsAt, Date.now())}${teamLine}.`);
      }

      // Which door keeps you quiet and how long it has left. It is the short answer to
      // "why is it not running": the long one (the reason) is already in the row below.
      const gates = activeGates();
      setHidden(qpanel.waitRow, gates.length === 0);
      if (gates.length) {
        const first = gates[0];
        setText(qpanel.wait, `${first.label} · ${shortWait(first.left)}`);
        setTitle(qpanel.waitRow, `Waiting on: ${gates
          .map((gate) => `${gate.label} (${shortWait(gate.left)} left)`)
          .join(' · ')}. Each one clears by itself.`);
      }

      // Current stop: the clock that really stops the queue. The active mark
      // expires; afterwards the same row becomes "last stop" for 24 h to
      // reconstruct what happened without confusing it with a stop in progress.
      const lastStop = lastStopInfo();
      const stopLeft = lastStop ? Math.max(0, lastStop.endAt - Date.now()) : 0;
      const terminalStop = Boolean(lastStop && !lastStop.clearedAt && lastStop.terminal);
      const activeStop = Boolean(lastStop && !lastStop.clearedAt && (terminalStop || stopLeft > 0));
      const recentStop = Boolean(lastStop && Date.now() - lastStop.at < 24 * 3600000);
      setHidden(qpanel.stopRow, !(activeStop || recentStop));
      if (activeStop) {
        const kind = stopReasonKind(lastStop.reason);
        setText(qpanel.stopLabel, 'stopped');
        setText(qpanel.lastStop, terminalStop
          ? 'ban · until cleared'
          : `${kind.label} · ${shortWait(stopLeft)} left`);
        setWarn(qpanel.lastStop, kind.warn);
        setTitle(qpanel.stopRow, terminalStop
          ? `Stopped ${new Date(lastStop.at).toLocaleTimeString()} · ${lastStop.reason || 'permanent ban'} · the account is blocked; automation stays stopped until you clear it with «Clear ban».`
          : `Stopped ${new Date(lastStop.at).toLocaleTimeString()} · ${lastStop.reason || 'manual stop'}`
            + ` · ${shortWait(stopLeft)} left of ${shortWait(lastStop.holdMs)}.`
            + (kind.label === 'ban' ? ' The account is blocked; the bot will not retry.' : ' Resume or Alt+A starts again.'));
      } else if (recentStop) {
        const kind = stopReasonKind(lastStop.reason);
        const state = lastStop.clearedAt
          ? `cleared manually ${shortWait(Date.now() - lastStop.clearedAt)} ago`
          : 'expired';
        setText(qpanel.stopLabel, 'last stop');
        setText(qpanel.lastStop, `${kind.label} · ${state}`);
        setWarn(qpanel.lastStop, '');
        setTitle(qpanel.stopRow, `Last stop: ${new Date(lastStop.at).toLocaleString()} · ${lastStop.reason || 'manual stop'} · hold ${shortWait(lastStop.holdMs)}`
          + (lastStop.clearedAt ? ` · cleared manually at ${new Date(lastStop.clearedAt).toLocaleTimeString()}` : ' · hold elapsed')
          + (kind.label === 'ban' ? ' · the account is blocked; it will not retry.' : ''));
      }

      // Breakdown of the last stops, not just the last one: DQ, limit and manual
      // are the three causes that mix when deciding whether one can run
      // again. The short window keeps an old day from painting tonight.
      const stopMix = stopHistorySummary();
      const stopMixParts = ['DQ', 'limit', 'manual', 'ban', 'results']
        .filter((kind) => stopMix.counts[kind] > 0)
        .map((kind) => `${kind} ${stopMix.counts[kind]}`);
      setHidden(qpanel.stopHistoryRow, stopMix.total === 0);
      if (stopMix.total) {
        setText(qpanel.stopHistory, stopMixParts.join(' · '));
        setTitle(qpanel.stopHistoryRow, `Last ${stopMix.total} stop${stopMix.total === 1 ? '' : 's'} in ${STOP_HISTORY_DAYS} days: `
          + stopMixParts.join(', ')
          + '. Local history, kept only in this browser.');
      }

      // Last queue decision: the jump to the garage was explained only in the
      // console, which disappears on navigation. Fifteen minutes is how long it takes
      // to return to the tab and wonder what happened.
      const why = store.get(WHY, null);
      const whyFresh = Boolean(why && why.text && Number.isFinite(why.at) && Date.now() - why.at < 900000);
      setHidden(qpanel.whyRow, !whyFresh);
      if (whyFresh) {
        setText(qpanel.why, why.text);
        setTitle(qpanel.whyRow, `${why.text} (${clockText(why.at)})`);
      }

      // `info`, not `session`: the latter is the module run object.
      const info = sessionInfo();
      setText(qpanel.session, info.text);
      setTitle(qpanel.session, info.title);
      setWarn(qpanel.session, String(info.warn));

      const renewedAt = Number(store.get('refreshAt', 0)) || 0;
      setHidden(qpanel.renewedRow, !renewedAt);
      if (renewedAt) {
        const age = Math.max(0, Date.now() - renewedAt);
        setText(qpanel.renewed, age < 45000 ? 'just now' : `${sessionClockText(age)} ago`);
        setTitle(qpanel.renewed, `Last automatic renewal: ${new Date(renewedAt).toLocaleTimeString()} (kept for this tab only).`);
      }

      // The garage lives in a shadow root: findButton searches document and does not
      // sees it, so "Race Now" always came out disabled and without being the
      // primary action. The panel button is the one on this page.
      const raceButton = qpanel.raceBtn || findButton((label) => label.includes('race now'));
      const context = deriveGarageContext({
        social,
        banned: terminalBan,
        signed,
        offline: !onlineNow(),
        activeStop,
        reason: activeStop && lastStop ? lastStop.reason : '',
        banCleared: banClearHeld(),
        hasRetry,
        retryText: sessionClockText(retryLeft),
        gates: gates.map((gate) => ({ ...gate, leftText: shortWait(gate.left) })),
        boxReady: boxText === 'ready now',
        armed,
      });
      const primary = garagePrimaryFor(context, {
        box: true,
        resume: true,
        retry: hasRetry,
        race: Boolean(armed && raceButton && !raceButton.disabled),
      });
      if (qpanel.panel.dataset.context !== context.key) qpanel.panel.dataset.context = context.key;
      if (qpanel.context && qpanel.context.dataset.context !== context.key) {
        qpanel.context.dataset.context = context.key;
      }
      setText(qpanel.contextTitle, context.title);
      setText(qpanel.contextDetail, context.detail);
      setText(qpanel.contextPill, context.pill);
      const primaryButton = primary === 'box' ? qpanel.boxBtn
        : primary === 'resume' ? qpanel.resumeBtn
          : primary === 'retry' ? qpanel.retryBtn
            : primary === 'race' ? qpanel.raceBtn
              : null;
      // Removing and re-adding the class on the same button was one DOM
      // write per heartbeat with the panel still; only the one that changes is touched.
      for (const button of [qpanel.afkBtn, qpanel.boxBtn, qpanel.raceBtn, qpanel.stopBtn, qpanel.resumeBtn, qpanel.retryBtn]) {
        if (button && button !== primaryButton && button.classList.contains('primary')) {
          button.classList.remove('primary');
        }
      }
      if (primaryButton && !primaryButton.classList.contains('primary')) {
        primaryButton.classList.add('primary');
      }
      // The main action always sits first and takes the full row. Moving it
      // only when the primary changes keeps the other buttons still.
      if (primaryButton && qpanel.acts && qpanel.acts.firstElementChild !== primaryButton) {
        qpanel.acts.insertBefore(primaryButton, qpanel.acts.firstElementChild);
      }

      setText(qpanel.race, raceNowText());
      if (qpanel.race.dataset.cancel !== (raceNowTimer ? '1' : '0')) {
        qpanel.race.dataset.cancel = raceNowTimer ? '1' : '0';
      }
      const total = raceNowDelay || 1;
      const leftMs = Math.max(0, raceNowAt - Date.now());
      const progress = raceNowTimer ? Math.max(0, Math.min(100, (1 - leftMs / total) * 100)) : 0;
      const progressText = String(Math.round(progress));
      if (qpanel.raceRow.style.getPropertyValue('--race-progress') !== progressText) {
        qpanel.raceRow.style.setProperty('--race-progress', progressText);
      }
      const raceDisabled = !(armed && raceButton);
      if (qpanel.raceBtn.disabled !== raceDisabled) qpanel.raceBtn.disabled = raceDisabled;
    }

    // The panel already exists: from here the rest of the script can request its
    // repaint without mounting it again or knowing the internal refs.
    paintGarageHook = paintGaragePanel;

    // The top window does not always expose the frame debug API,
    // but it does receive the race panel storage events. This second
    // bridge keeps the caps and hours up to date without reloading.
    addEventListener('storage', (event) => {
      const key = event.key;
      if (!key) return;
      // Day off clearing removes the key, so it is read before the empty-value
      // guard below: a cleared date must reach the garage too.
      if (key === KEYS.dayOff) {
        session.dayOff = dayOffKey(event.newValue);
        paintGaragePanel();
        if (session.activeOn) scheduleActiveResume();
        return;
      }
      if (!event.newValue) return;
      if (key === KEYS.prefs) {
        // The AFK/keep-alive change arrives from the iframe or another tab. The
        // main listener already updated CONFIG; here the garage is repainted and,
        // if the tab is hidden, the Worker heartbeat starts without waiting
        // the slowed setInterval.
        let saved = null;
        try { saved = JSON.parse(event.newValue); } catch { return; }
        if (!saved) return;
        let prefsChanged = false;
        if (typeof saved.humanPauses === 'boolean') {
          const next = saved.humanPauses !== false;
          if (next !== (CONFIG.humanize.pauses !== false)) {
            CONFIG.humanize.pauses = next;
            if (typeof refreshPauseModel === 'function') refreshPauseModel();
            prefsChanged = true;
          }
        }
        if (typeof saved.useNitro === 'boolean' && (CONFIG.useNitro !== false) !== saved.useNitro) {
          CONFIG.useNitro = saved.useNitro;
          prefsChanged = true;
        }
        if (typeof saved.nitroStrategy === 'string'
          && normalizeNitroStrategy(CONFIG.nitroStrategy) !== normalizeNitroStrategy(saved.nitroStrategy)) {
          CONFIG.nitroStrategy = normalizeNitroStrategy(saved.nitroStrategy);
          prefsChanged = true;
        }
        if (typeof saved.breaks === 'boolean' && (CONFIG.breaks.enabled !== false) !== saved.breaks) {
          CONFIG.breaks.enabled = saved.breaks;
          prefsChanged = true;
        }
        if (typeof saved.challenges === 'boolean' && (CONFIG.challenges.enabled !== false) !== saved.challenges) {
          CONFIG.challenges.enabled = saved.challenges;
          prefsChanged = true;
        }
        if (typeof saved.notifications === 'boolean'
          && (CONFIG.notifications.enabled === true) !== saved.notifications) {
          CONFIG.notifications.enabled = saved.notifications;
          prefsChanged = true;
        }
        if (saved && (typeof saved.backgroundFarm === 'boolean' || typeof saved.keepAlive === 'boolean' || prefsChanged)) {
          paintGaragePanel();
          syncKeepAlive();
          // The top window survives race iframe reloads:
          // if it already had activation from an earlier click, its AudioContext is the
          // one that keeps the tab awake when the frame reloads. Without
          // activation it stays suspended and the next click unlocks it.
          if (CONFIG.queue.keepAlive === true && backgroundFarm()) primeKeepAlive();
          if (saved.backgroundFarm && document.visibilityState === 'hidden') loop();
        }
        return;
      }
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
      paintGaragePanel();
      if (session.activeOn) scheduleActiveResume();
    });

    // The bench and the console can repaint without waiting for the queue heartbeat.
    window.__ntaDebug = window.__ntaDebug || {};
    window.__ntaDebug.garagePaint = () => paintGaragePanel();
    // The bench checks the DQ modal priority without opening a race:
    // Garage must win even if "Try Again" appears earlier in the DOM.
    window.__ntaDebug.dqTarget = () => {
      const button = dqButton();
      return button ? normalize(button.textContent) : '';
    };





    function socialCountText(value, pending = socialCache.pending) {
      if (Number.isFinite(value)) return String(value);
      return pending ? '…' : '—';
    }

    let socialCache = { at: 0, data: null, pending: null, failedAt: 0, owner: '' };
    let socialRouteSeen = '';
    let socialWakeAt = 0;
    // Social read: it is not information that changes by the second and it is three GETs
    // per refresh. Two minutes of cache reduce traffic without leaving the view
    // frozen; opening the social tab forces a fresh read.
    const SOCIAL_TTL_MS = 120000;
    const SOCIAL_RETRY_MS = 120000;
    const SOCIAL_TIMEOUT_MS = 12000;

    function socialStatusText(cache = socialCache) {
      if (cache.pending) return 'Refreshing now.';
      const last = cache.at
        ? `Last checked ${shortWait(Math.max(1000, Date.now() - cache.at))} ago.`
        : 'Not checked yet.';
      return cache.failedAt ? `${last} The latest read failed; retrying.` : last;
    }

    function socialWake() {
      if (!socialPanelRoute()) return;
      const now = Date.now();
      if (now - socialWakeAt < 1500) return;
      socialWakeAt = now;
      refreshSocial(true).catch(() => {});
    }

    function socialSnapshot() {
      const profile = persistedSocial();
      const owner = socialOwner(profile);
      const current = socialCache.owner === owner;
      // If the account changed, the new profile fallback is shown and the
      // previous account counters are ignored until the next GET.
      const cached = current ? (socialCache.data || {}) : {};
      return {
        current,
        pending: current && Boolean(socialCache.pending),
        friends: Number.isFinite(cached.friends) ? cached.friends : profile.friends,
        online: Number.isFinite(cached.online) ? cached.online : null,
        requests: Number.isFinite(cached.requests) ? cached.requests : null,
        teamTag: profile.teamTag,
        teamRole: profile.teamRole,
      };
    }



    function paintSocialRows(social) {
      if (!qpanel) return;
      const snapshot = socialSnapshot();
      const rows = [
        [qpanel.socialFriendsRow, qpanel.socialFriends],
        [qpanel.socialOnlineRow, qpanel.socialOnline],
        [qpanel.socialRequestsRow, qpanel.socialRequests],
        [qpanel.socialTeamRow, qpanel.socialTeam],
        [qpanel.socialUpdatedRow, qpanel.socialUpdated],
      ];
      for (const [row] of rows) {
        setHidden(row, !social);
      }
      if (!social) return;

      const cache = snapshot.current
        ? socialCache
        : { at: 0, pending: null, failedAt: 0 };
      setSocialText(qpanel.socialFriends, socialCountText(snapshot.friends, snapshot.pending));
      setSocialText(qpanel.socialOnline, socialCountText(snapshot.online, snapshot.pending));
      setSocialText(qpanel.socialRequests, socialCountText(snapshot.requests, snapshot.pending));
      setSocialText(qpanel.socialTeam, snapshot.teamTag
        ? `[${snapshot.teamTag}]${snapshot.teamRole ? ` · ${snapshot.teamRole}` : ''}`
        : (signedIn() ? 'none' : '—'));
      const age = cache.at
        ? `${shortWait(Math.max(1000, Date.now() - cache.at))} ago`
        : '';
      setSocialText(qpanel.socialUpdated, snapshot.pending
        ? 'refreshing…'
        : (cache.failedAt ? (age ? `${age} · retry` : 'failed') : (age || '—')));

      const status = socialStatusText(cache);
      setSocialTitle(qpanel.socialFriendsRow,
        `Friends on this account. Read-only: the panel never adds or removes friends. ${status}`);
      setSocialTitle(qpanel.socialOnlineRow,
        `Friends online right now. Read-only; the panel does not invite or message anyone. ${status}`);
      setSocialTitle(qpanel.socialRequestsRow,
        `Pending friend requests. Read-only; the panel never accepts or denies them. ${status}`);
      setSocialTitle(qpanel.socialTeamRow,
        `Team tag and role from your profile. Read-only; the panel never invites, applies or leaves. ${status}`);
      setSocialTitle(qpanel.socialUpdatedRow,
        `Last read status for the three GET requests. ${status}`);
    }

    // Three GETs without side effects: total friends, online friends and requests. The
    // panel has no path to accept/deny/invite/send. If a
    // request fails, the profile fallback is kept and retried later.
    async function refreshSocial(force = false) {
      if (!socialPanelRoute()) return;
      // The three GETs are retried when back online; offline they would only fill
      // the failure cache and leave the panel in "retry" for no reason.
      if (!onlineNow()) return;
      const now = Date.now();
      const profile = persistedSocial();
      const owner = socialOwner(profile);
      if (socialCache.owner !== owner) {
        // The old request may still be alive, but its result is discarded
        // when the owner no longer matches. The pending is released so
        // the new account does not wait the previous one 12 s.
        socialCache = { at: 0, data: null, pending: null, failedAt: 0, owner };
      }
      if (document.hidden && !force) return;
      if (socialCache.pending) return socialCache.pending;
      if (!force && socialCache.data && now - socialCache.at < SOCIAL_TTL_MS) return;
      if (!force && socialCache.failedAt && now - socialCache.failedAt < SOCIAL_RETRY_MS) return;

      if (!socialCache.data) {
        socialCache.data = { friends: profile.friends, online: null, requests: null };
      }

      const pending = (async () => {
        const token = readToken();
        // A hung GET cannot leave the panel in "refreshing" forever.
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), SOCIAL_TIMEOUT_MS) : null;
        const headers = { accept: 'application/json, text/plain, */*' };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
          const claims = jwtClaims(token);
          if (claims && claims.sub) headers['x-uid'] = String(claims.sub);
        }

        const stamp = Date.now();
        const read = async (url) => {
          try {
            const response = await fetch(url, {
              method: 'GET',
              credentials: 'include',
              headers,
              cache: 'no-store',
              signal: controller ? controller.signal : undefined,
            });
            if (!response.ok) return null;
            return await response.json();
          } catch {
            return null;
          }
        };

        let all;
        let online;
        let requests;
        try {
          [all, online, requests] = await Promise.all([
            read(`/api/v2/friends?_=${stamp}`),
            read(`/api/v2/friends?online=1&_=${stamp}`),
            read(`/api/v2/friend-requests?r=${stamp}`),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }

        const countValues = (body) => {
          const results = body && body.results;
          return Array.isArray(results && results.values) ? results.values.length : null;
        };
        const countRequests = (body) => {
          const results = body && body.results;
          if (Array.isArray(results && results.requests)) return results.requests.length;
          const total = Number(results && results.totalRecords);
          return Number.isFinite(total) ? total : null;
        };

        // A response from an account that is no longer active cannot
        // replace the new account counters.
        if (socialCache.owner !== owner) return;

        const next = {
          friends: countValues(all),
          online: countValues(online),
          requests: countRequests(requests),
        };
        if (next.friends === null && next.online === null && next.requests === null) {
          socialCache.failedAt = Date.now();
        } else {
          socialCache.data = next;
          socialCache.at = Date.now();
          socialCache.failedAt = 0;
        }
      })();

      socialCache.pending = pending;
      try {
        await pending;
      } catch {
        // An unexpected error must not remain as an unhandled rejection in a
        // fire-and-forget call from the heartbeat.
        if (socialCache.owner === owner) socialCache.failedAt = Date.now();
      } finally {
        if (socialCache.pending === pending) socialCache.pending = null;
        if (socialPanelRoute()) paintGaragePanel();
      }
    }

    function syncGaragePanel() {
      if (!panelRoute() || !document.body) {
        if (qpanel) qpanel.host.style.display = 'none';
        if (!socialPanelRoute()) socialRouteSeen = '';
        return;
      }

      if (!qpanel) buildGaragePanel();
      qpanel.host.style.display = '';

      // Friends/Team: the same panel is painted, but the queue is not touched. Without
      // this cut, entering /friends could arm AUTO and open a race
      // from a screen that was only supposed to show data.
      if (!garagePanelRoute()) {
        if (socialRouteSeen !== location.pathname) {
          socialRouteSeen = location.pathname;
          refreshSocial(true).catch(() => {});
        } else {
          refreshSocial().catch(() => {});
        }
        paintGaragePanel();
        return;
      }
      socialRouteSeen = '';

      // The garage is the only place from which the queue opens a race, and the bot
      // stopped after a redirect (DQ, reload, return from the garage) should not
      // stay mute without the reason being visible. AUTO is entered once per
      // visit: the MODE chip can still turn it off and is respected until
      // you enter again. The start is not instant: "Race Now" keeps its
      // human delay of CONFIG.queue.raceNowDelayMs (2.6-7 s).
      // The retention after a stop has already expired and the mode is still AUTO:
      // arming is evaluated again. The "already looked" mark lasted as long as the
      // page, so after the 10 min retention the garage stayed
      // off until you reloaded, no matter how expired the cooldown was.
      // expired. "Race Now" bounces still slow it.
      // A live typer that still says "stopped" also stops re-arming: if
      // the frame survives navigation, arming here would open a race that
      // nobody is going to type (DQ for inactivity, the one this avoided).
      const liveTyper = typerState();

      if (garageAutoDone && !isArmed() && signedIn()
        && !banClearHeld() && !stoppedRecently() && !(liveTyper && liveTyper.stopped)
        && raceNowBounces() < CONFIG.queue.raceNowBounceMax) {
        garageAutoDone = false;
      }

      if (!garageAutoDone) {
        garageAutoDone = true;

        // Guest: arming here only served to press "Race Now" and return to
        // the same page in a loop, on top of the login screen.
        if (!signedIn()) {
          setArmed(false);
          signedOutNoted = true;
          queueWhy('Garage: signed out; the queue stays waiting until you log in.');
        } else {
          if (terminalBanActive()) {
            setArmed(false);
            queueWhy('Garage: terminal account ban; clear the stop manually before racing again.');
          } else if (banClearHeld()) {
            setArmed(false);
            queueWhy('Garage: terminal ban stop cleared; the queue stays paused until you press Resume.');
          } else if (stoppedRecently()) {
            // Stopped on purpose a moment ago (run cap or Esc): it
            // respects the retention and re-arms by itself when it expires. Without this, the
            // garage would open another race instantly and the server would
            // would disqualify for inactivity.
            setArmed(false);
            const stop = stoppedInfo();
            const hold = Math.min(Number(stop && stop.holdMs) || 0, 24 * 3600000) || CONFIG.queue.stopHoldMs;
            const left = stop ? Math.max(0, stop.at + hold - Date.now()) : 0;
            queueWhy(`Garage: stopped${stop && stop.reason ? ` (${stop.reason})` : ''} · ${shortWait(left)} left. Press Resume or Alt+A to start now.`);
          } else if (!isArmed()) {
            // With "Race Now" bouncing it no longer arms: turning it on again only
            // repeated the click that leads to no race.
            if (raceNowBounces() >= CONFIG.queue.raceNowBounceMax) {
              queueWhy('Garage: «Race Now» is not sticking; the queue waits until you press Alt+A.');
            } else {
              setArmed(true);
              queueWhy('Garage: queue armed (AUTO).');
            }
          }
        }
      }

      paintGaragePanel();
    }

    // The site's own call: POST /api/v2/players/receive-cash. It returns the
    // pending gifts and marks them received, so the profile card does not show
    // them again. The request uses the same headers as the Mystery Box API.
    async function claimGiftByApi() {
      if (giftApiInFlight) return false;
      giftApiInFlight = true;
      const token = readToken();
      const headers = {
        accept: 'application/json, text/plain, */*',
        'content-type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        const claims = jwtClaims(token);
        if (claims && claims.sub) headers['x-uid'] = String(claims.sub);
      }

      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), CONFIG.gifts.apiTimeoutMs) : null;
      try {
        const response = await fetch('/api/v2/players/receive-cash', {
          method: 'POST', credentials: 'include', headers,
          signal: controller ? controller.signal : undefined,
        });
        const status = response.status;
        if (!response.ok) {
          giftApiSchedule(CONFIG.gifts.apiRetryMs);
          queueLog(`Cash gift: HTTP ${status}; trying later.`);
          return false;
        }
        let body = null;
        try { body = await response.json(); } catch { /* 200 without a body */ }
        const list = Array.isArray(body)
          ? body
          : (body && Array.isArray(body.results) ? body.results : (body && Array.isArray(body.data) ? body.data : []));
        if (!list.length) {
          giftApiSchedule(CONFIG.gifts.apiCheckMs);
          return false;
        }
        const summary = cashGiftSummary(list);
        giftApiSchedule(CONFIG.gifts.apiCheckMs);
        queueLog(`Cash gift claimed: ${summary}.`);
        storeNotice(`Cash gift claimed: ${summary}.`);
        return true;
      } catch (error) {
        giftApiSchedule(CONFIG.gifts.apiRetryMs);
        queueLog(`Cash gift: network error (${error && error.message ? error.message : 'unknown'}); trying later.`);
        return false;
      } finally {
        giftApiInFlight = false;
        if (timer) clearTimeout(timer);
      }
    }

    // While a race is live there is no profile card to click. Ask the site for
    // pending gifts at most once per apiCheckMs; the queue tick keeps running.
    async function handleCashGiftApi() {
      if (!CONFIG.gifts || CONFIG.gifts.apiFallback === false) return false;
      if (!onlineNow() || !signedIn()) return false;
      if (location.pathname === '/login' || location.pathname.startsWith('/login/')) return false;
      if (giftApiInFlight || !giftApiDue()) return false;
      const state = typerState();
      const fresh = Boolean(state) && Date.now() - (Number(state.at) || 0) < 2000;
      const racing = Boolean(fresh && !state.stopped && state.typing);
      if (!racing) return false;
      if (cashGiftModal(modalText())) return false;
      return runTabAction('cash gift', () => {
        if (!giftApiDue()) return false;
        giftApiSchedule(CONFIG.gifts.apiCheckMs);
        claimGiftByApi().catch(() => { /* the next tick retries */ });
        return true;
      });
    }

    function clearRelogin() {
      if (reloginTimer) {
        clearLater(reloginTimer);
        reloginTimer = null;
      }
    }

    /* ---- proactive token renewal ---- */

    function refreshSessionBeforeExpiry() {
      if (!CONFIG.queue.sessionRefreshBeforeMs) return false;

      // Only on home and garage. Reloading /race during the countdown (without
      // keys yet, without a "live" race) would abort the race, and on /login there is no
      // session to renew. There the safety net is the site notice.
      const path = location.pathname;
      if (!(path === '/' || path === '/garage' || path.startsWith('/garage/'))) return false;

      const exp = tokenExpiryAt();
      if (!exp) return false;

      const left = exp - Date.now();
      if (left <= 0 || left > CONFIG.queue.sessionRefreshBeforeMs) return false;

      // One reload per token: if the server did not issue a new one, insisting on
      // every heartbeat would reload the page in a loop.
      if (store.get('refreshExp', 0) === exp) return false;

      const state = typerState();
      if (state && !state.stopped && (state.typing || state.chars > 0)) return false;

      store.set('refreshExp', exp);
      // The panel shows this mark as "renewed …": it is the last time the
      // queue itself reloaded the page to refresh the token.
      store.set('refreshAt', Date.now());
      queueLog(`Session token expires in ${Math.round(left / 1000)} s: reloading to renew it (no race on screen).`);
      storeNotice('Session renewed a moment before it expired (page reload).');
      location.reload();
      return true;
    }

    /* ---- SPA navigation ---- */

    function onNavigate() {
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      // The new page may bring a CAPTCHA: the next cycle is not waited for
      // 3 s to look at it.
      captchaScanAt = 0;
      queueLog(`Route: ${location.pathname}`);
      if (typeof leagueOnRoute === 'function') leagueOnRoute();
      // Every garage visit enters AUTO again: if the bot came from
      // a previous screen turned off, here it must be able to start by itself.
      garageAutoDone = false;
      captchaHandled = false;
      redirecting = false;
      loggedOutNoted = false;
      reloginGaveUp = false;
      loginReloadGaveUp = false;
      dqPressAt = 0;
      dqPressTries = 0;
      if (dqPressTimer) {
        clearLater(dqPressTimer);
        dqPressTimer = null;
      }
      noteProgress();
      clearIdleTimer();
      clearContinue();
      clearRaceNow();
      clearRelogin();
      // The login appointment is not lost on navigation: if it is still pending it is
      // restored on this page and, when it expires, it goes back to /login by itself.
      restoreLoginRetry();
      for (const key of Object.keys(lastPress)) delete lastPress[key];
    }

    function hookHistory() {
      for (const method of ['pushState', 'replaceState']) {
        const original = history[method];
        if (typeof original !== 'function' || original.__ntQueueHooked) continue;
        const patched = function (...args) {
          const result = original.apply(this, args);
          setTimeout(loop, 0);
          return result;
        };
        patched.__ntQueueHooked = true;
        history[method] = patched;
      }
      addEventListener('popstate', loop, true);
      addEventListener('hashchange', loop, true);
    }

    /* ---- bucle ---- */

    // Without a session there is nothing to automate: it is disarmed so the queue does not
    // try to open races if you return to the garage without logging in.
    function noteLoggedOut() {
      if (loggedOutNoted) return;
      loggedOutNoted = true;
      setArmed(false);
      queueLog('Session closed (timeout): you need to sign in again.');
    }

    /* ---- automatic re-login (one-click SSO) ---- */
    // When the session notice really expires, the app leaves the tab on
    // /login with #timeout-... and the bot was left staring at the screen: the run
    // died there. If the bot was working at that moment, the button of the
    // configured provider is pressed (ClassLink by default: "Log In with ClassLink") and,
    // on return, the queue resumes the races.
    //
    // Only the configured provider is pressed and never username/password: logging in
    // through another SSO could open a different account, and writing credentials
    // from a userscript is not something this script does. If the provider asks
    // for something (choose account, password, captcha), the screen is left as is.

    const SSO_LABEL = {
      google: 'Google',
      classlink: 'ClassLink',
      clever: 'Clever',
    };

    // How long the last login is remembered. After that time it returns to
    // the CONFIG provider: an old habit must not decide forever.
    const LAST_LOGIN_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
    const LOGIN_MEMORY_KEY = 'ntQueue:lastLogin';

    function savedLogin() {
      try {
        const raw = disk.get(LOGIN_MEMORY_KEY, '');
        const saved = raw ? JSON.parse(raw) : null;
        return saved && typeof saved === 'object' ? saved : null;
      } catch {
        return null;
      }
    }

    function lastLoginMethod() {
      const saved = savedLogin();
      if (!saved) return null;
      const at = Number(saved.at);
      if (!Number.isFinite(at) || Date.now() - at > LAST_LOGIN_MAX_AGE) return null;
      if (saved.method === 'manual') return 'manual';
      return SSO_LABEL[saved.method] ? saved.method : null;
    }

    function configuredSsoProvider() {
      const wanted = String(CONFIG.queue.sso || 'google').toLowerCase();
      return SSO_LABEL[wanted] ? wanted : 'google';
    }

    // null = the last login was manual: no SSO is pressed by itself.
    function autoSsoProvider() {
      const remembered = lastLoginMethod();
      if (remembered === 'manual') return null;
      return remembered || configuredSsoProvider();
    }

    function ssoProvider() {
      return autoSsoProvider() || configuredSsoProvider();
    }

    function noteManualRelogin() {
      if (reloginManualNoted) return;
      reloginManualNoted = true;
      queueLog('Session dropped: the last sign-in used the username and password form; the bot will not press an SSO by itself.');
      storeNotice('Session closed: sign in yourself (last time you used the login form); the bot resumes after.');
      if (typeof notifyUser === 'function') {
        notifyUser('Nitro Wraith: sign in needed', 'The last sign-in used the password form, so the bot will not press an SSO by itself. Sign in and the bot resumes.', 'signin');
      }
    }

    const isSignUpLabel = (text) => /sign ?up|register/.test(text);


    // Only the login button: if the screen also had "Sign up with
    // Google", pressing that would open another account.
    function findLoginButton(name) {
      const button = findButton((text) => !isSignUpLabel(text) && text.includes(name) && text.includes('log in'))
        || findButton((text) => !isSignUpLabel(text) && text.includes(name));
      if (button) return button;

      for (const el of document.querySelectorAll('input[type="button"], input[type="submit"]')) {
        const label = controlLabel(el);
        if (!label || isSignUpLabel(label) || !label.includes(name)) continue;
        if (usable(el)) return el;
      }
      return null;
    }

    // Provider and button that would be used now. If there is a remembered SSO, that
    // one rules and is NEVER changed for another: pressing a different provider could open
    // an account that is not yours. If its button is not there, it waits and reloads.
    // CONFIG decides only when there is no memory (first use or expired
    // memory) or when the last login was the form.
    function resolveLoginTarget() {
      const provider = autoSsoProvider();
      if (!provider) return { provider: null, manual: true, button: null, label: null };

      return {
        provider,
        manual: false,
        button: findLoginButton(provider),
        label: SSO_LABEL[provider],
      };
    }


    const LOGIN_RELOAD_KEY = 'loginReloads';
    // The retry date lives in sessionStorage: it survives a reload of
    // the same tab and lets the garage panel show the real
    // countdown even if the queue has navigated away from /login.
    const LOGIN_RETRY_KEY = 'loginRetryAt';

    function loginReloadBudget() {
      const saved = store.get(LOGIN_RELOAD_KEY, []);
      const now = Date.now();
      return Array.isArray(saved)
        ? saved.filter((at) => Number.isFinite(Number(at)) && now - Number(at) < CONFIG.queue.loginReloadWindowMs)
        : [];
    }

    function canReloadLogin() {
      return loginReloadBudget().length < CONFIG.queue.loginReloadMax;
    }

    // Small notice in the corner of /login while the bot reloads an
    // expired screen. Only the buttons capture the pointer; the rest of the
    // notice lets clicks through to the page. `Cancel` returns the screen to the
    // human until it navigates, and `Reload now` does not wait for the rest.
    function hideLoginCancelledNotice() {
      if (loginCancelledTimer) {
        clearLater(loginCancelledTimer);
        loginCancelledTimer = null;
      }
      if (!loginCancelledNotice) return;
      loginCancelledNotice.remove();
      loginCancelledNotice = null;
    }

    function hideLoginRefreshBadge() {
      hideLoginCancelledNotice();
      if (loginRefreshTick) {
        clearInterval(loginRefreshTick);
        loginRefreshTick = null;
      }
      if (!loginRefreshBadge) return;
      loginRefreshBadge.remove();
      loginRefreshBadge = null;
    }

    function loginRefreshDetail(label) {
      const left = loginReloadAt ? Math.max(0, loginReloadAt - Date.now()) : 0;
      const total = CONFIG.queue.loginReloadMax;
      const remaining = Math.max(0, total - loginReloadBudget().length);
      const budget = `${remaining}/${total} reload${total === 1 ? '' : 's'} left`;
      return left > 0
        ? `Reloading to sign in with ${label} in ${Math.round(left / 1000)}s… · ${budget}`
        : `Reloading to sign in with ${label}… · ${budget}`;
    }

    function paintLoginRefreshBadge() {
      if (!loginRefreshBadge || !loginRefreshBadge.isConnected) return;
      const label = loginRefreshBadge.dataset.ntaLoginRefreshLabel || '';
      const detail = loginRefreshBadge.querySelector('[data-nta-login-refresh-body]');
      if (detail) detail.textContent = loginRefreshDetail(label);
    }

    function ensureLoginRefreshTick() {
      if (loginRefreshTick || !loginReloadAt) return;
      loginRefreshTick = setInterval(() => {
        if (!loginRefreshBadge || !loginRefreshBadge.isConnected) {
          hideLoginRefreshBadge();
          return;
        }
        paintLoginRefreshBadge();
        if (!loginReloadAt || Date.now() >= loginReloadAt) {
          clearInterval(loginRefreshTick);
          loginRefreshTick = null;
        }
      }, 250);
    }

    function cancelLoginRefresh() {
      loginManualHold = true;
      loginHumanAt = Date.now();
      clearLoginRetry();
      if (loginReloadTimer) {
        clearLater(loginReloadTimer);
        loginReloadTimer = null;
      }
      loginReloadAt = 0;
      hideLoginRefreshBadge();
      showLoginCancelledNotice();
      queueLog('Login: automatic refresh cancelled; the login screen is yours until you leave it.');
    }

    // Cancel does not leave a mute gap: the notice disappears, but the
    // confirmation that the bot will not reload or press SSO stays for a few seconds.
    function showLoginCancelledNotice(
      text = 'Auto-refresh off. Sign in manually; the bot will wait on this screen.',
      marker = 'cancelled',
      ttl = 6000,
    ) {
      if (!document.body) return;
      hideLoginCancelledNotice();
      const notice = document.createElement('div');
      notice.dataset.ntaLoginStatus = marker;
      if (marker === 'cancelled') notice.dataset.ntaLoginCancelled = '1';
      notice.setAttribute('role', 'status');
      notice.setAttribute('aria-live', 'polite');
      notice.setAttribute('aria-atomic', 'true');
      const accent = marker === 'budget' ? '#e7c66a' : '#8fe3b3';
      notice.style.cssText = [
        'position:fixed',
        'right:16px',
        'bottom:16px',
        'z-index:2147483647',
        'box-sizing:border-box',
        'max-width:min(320px, calc(100vw - 32px))',
        'padding:10px 12px',
        'border:1px solid rgba(255,255,255,.22)',
        `border-left:3px solid ${accent}`,
        'border-radius:10px',
        'background:rgba(18,20,24,.97)',
        'color:#dfe9e3',
        'font:600 12px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
        'letter-spacing:.01em',
        'pointer-events:none',
      ].join(';');
      notice.textContent = text;
      document.body.appendChild(notice);
      loginCancelledNotice = notice;
      loginCancelledTimer = later(() => {
        loginCancelledTimer = null;
        if (loginCancelledNotice) {
          loginCancelledNotice.remove();
          loginCancelledNotice = null;
        }
      }, ttl);
    }

    function showLoginRefreshBadge(label) {
      if (!document.body) return;
      if (loginRefreshBadge && loginRefreshBadge.isConnected) {
        loginRefreshBadge.dataset.ntaLoginRefreshLabel = label;
        paintLoginRefreshBadge();
        ensureLoginRefreshTick();
        return;
      }

      const badge = document.createElement('div');
      badge.dataset.ntaLoginRefresh = '1';
      badge.dataset.ntaLoginRefreshLabel = label;
      badge.setAttribute('role', 'status');
      badge.setAttribute('aria-live', 'polite');
      badge.style.cssText = [
        'position:fixed',
        'right:16px',
        'bottom:16px',
        'z-index:2147483647',
        'box-sizing:border-box',
        'max-width:min(320px, calc(100vw - 32px))',
        'padding:10px 12px',
        'border:1px solid rgba(143,227,179,.34)',
        'border-radius:10px',
        'background:rgba(14,18,24,.96)',
        'color:#eaf2ee',
        'font:600 12px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
        'letter-spacing:.01em',
        'pointer-events:none',
      ].join(';');
      const title = document.createElement('div');
      title.textContent = 'Session expired';
      title.style.cssText = 'margin-bottom:2px;color:#8fe3b3;font-size:10px;letter-spacing:.09em;text-transform:uppercase';
      const detail = document.createElement('div');
      detail.dataset.ntaLoginRefreshBody = '1';
      detail.textContent = loginRefreshDetail(label);
      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:6px;margin-top:8px;pointer-events:none';
      const reload = document.createElement('button');
      reload.type = 'button';
      reload.dataset.ntaLoginRefreshReload = '1';
      reload.textContent = 'Reload now';
      reload.style.cssText = 'pointer-events:auto;cursor:pointer;border:1px solid rgba(143,227,179,.5);border-radius:6px;background:#1c6b45;color:#f2fff7;font:700 11px/1 inherit;padding:6px 8px';
      reload.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (loginReloadTimer) {
          clearLater(loginReloadTimer);
          loginReloadTimer = null;
        }
        loginReloadAt = 0;
        queueLog('Login: reloading now from the on-page notice.');
        hideLoginRefreshBadge();
        location.reload();
      });
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.dataset.ntaLoginRefreshCancel = '1';
      cancel.textContent = 'Cancel';
      cancel.style.cssText = 'pointer-events:auto;cursor:pointer;border:1px solid rgba(255,255,255,.22);border-radius:6px;background:transparent;color:#dfe9e3;font:600 11px/1 inherit;padding:6px 8px';
      cancel.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        cancelLoginRefresh();
      });
      actions.append(reload, cancel);
      badge.append(title, detail, actions);
      document.body.appendChild(badge);
      loginRefreshBadge = badge;
      ensureLoginRefreshTick();
    }


    // The short budget prevents a reload loop, but must not turn
    // login into a definitive stop: after a few minutes the same remembered SSO
    // is tried again, without writing credentials or changing
    // provider. So a network drop or a slow SSO does not require you to be there.
    function clearLoginRetry() {
      if (loginRetryTimer) {
        clearLater(loginRetryTimer);
        loginRetryTimer = null;
      }
      loginRetryAt = 0;
      store.remove(LOGIN_RETRY_KEY);
    }

    // It runs when the wait expires. If the tab is no longer on /login,
    // it enters it again: SSO can only be pressed there. It is a
    // normal navigation, not a click or a credential.
    function fireLoginRetry() {
      store.remove(LOGIN_RETRY_KEY);
      if (loginManualHold) return;
      if (signedIn()) {
        clearLoginRetry();
        return;
      }
      if (loginHumanAt && Date.now() - loginHumanAt < CONFIG.queue.loginHumanHoldMs) {
        scheduleLoginRetry();
        return;
      }

      // The SSO is given margin again. The pending is renewed so the
      // correct return also re-arms the queue.
      store.remove(LOGIN_RELOAD_KEY);
      store.set('reloginAttempts', 0);
      store.set('reloginPending', { at: Date.now(), afk: true });
      reloginGaveUp = false;
      loginReloadGaveUp = false;
      loginSeenAt = 0;
      loginRecoveryCleared = false;

      const label = SSO_LABEL[ssoProvider()];
      if (!location.pathname.startsWith('/login')) {
        // `navigate` ignores the order if another redirect is already in flight. The
        // appointment cannot be lost because of that: it is rescheduled short and retried
        // when the browser is free.
        if (redirecting) {
          queueLog('Login: retry due while another redirect is in flight; retrying in 1 min.');
          scheduleLoginRetry(60000);
          return;
        }
        queueLog(`Login: retry due; opening /login for ${label}.`);
        storeNotice(`Login retry: opening the sign-in screen for ${label}.`);
        navigate('/login');
        return;
      }

      queueLog(`Login: unattended retry for ${label} after the pause.`);
      storeNotice(`Retrying ${label} sign-in automatically.`);
      handleLoginPage();
    }

    // Moves the appointment forward from the garage panel. With a live session it only
    // removes the appointment; with a redirect in flight, fireLoginRetry reschedules it.
    // remembered provider is not touched and credentials are never written.
    function retryLoginNow() {
      if (!loginRetryAt) return false;
      if (signedIn()) {
        clearLoginRetry();
        queueLog('Login: session is already live; retry cancelled.');
        return true;
      }
      if (loginManualHold) {
        queueLog('Login: manual sign-in is in progress; the retry stays scheduled.');
        return false;
      }
      clearLoginRetry();
      queueLog('Login: retry moved up from the garage panel.');
      fireLoginRetry();
      return true;
    }

    // `at` allows restoring a saved date after a reload; without it the
    // schedules the full CONFIG.queue.loginRetryMs wait.
    function scheduleLoginRetry(delayMs = CONFIG.queue.loginRetryMs, at = 0) {
      if (loginRetryTimer || loginManualHold) return false;
      if (!(CONFIG.queue.loginRetryMs > 0) && !at) return false;

      const target = at > 0 ? Number(at) : Date.now() + Math.max(0, Number(delayMs) || 0);
      if (!Number.isFinite(target) || target <= 0) return false;

      const label = SSO_LABEL[ssoProvider()];
      loginRetryAt = target;
      store.set(LOGIN_RETRY_KEY, target);
      loginRetryTimer = later(() => {
        loginRetryTimer = null;
        loginRetryAt = 0;
        fireLoginRetry();
      }, Math.max(0, target - Date.now()));

      const left = Math.max(0, target - Date.now());
      queueLog(`Login: will retry ${label} automatically in ${Math.max(1, Math.round(left / 60000))} min.`);
      return true;
    }

    // A reload or navigation must not lose the appointment. If the date already
    // expired, the worker fires it immediately.
    function restoreLoginRetry() {
      if (loginRetryTimer || loginManualHold) return false;
      const at = Number(store.get(LOGIN_RETRY_KEY, 0)) || 0;
      if (!at) return false;
      if (signedIn()) {
        clearLoginRetry();
        return false;
      }
      return scheduleLoginRetry(0, at);
    }

    window.__ntaDebug.loginRetryArm = (ms = CONFIG.queue.loginRetryMs) => {
      clearLoginRetry();
      return scheduleLoginRetry(Math.max(0, Number(ms) || 0));
    };
    window.__ntaDebug.loginRetryCancel = () => {
      clearLoginRetry();
      return true;
    };
    window.__ntaDebug.loginRetryNow = () => retryLoginNow();

    // A stuck login (no button, or returning to /login after pressing SSO)
    // reloads itself. The budget lives in sessionStorage, so it survives
    // the reload and cannot become a loop.
    function reloadLoginPage(why) {
      if (loginReloadTimer) return;

      if (!canReloadLogin()) {
        loginReloadAt = 0;
        hideLoginRefreshBadge();
        if (!loginReloadGaveUp) {
          loginReloadGaveUp = true;
          queueLog(`Login: ${why}; the reload budget is spent, sign in yourself and the bot carries on.`);
          storeNotice('Login screen stuck (reloads spent): sign in yourself and the bot resumes.');
          showLoginCancelledNotice(
            `Auto-refresh paused: ${CONFIG.queue.loginReloadMax} reloads used. Sign in manually; the bot will wait on this screen.`,
            'budget',
            9000,
          );
          if (typeof notifyUser === 'function') {
            notifyUser('Nitro Wraith: sign in needed', 'The login screen is stuck and the reloads are spent. Sign in yourself and the bot resumes.', 'signin');
          }
        }
        scheduleLoginRetry();
        return;
      }

      const delay = humanDelay(CONFIG.queue.loginReloadDelayMs);
      loginReloadAt = Date.now() + delay;
      loginReloadTimer = later(() => {
        loginReloadTimer = null;
        loginReloadAt = 0;
        if (!location.pathname.startsWith('/login')) { hideLoginRefreshBadge(); return; }
        if (loginHumanAt && Date.now() - loginHumanAt < CONFIG.queue.loginHumanHoldMs) {
          hideLoginRefreshBadge();
          return;
        }

        const list = loginReloadBudget();
        list.push(Date.now());
        store.set(LOGIN_RELOAD_KEY, list.slice(-CONFIG.queue.loginReloadMax));
        noteFailure('login', why);
        queueLog(`Login: ${why}; reloading the page (${list.length}/${CONFIG.queue.loginReloadMax} in this window).`);
        storeNotice('Login screen stuck: reloading it to try the last sign-in again.');
        hideLoginRefreshBadge();
        location.reload();
      }, delay);

      queueLog(`Login: ${why}; reloading in ${Math.round(delay / 1000)}s.`);
    }

    window.__ntaDebug.loginTarget = () => {
      const target = resolveLoginTarget();
      return {
        provider: target.provider || null,
        manual: target.manual,
        button: target.button ? controlLabel(target.button) : null,
      };
    };
    window.__ntaDebug.loginTick = () => {
      handleLoginPage();
      return Boolean(reloginTimer);
    };
    window.__ntaDebug.loginScheduled = () => Boolean(reloginTimer);
    window.__ntaDebug.loginCancel = () => {
      clearRelogin();
      if (loginReloadTimer) {
        clearLater(loginReloadTimer);
        loginReloadTimer = null;
      }
      loginReloadAt = 0;
      loginManualHold = false;
      loginHumanAt = 0;
      hideLoginRefreshBadge();
      clearLoginRetry();
    };
    window.__ntaDebug.loginReloadPlan = () => ({ used: loginReloadBudget().length, can: canReloadLogin() });
    window.__ntaDebug.loginReloadPending = () => Boolean(loginReloadTimer);
    window.__ntaDebug.loginRetryPending = () => Boolean(loginRetryTimer);
    window.__ntaDebug.loginRetryIn = () => Math.max(0, loginRetryAt - Date.now());
    window.__ntaDebug.loginReason = (hash) => loginReasonFromHash(hash);
    window.__ntaDebug.queueArmed = () => isArmed();
    window.__ntaDebug.armedReset = () => {
      armedCache = null;
      lastArmedWrite = 0;
      store.remove('armedAt');
    };
    window.__ntaDebug.reloginResume = () => {
      resumeAfterRelogin();
      return { armed: isArmed(), pending: Boolean(store.get('reloginPending', null)) };
    };

    function clearReloginAttempts() {
      if (store.get('reloginAttempts', 0) !== 0) store.set('reloginAttempts', 0);
    }

    // A confirmed session settles the stuck-login budget: the
    // attempts, reloads and surrender notice. If the session drops again
    // within 30 min, the bot has margin again instead of asking
    // for help with the counter already spent. It is done once per load.
    function clearLoginRecovery() {
      if (loginRecoveryCleared) return;
      loginRecoveryCleared = true;
      clearReloginAttempts();
      store.remove(LOGIN_RELOAD_KEY);
      if (loginReloadTimer) {
        clearLater(loginReloadTimer);
        loginReloadTimer = null;
      }
      loginReloadAt = 0;
      loginReloadGaveUp = false;
      loginManualHold = false;
      hideLoginRefreshBadge();
      clearLoginRetry();
    }

    window.__ntaDebug.loginRecoveryClear = () => {
      loginRecoveryCleared = false;
      clearLoginRecovery();
      return {
        used: loginReloadBudget().length,
        attempts: Number(store.get('reloginAttempts', 0)) || 0,
        gaveUp: loginReloadGaveUp,
      };
    };

    function handleLoginPage() {
      // Cancelling the notice is an order for this load: it does not reload
      // or press an SSO again until the human navigates.
      if (loginManualHold) return;

      if (!loginSeenAt) {
        loginSeenAt = Date.now();
        // A new login enables cleanup again when the session is confirmed.
        loginRecoveryCleared = false;
      }

      // The reason comes in the hash (#timeout-2, #expired...): one line in the
      // log explains why this screen appeared without having to guess.
      const reason = loginReasonFromHash(location.hash);
      if (reason && reason !== loginReasonNoted) {
        loginReasonNoted = reason;
        queueLog(`Login page: ${reason}.`);
      } else if (!reason && !loginReasonNoted) {
        loginReasonNoted = 'manual';
        queueLog('Login page: no expiry marker; the bot still tries the last sign-in when you are not touching it.');
      }

      // SSO return (code/state in the URL): the session is being created. Nothing
      // is pressed here so the callback is not interrupted with a second attempt.
      if (/[?&](code|state)=/.test(location.search)) return;

      // "Always": the expiry hash is no longer required, nor that the bot was
      // armed. If you touched the screen recently you are left to finish; after
      // the rest, the bot takes over and tries the last login.
      if (loginHumanAt && Date.now() - loginHumanAt < CONFIG.queue.loginHumanHoldMs) return;

      const target = resolveLoginTarget();
      const manualLast = target.manual;
      const provider = target.provider || configuredSsoProvider();
      const label = SSO_LABEL[provider];

      if (!CONFIG.queue.autoRelogin) {
        noteLoggedOut();
        return;
      }

      // The site leaves /login#timeout-... when the session is no longer valid. Pressing
      // SSO on that dead screen does not return a session: first the
      // hash is removed and the page reloads; the next pass enters clean and presses SSO.
      if (/^#timeout\b/i.test(location.hash)) {
        if (location.hash !== loginTimeoutHash) {
          loginTimeoutHash = location.hash;
          queueLog(`Login: timeout page; refreshing before trying ${label}.`);
          try { history.replaceState(null, '', location.pathname + location.search); } catch { /* URL blocked */ }
        }
        if (!loginReloadTimer) reloadLoginPage('the login page carried a timeout marker');
        if (loginReloadTimer) {
          showLoginRefreshBadge(label);
          return;
        }
        // Without reload budget: SSO is tried on this screen and the
        // budget-spent notice stays visible meanwhile.
      }

      if (manualLast) {
        noteLoggedOut();
        noteManualRelogin();
        // A broken form (without a password field) cannot be submitted:
        // reloading it is the only thing that can unstick it.
        if (!loginFormPresent()) reloadLoginPage('the login form is missing');
        return;
      }

      const pending = store.get('reloginPending', null);
      const fresh = Boolean(pending) && Date.now() - pending.at < CONFIG.queue.reloginWindowMs;

      if (!fresh) {
        noteLoggedOut();
        store.set('reloginPending', { at: Date.now() });
        store.set('reloginAttempts', 0);
        reloginGaveUp = false;
        queueLog(`Session closed: trying to sign in again through ${label}.`);
        storeNotice(`Session closed: trying ${label} sign-in again.`);
      } else {
        noteLoggedOut();
      }

      if (reloginTimer || loginReloadTimer) return;

      const button = target.button;
      if (!button) {
        // The page does not paint the button (half frame, new markup): it
        // reloads to unstick it, with a budget so it does not loop.
        if (Date.now() - loginSeenAt >= CONFIG.queue.loginNoButtonMs) {
          reloadLoginPage(`the ${label} sign-in button is missing`);
        }
        return;
      }

      const attempts = store.get('reloginAttempts', 0);
      if (attempts >= CONFIG.queue.reloginMaxAttempts) {
        if (canReloadLogin()) {
          // SSO did not return a session: reload and retry instead of giving up.
          store.set('reloginAttempts', 0);
          reloadLoginPage(`${label} did not return a session after ${attempts} attempts`);
        } else if (!reloginGaveUp) {
          reloginGaveUp = true;
          queueLog(`${label} did not return a session after ${attempts} attempts and the login reloads are spent; sign in yourself and the bot carries on.`);
          storeNotice(`${label} did not return a session: sign in yourself and the bot resumes on its own.`);
          if (typeof notifyUser === 'function') {
            notifyUser('Nitro Wraith: sign in needed', `${label} did not return a session. Sign in yourself and the bot resumes on its own.`, 'signin');
          }
        }
        // After the short margin, another unattended attempt. It does not change SSO: if
        // the remembered one is not there or does not return a session, this invents no access.
        scheduleLoginRetry();
        return;
      }

      if (Date.now() - (lastPress.relogin || 0) < CONFIG.queue.reloginCooldownMs) return;

      const delay = humanDelay(CONFIG.queue.reloginDelayMs);
      reloginTimer = later(() => {
        reloginTimer = null;
        if (!button.isConnected) return;
        if (loginHumanAt && Date.now() - loginHumanAt < CONFIG.queue.loginHumanHoldMs) return;

        const n = store.get('reloginAttempts', 0) + 1;
        store.set('reloginAttempts', n);
        lastPress.relogin = Date.now();
        queueLog(`Login: pressing «${controlLabel(button)}» (attempt ${n}/${CONFIG.queue.reloginMaxAttempts}).`);
        dispatchClick(button);
      }, delay);

      queueLog(`Login: pressing «${controlLabel(button)}» in ${Math.round(delay / 1000)}s.`);
    }

    // Return from an automatic re-login: if the bot was running when the
    // session dropped, it is armed again so the queue resumes races by itself.
    function resumeAfterRelogin() {
      const pending = store.get('reloginPending', null);
      if (!pending) return;

      const attempts = store.get('reloginAttempts', 0);
      store.remove('reloginPending');
      // A manual login can arrive long after the bot gave up:
      // the queue is re-armed anyway within a reasonable margin. The short
      // window still measures the automatic attempts, not the human return.
      if (Date.now() - pending.at > CONFIG.queue.reloginResumeMs) return;

      clearReloginAttempts();
      store.remove(LOGIN_RELOAD_KEY);
      loginReloadGaveUp = false;
      loginSeenAt = 0;
      if (loginReloadTimer) {
        clearLater(loginReloadTimer);
        loginReloadTimer = null;
      }
      loginReloadAt = 0;
      loginManualHold = false;
      hideLoginRefreshBadge();
      // Recovering the session does not skip a terminal stop or the manual pause
      // left by "Clear ban": the queue stays quiet until an explicit Resume.
      const resumeQueue = !stoppedRecently() && !banClearHeld();
      if (resumeQueue) setArmed(true);
      clearLoginRetry();

      // The notice changes with what really happened: if SSO was
      // pressed, it says so; if the session simply stayed alive (the app bounced
      // back from /login by itself), nothing is attributed to the provider.
      const provider = ssoProvider();
      // A correct automatic re-login renews the memory: the next drop
      // uses the same provider again even if weeks have passed.
      if (attempts > 0) disk.set(LOGIN_MEMORY_KEY, JSON.stringify({ method: provider, at: Date.now() }));
      const label = SSO_LABEL[provider];
      const via = attempts > 0 ? ` through ${label}` : '';
      queueLog(`Session recovered${via}; ${resumeQueue ? 'resuming races.' : 'the queue stays paused.'}`);
      storeNotice(resumeQueue
        ? (attempts > 0 ? `Session recovered on its own through ${label}.` : 'Session alive again; resuming races.')
        : 'Session recovered; the queue stays paused until you press Resume.');
    }



    function noteDqBlock() {
      // An already scheduled "Race Now" fires behind the notice (the modal does not
      // block the click, it only covers it): the race opens, the modal returns and the
      // bounce adds up. It is cancelled here, which is where it is known that there is a punishment.
      clearRaceNow();
      if (dqPressTimer) {
        clearLater(dqPressTimer);
        dqPressTimer = null;
      }
      dqPressAt = 0;
      dqPressTries = 0;

      const until = blockUntil();
      if (until > Date.now()) return until;

      // The wait has expired and the notice is still on screen. The punishment may
      // be lifted and what remains may be the old screen: it reloads once
      // to check BEFORE doubling the wait. Without this the notice is read
      // identically on every round, the wait doubles by itself (15 -> 30 -> 60 -> 90) and
      // the account is left enduring a punishment that no longer exists without
      // checking it never.
      const checkedAt = Number(disk.get(DQ_BLOCK_CHECKED_AT, 0)) || 0;

      // A check counts only for the wait in which it was made: it is done with
      // the wait already expired, so its time is ahead of `until`. A
      // mark from a previous block does not count, and that is why it need not be cleared
      // by time: that 60 s clear took away the stage with
      // the punishment still alive (staying in the garage is enough, where the notice
      // is not painted).
      const alreadyChecked = until > 0 && checkedAt >= until;

      if (until && !alreadyChecked && !dqBlockReloaded) {
        dqBlockReloaded = true;
        disk.set(DQ_BLOCK_CHECKED_AT, String(Date.now()));
        queueLog('The block wait is over: reloading once to see whether the site lifted it.');
        noteProgress();
        location.reload();
        return until;
      }

      // The check is from a moment ago: another tab is doing it (or
      // this page just reloaded and has not painted the notice yet). Escalating here was
      // duplicating the punishment behind someone else reload.

      // The wait expired, it was checked and the notice is still there: it doubles. The stage goes in
      // localStorage because the typer reads and writes it too (with
      // sessionStorage each half kept its own count and the two panels
      // showed different waits).
      if (alreadyChecked && Date.now() - checkedAt < 8000) return until;

      const stage = Math.max(0, Number(disk.get(DQ_BLOCK_STAGE, 0)) || 0);
      const ms = dqBlockWaitMs(stage);
      disk.remove(DQ_BLOCK_CHECKED_AT);
      disk.set(DQ_BLOCK_STAGE, String(Math.min(stage + 1, DQ_BLOCK_STAGE_MAX)));
      disk.set(DQ_BLOCK_UNTIL, String(Date.now() + ms));

      const minutes = Math.round(ms / 60000);
      noteFailure('site block', `${minutes} min after too many disqualifications`);
      queueLog(`The site blocked the account for too many disqualifications: no race for ${minutes} min.`);
      storeNotice(`Site block after too many disqualifications: the queue waits ${minutes} min on its own.`);
      beep('block');
      if (typeof notifyUser === 'function') {
        notifyUser('Nitro Wraith: site block', `Too many disqualifications; waiting ${minutes} min before racing again.`, 'site-block');
      }
      paintGaragePanel();
      return Date.now() + ms;
    }

    function clearDqModal(cachedText) {
      if (!document.body) return false;

      // The tick reads the modal once and shares the text with handleModal: reading
      // the same nodes twice forces the page layout twice.
      const text = cachedText === undefined ? modalText() : cachedText;
      if (!looksDisqualified(text)) {
        dqPressAt = 0;
        dqPressTries = 0;
        return false;
      }

      // Streak punishment: nothing is pressed until it passes. It used to close the
      // modal by going to the garage, and the garage opened another race that returned to the
      // same notice: one round every few seconds for the whole punishment.
      if (looksDqBlocked(text)) {
        noteDqBlock();
        return true;
      }

      const target = dqButton();

      // Modal still without buttons (it is painting): it retries on the next tick.
      if (!target) return true;

      // Closing has been tried several times and it is still there: it exits through the garage.
      if (dqPressTries >= 3 && !location.pathname.startsWith('/garage')) {
        queueWhy('The disqualification modal will not close: going to the garage.');
        navigate('/garage');
        return true;
      }

      if (dqPressTimer) return true;
      if (dqPressAt && Date.now() - dqPressAt < DQ_RETRY_MS) return true;

      dqPressAt = Date.now();
      dqPressTries += 1;
      const tries = dqPressTries;
      const delay = humanDelay(CONFIG.queue.dqModalDelayMs);
      queueLog(`Disqualification modal: «${normalize(target.textContent)}» in ${Math.round(delay / 1000)}s${tries > 1 ? ` (try ${tries})` : ''}.`);

      dqPressTimer = later(() => {
        dqPressTimer = null;
        // The notice may have changed to "Too Many Disqualifications" while
        // we waited: that close is no longer valid and nothing is pressed.
        if (blockUntil() > Date.now()) return;
        // The modal may have repainted while waiting: it is looked up
        // again, instead of pressing the old node (which is no longer in the document).
        const fresh = dqButton();
        if (!fresh) {
          dqPressAt = 0;   // disappeared or repainting: next heartbeat
          return;
        }
        queuePress('dqModal', fresh);
      }, delay);

      return true;
    }

    async function tick() {
      // Choice of copy in this window: the one not in charge presses nothing.
      if (!refreshQueueRole()) return;

      // Offline nothing that depends on the server is pressed (neither Race Now, nor
      // Continue, nor the box). The visible state explains it and the online event
      // calls loop() again without waiting for the slowed heartbeat.
      if (!onlineNow()) {
        clearContinue();
        clearRaceNow();
        return;
      }

      // A closed account has nothing to automate: no modal button is
      // pressed, nor is a race opened to crash again.
      if (terminalBanNoted) return;

      // AFK farming: the queue keeps working with the tab hidden (the Worker
      // clock avoids the 1 s clamp). Only with the mode off is it limited to the
      // session: the expiry notice and token renewal cannot
      // wait for you to return, and without a live race a reload breaks nothing.
      if (hiddenBlocked()) {
        const hiddenState = typerState();
        const racing = Boolean(hiddenState && !hiddenState.stopped
          && (hiddenState.typing || hiddenState.chars > 0));
        if (!racing) {
          if (handleSessionWarning()) return;
          refreshSessionBeforeExpiry();
        }
        return;
      }

      // The DQ modal is handled before anything else: it is what left the page
      // stuck when the typer was stopped or on a break. The text is read
      // once per tick and reused at the end.
      const modal = modalText();
      if (handleTerminalBan(modal)) return;
      if (clearDqModal(modal)) return;

      // The reward popup (season, event, achievement) and the Daily Challenge
      // popup both fall in this window: the garage is what sees them when
      // returning from the race.
      if (closeRewardPopup()) return;
      if (closeAchievementReward()) return;
      if (closeChallengePopup()) return;

      if (redirecting || !document.body) return;

      // Session notice ("Logout Warning"): pressing it reloads the app and renews
      // the session. While it is on screen, everything else is excess.
      if (handleSessionWarning()) return;

      // Without a notice, the token is renewed a little before expiring: between races
      // a reload is harmless and prevents the session from dropping mid-run.
      if (refreshSessionBeforeExpiry()) return;

      // Without a session there is nothing to automate: no "Race Now", no box, no
      // navigations, no watchdog reloads. The guest garage used to
      // arm itself and the site returned the same page every few seconds (it
      // looked like reloads); on top of that, the login button did nothing because the
      // SSO was pressed twice. On /login handleLoginPage rules.
      if (!location.pathname.startsWith('/login') && !signedIn()) {
        handleSignedOut();
        return;
      }
      signedOutNoted = false;

      // Captcha solved: the modal waits for a Continue that reloads the app. It is
      // handled before anything else so it does not navigate behind the modal.
      if (clickCaptchaContinue(document)) return;

      const state = typerState();
      if (state) {
        // In the garage syncGaragePanel rules, not this line: a stopped typer
        // that kept publishing its state disarmed right after the
        // garage armed, and the two took turns every second (arm/disarm without
        // stopping, with the panel blinking and never opening a race). Outside
        // /race the stop button belongs to the garage.
        const racePage = location.pathname === '/race' || location.pathname.startsWith('/race/');
        if (terminalBanActive() || banClearHeld()) {
          // A terminal ban (or its manual pause) rules over the live typer
          // state: a race tab cannot re-arm the queue by itself.
          setArmed(false);
        } else if (racePage || !state.stopped) {
          // Stopped is stopped: there is no NORMAL mode to look at separately.
          setArmed(!state.stopped);
        }
        if (state.typing || state.chars > 0) noteProgress();
      }
      if (noteTyperPublisher(state)) return;

      // The captcha is the exception: its phrase is not in the bundle and may
      // come outside a modal, so it keeps the full body scan.
      // In a live race the typer already watches the CAPTCHA from its frame. Reading
      // `body.innerText` here every second forces layout in the parent window and
      // is felt as jank right while the game is painting the race.
      const liveRace = Boolean(state && !state.stopped
        && (state.typing || state.chars > 0)
        && (location.pathname === '/race' || location.pathname.startsWith('/race/')));
      if (!liveRace) {
        // `innerText` walks the body and forces layout. The CAPTCHA phrase does not
        // change by itself: one read every 3 s is enough and lets the garage breathe.
        const scanAt = Date.now();
        if (scanAt - captchaScanAt >= 3000) {
          captchaScanAt = scanAt;
          perfCounters.captchaScans += 1;
          if (handleCaptcha(pageText())) return;
        }
      }

      // Another tab has the lease: this queue opens no races and claims no
      // box. It keeps handling session, DQ and CAPTCHA, which are page things
      // and do not duplicate a race. The lease expires by itself, so this tab
      // resumes work when the other disappears.
      if (tabLeaseHeldByOther()) {
        if (!tabStandbyNoted) {
          tabStandbyNoted = true;
          queueLog('Another tab has the turn; this one stands by.');
        }
        noteProgress();
        return;
      }
      if (tabStandbyNoted) {
        tabStandbyNoted = false;
        queueLog('This tab has the turn again.');
      }

      // The watchdog runs after the session and the captcha: a session notice
      // or a CAPTCHA are not "nothing moves" and must not cause a reload that
      // erases what is on screen. The "currently in a race" modal is left
      // for later, as before, so its recovery stays last.
      watchStuck();

      if (handleModal(modal)) return;

      const path = location.pathname;
      if (path === '/login' || path.startsWith('/login/')) {
        handleLoginPage();
        return;
      }
      loginSeenAt = 0;

      // Outside login with the typer working: the session is alive, so
      // a previous re-login is settled and the next close can try it
      // again. This is NOT done while on /login: there the attempt counter
      // must hold so it does not retry in a loop.
      if (state && !state.stopped) clearReloginAttempts();

      // Return from an automatic re-login: if the bot was running when
      // the session dropped, it is armed again and resumes races by itself.
      resumeAfterRelogin();

      // A correct manual login also settles the budget: the next
      // drop does not start with the previous reloads already spent.
      clearLoginRecovery();

      // Daily Mystery Box: handled before anything else so a claim and a "Race
      // Now" never land in the same tick.
      if (await handleMysteryBox()) return;

      // Cash gifts while racing: the profile card is not mounted, so ask the
      // site for pending gifts with the same endpoint it uses on the profile.
      if (await handleCashGiftApi()) return;

      // Site notice cards (league update, season and event announcements,
      // season ending, feature unlocked and sale cards): close them with
      // their own close control so they do not cover the garage.
      if (closeSiteNotice()) return;

      // Achievements rewards: only where the list lives (or the site put a
      // list on the page). One look per heartbeat; the pauses live in storage.
      if (!achLooping && ((typeof achievementsPageHere === 'function' && achievementsPageHere())
        || document.querySelector('[data-achievement-id], [data-achievement], .achievement'))) {
        await handleAchievements();
      }

      // Achievements full auto: start, play, collect, repeat. Only navigates
      // from a safe moment between races; see achAutoTick above.
      if (typeof achAutoTick === 'function' && achAutoTick(state)) return;

      if (path === '/' || path === '/garage' || path.startsWith('/garage/')) {
        handleGaragePage();
        return;
      }
      if (path === '/race' || path.startsWith('/race/')) handleRacePage();
    }

    let hiddenLoopQueued = false;

    let loopRunning = false;

    async function loop() {
      if (loopRunning) return;
      loopRunning = true;
      // An unexpected site node cannot bring down the whole heartbeat or stop
      // scheduling the next hidden cycle. The error stays in the console and
      // the next tick tries again with the page already repainted.
      try {
        onNavigate();
        syncGaragePanel();
        await tick();
        // If AFK and keep-alive are on, suspended audio is retried
        // without waiting for another click; the internal throttle prevents spam.
        syncKeepAlive();
      } catch (error) {
        queueLog('Queue tick failed; retrying on the next beat.', error);
      } finally {
        loopRunning = false;
      }

      // In the background setInterval is clamped to 1/min: the Worker clock keeps
      // the queue heartbeat at the normal pace to open the next race on
      // time. It reschedules itself while the tab stays hidden.
      if (backgroundFarm() && document.visibilityState === 'hidden' && !hiddenLoopQueued) {
        hiddenLoopQueued = true;
        preciseSleep(CONFIG.queue.tickMs).then(() => {
          hiddenLoopQueued = false;
          if (backgroundFarm() && document.visibilityState === 'hidden' && !session.stopped) loop();
        });
      }
    }

    // The command shortcuts live in the typer, inside the race frame, and
    // the keyboard only reaches the document that has focus. Without this bridge
    // you had to click INSIDE the iframe for Alt+A/M/N to do anything: from the
    // results screen or the page around it they seemed dead. They are
    // forwarded to frames of the same origin; Escape is not touched (closing browser
    // dialogs cannot turn the bot off).
    function forwardHotkeyToFrames(code, key) {
      const payload = {
        __ntaHotkey: true,
        key,
        code,
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: Boolean(event && event.shiftKey),
      };

      let sent = false;
      for (const frame of document.querySelectorAll('iframe')) {
        const win = frame.contentWindow;
        if (!win) continue;
        try {
          win.postMessage(payload, location.origin);   // same origin only
          sent = true;
        } catch {
          /* foreign frame: not touched */
        }
      }
      return sent;
    }

    document.addEventListener('keydown', (event) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      const target = event.target;
      if (target && (target.isContentEditable
        || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ''))) {
        return;
      }

      // Alt+T and Alt+G live in the top window: the theme is global and the
      // garage only exists here. They are not forwarded to the iframe.
      if (event.code === 'KeyT') {
        if (event.shiftKey) cycleRgbSpeed();
        else cycleTheme();
        event.preventDefault();
        return;
      }
      // Alt+Shift+1..5 picks a saved preset by its place in the preset row.
      if (event.shiftKey) {
        const presetId = typeof presetForShortcut === 'function' ? presetForShortcut(event.code) : '';
        if (presetId) {
          applyPreset(presetId);
          event.preventDefault();
          return;
        }
      }
      // Alt+1..7 picks a skin by its TUNE grid place (no cycling).
      const digitTheme = !event.shiftKey ? themeForShortcut(event.code) : '';
      if (digitTheme) {
        setTheme(digitTheme);
        event.preventDefault();
        return;
      }
      if (event.code === 'KeyG') {
        if (toggleGarageFold()) event.preventDefault();
        return;
      }
      if (!/^Key[AMNPRSHW]$/.test(event.code || '')) return;

      if (forwardHotkeyToFrames(event.code, event.key)) event.preventDefault();
    }, true);

    // When going to the background, already scheduled presses are cancelled: otherwise
    // the first timer that survives opens a race right on return (or before)
    // and that race starts without hands. On return everything is rescheduled with its normal
    // human pause; the hidden time does not count as stuck either.
    // The network is treated as one more door: when it drops, already
    // scheduled clicks are cancelled; on return the queue wakes immediately, without waiting
    // for the interval the browser may have slowed.
    addEventListener('offline', () => {
      clearContinue();
      clearRaceNow();
      clearIdleTimer();
      queueWhy('Offline: races wait until the network returns.');
      paintGaragePanel();
    });
    addEventListener('online', () => {
      noteProgress();
      queueLog('Online: the queue resumes.');
      paintGaragePanel();
      loop();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        // With AFK farming the scheduled presses are kept: if they were
        // cancelled, every tab change would cut the chain.
        if (backgroundFarm()) return;
        clearContinue();
        clearRaceNow();
        clearIdleTimer();
        if (dqPressTimer) {
          clearLater(dqPressTimer);
          dqPressTimer = null;
          dqPressAt = 0;
          dqPressTries = 0;
        }
        return;
      }
      noteProgress();
      // On return, the periodic heartbeat may be slowed by up to a minute:
      // this immediate tick reschedules the presses with their normal pause.
      loop();
    });

    hookHistory();
    restoreLoginRetry();
    queueLog(`v${VERSION} · queue and recovery active (typing itself lives inside the race frame).`);
    loop();
    setInterval(loop, CONFIG.queue.tickMs);
  }

