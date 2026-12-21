
  /* ==========================================================================
   * 4. FINDING THE TYPING COMPONENT (REACT)
   * ========================================================================== */
  const FIBER_KEY = /^__reactFiber\$/;
  const PROPS_KEY = /^__reactProps\$/;
  let cachedCopyContainer = null;
  let cachedFiberKey = null;

  function findCopyContainer() {
    if (cachedCopyContainer && cachedCopyContainer.isConnected) return cachedCopyContainer;
    cachedCopyContainer = document.querySelector('div.dash-copyContainer')
      || document.querySelector('[class*="copyContainer"]');
    return cachedCopyContainer;
  }

  function getFiber(node) {
    if (!node) return null;
    if (cachedFiberKey && Object.prototype.hasOwnProperty.call(node, cachedFiberKey)) {
      return node[cachedFiberKey];
    }
    const key = Object.keys(node).find((name) => FIBER_KEY.test(name));
    if (key) cachedFiberKey = key;
    return key ? node[key] : null;
  }

  function isTypingNode(node) {
    return Boolean(
      node
      && typeof node.handleKeyPress === 'function'
      && node.props
      && node.props.lessonContent != null
    );
  }

  // The race component above the typing input owns the clock Nitro Type uses:
  // `startStamp` opens at the lights and `secs` is the race timer. Reading it is
  // how the engine stops comparing its first-key clock with the site's clock.
  function findRaceState() {
    const container = findCopyContainer();
    if (!container) return null;

    let fiber = getFiber(container);
    let depth = 0;
    while (fiber && depth++ < 100) {
      const node = fiber.stateNode;
      const state = node && node.state;
      if (state && Number.isFinite(Number(state.startStamp)) && Number(state.startStamp) > 0) {
        return state;
      }
      fiber = fiber.return;
    }
    return null;
  }

  function findTypingApp() {
    const container = findCopyContainer();
    if (!container) return null;

    // 1) Walk up the React tree to the component that knows how to type.
    //    This is stable across versions, unlike Object.values(...)[1].
    let fiber = getFiber(container);
    let depth = 0;
    while (fiber && depth++ < 80) {
      if (isTypingNode(fiber.stateNode)) return fiber.stateNode;
      fiber = fiber.return;
    }

    // 2) Compatibility with old scripts: props.children._owner.stateNode.
    for (const key of Object.keys(container)) {
      if (!PROPS_KEY.test(key)) continue;
      const props = container[key];
      const owner = props && props.children && props.children._owner;
      if (owner && isTypingNode(owner.stateNode)) return owner.stateNode;
    }

    return null;
  }

  function getContent(app) {
    const raw = app && app.props && app.props.lessonContent;
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) return raw.join('');
    return '';
  }

  function getIndex(app) {
    if (!app) return -1;
    if (typeof app.typedIndex === 'number') return app.typedIndex;
    if (app.state && typeof app.state.typedIndex === 'number') return app.state.typedIndex;
    if (app.props && typeof app.props.typedIndex === 'number') return app.props.typedIndex;
    return -1;
  }

  function press(app, key) {
    const event = new KeyboardEvent('keypress', {
      key,
      bubbles: true,
      cancelable: true,
    });

    try {
      app.handleKeyPress('character', event);
      return true;
    } catch {
      /* second attempt with a plain object */
    }

    try {
      app.handleKeyPress('character', { key });
      return true;
    } catch {
      return false;
    }
  }

  async function waitForIndexChange(app, before, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (getIndex(app) !== before) return true;
      await preciseSleep(30);
    }
    return false;
  }

  function isVisible(el) {
    if (!el || !el.isConnected || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    if (el.closest('[hidden], [aria-hidden="true"]')) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    const view = (el.ownerDocument && el.ownerDocument.defaultView) || window;
    const style = view.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  // Text from visible modals, with the same rule as `innerText` (hidden text
  // does not count) but without walking the whole body. DQ and "currently in a
  // race" text is painted by the game inside `.modal`; the captcha still reads
  // `innerText` because its phrase is not in the bundle.
  function modalText(root = document) {
    const doc = root || document;
    const view = doc.defaultView || window;
    const texts = [];
    const seen = new Set();

    for (const modal of doc.querySelectorAll('.modal, [role="dialog"], [role="alertdialog"]')) {
      if (seen.has(modal)) continue;
      seen.add(modal);
      if (modal.closest('[hidden], [aria-hidden="true"]')) continue;
      const style = view.getComputedStyle(modal);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = modal.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const text = normalize(modal.innerText);
      if (text) texts.push(text);
    }

    return texts.join(' ');
  }

  function clickByText(patterns) {
    const nodes = document.querySelectorAll('button, a, [role="button"]');
    for (const el of nodes) {
      const label = normalize(el.textContent);
      if (!label) continue;
      if (!patterns.some((pattern) => label === pattern)) continue;
      if (!isVisible(el)) continue;
      el.click();
      return true;
    }
    return false;
  }

  /* --------------------------------------------------------------------------
   * CAPTCHA RESUELTO -> CONTINUE
   * --------------------------------------------------------------------------
   * The game's verification modal (bundle ra) paints this once validated:
   *
   *   <div class="tc-i">Validated!  Play on.</div>
   *   <button class="btn btn--primary btn--fw">Continue</button>
   *
   * and that Continue calls window.__reloadPage(). Without pressing it, the bot
   * keeps staring at the modal even though the captcha is already solved (by
   * the user or by an extension that solves it automatically).
   *
   * It is checked in both possible documents: the race (iframe) and the top
   * window. The click has a cooldown because the button reloads the app, and if
   * that reload does not happen we do not want to hammer it.
   * -------------------------------------------------------------------------- */
  let captchaContinueAt = 0;
  let captchaContinueScanAt = 0;

  // Last time the disqualification modal was seen. A watcher refreshes it every
  // second (reading innerText is too expensive for every key).
  let dqSeenAt = 0;
  let dqBlockedNoted = false;
  // Last time the watcher saw the race server connection notice and the last
  // exit through the garage. The game paints the notice inside the frame, so it
  // is marked here and the race loop reads it without looking at the DOM again
  // on every key.
  let connErrorSeenAt = 0;
  let lastConnExitAt = 0;

  function clickCaptchaContinue(doc) {
    const target = doc || document;
    const now = Date.now();
    if (!target || now - captchaContinueAt < 4000) return false;
    // The modal does not change from one heartbeat to the next: one read per
    // second is enough and leaves the thread free for typing. The click keeps
    // its 4 s cooldown.
    if (now - captchaContinueScanAt < 1000) return false;
    captchaContinueScanAt = now;
    perfCounters.captchaUiScans += 1;

    let validated = false;
    for (const el of target.querySelectorAll('.tc-i')) {
      if (/validated/i.test(el.textContent || '')) {
        validated = true;
        break;
      }
    }
    if (!validated) return false;

    for (const el of target.querySelectorAll('button, a, [role="button"]')) {
      if (normalize(el.textContent) !== 'continue') continue;
      if (!isVisible(el)) continue;

      captchaContinueAt = Date.now();
      log('CAPTCHA validated: pressing Continue to move on.');
      el.click();
      return true;
    }
    return false;
  }

  /* --------------------------------------------------------------------------
   * SESSION WARNING ("Logout Warning") -> «Yes, I'm here!»
   * --------------------------------------------------------------------------
   * When the session is about to expire, the app paints a modal with:
   *
   *   <h3 class="mbxs">Logout Warning</h3>
   *   <p class="mbf">Your session will expire soon. Do you want to stay logged in?</p>
   *   <button type="button" class="btn btn--light btn--thin">Yes, I'm here!</button>
   *
   * and that button does button.remove() + window.__reloadPage(): it removes
   * the modal and RELOADS the app, which renews the session. Without pressing
   * it, the session really expires and the bot ends up on /login mid-run (that
   * cut a 30-race session short).
   *
   * The notice can appear in the race (iframe) or the top window, so both
   * documents are checked. The click happens as soon as it appears, not at the
   * end of the race: the reload aborts the current race, but waiting would only
   * trade a DQ for a logout, which is worse. The cooldown lives in window.top
   * so both script instances do not press the same button at once.
   * -------------------------------------------------------------------------- */
  let sessionKickAt = 0;
  let sessionKickTimer = null;
  let sessionKickRetry = null;

  // Documents where the notice can appear: this one, the top window (same
  // origin) and accessible iframes.
  function candidateDocs() {
    const docs = [];
    const push = (doc) => {
      if (doc && doc.body && !docs.includes(doc)) docs.push(doc);
    };
    push(document);
    try { push(window.top && window.top.document); } catch { /* cross-origin */ }
    for (const frame of document.querySelectorAll('iframe')) {
      try { push(frame.contentDocument); } catch { /* cross-origin */ }
    }
    return docs;
  }

  function findSessionWarningButton(doc) {
    if (!doc) return null;

    for (const el of doc.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')) {
      // The real button may be an <input> (its text is in `value`) and the
      // apostrophe may be typographic (’): normalize does not convert it, and
      // without this the notice was never pressed and the session expired.
      const raw = el.tagName === 'INPUT' ? (el.value || '') : (el.textContent || '');
      if (el.disabled === true || el.getAttribute('aria-disabled') === 'true') continue;

      // The site's exact text is "Yes, I'm here!", but the button is also
      // found by the notice context: if a comma or sign changes, it must not
      // go unpressed. Context is checked in the modal and, without .modal, in
      // nearby containers: never the whole body, since this heartbeat runs
      // every 500 ms. sessionWarningHit cleans zero-width characters,
      // non-breaking spaces and typographic apostrophes before matching.
      if (!sessionWarningHit(raw, '')) {
        let scope = el.closest ? el.closest('.modal, .modal-container, .modal-body, .modal-overlay, [role="dialog"]') : null;
        if (!scope) {
          scope = el;
          for (let i = 0; i < 4 && scope.parentElement; i++) scope = scope.parentElement;
        }
        if (!sessionWarningHit(raw, (scope && scope.textContent) || '')) continue;
      }

      if (isVisible(el)) return el;
    }
    return null;
  }

  // Inert test hook: resolves the button without waiting for the heartbeat.
  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.sessionWarningButton = (doc) => findSessionWarningButton(doc || document);

  // Cooldown shared by the top window and the iframe: there is only one notice,
  // and we do not want two clicks (or two reloads) at once. The cooldown always
  // lives in window.top so both instances (race and top window) see it: the
  // mark is written and read in the same place, regardless of who pressed.
  function sessionKickFresh() {
    const now = Date.now();
    if (now - sessionKickAt < CONFIG.queue.sessionKickCooldownMs) return false;
    try {
      const shared = window.top.__ntaSessionKickAt;
      if (shared && now - shared < CONFIG.queue.sessionKickCooldownMs) return false;
    } catch { /* cross-origin */ }
    return true;
  }

  function markSessionKick() {
    sessionKickAt = Date.now();
    try { window.top.__ntaSessionKickAt = sessionKickAt; } catch { /* cross-origin */ }
  }

  // If the notice disappears before the click, the shared mark cannot stay for
  // 15 s blocking a new notice: both instances would look again and the session
  // would keep expiring with nobody pressing.
  function clearSessionKick() {
    sessionKickAt = 0;
    try { window.top.__ntaSessionKickAt = 0; } catch { /* cross-origin */ }
  }

  // Returns true if the notice is on screen (pressed or not): while it is
  // visible, the queue must not navigate or open races behind it.
  let sessionWarningScanAt = 0;

  function handleSessionWarning(force = false) {
    // The notice waits to be seen: scanning twice per second cost more than it
    // helped. With a live race it drops to 1.5 s; stopped, to 1 s.
    const now = Date.now();
    const every = typerIsTyping() ? 1500 : 1000;
    if (!force && now - sessionWarningScanAt < every) return false;
    sessionWarningScanAt = now;
    perfCounters.warningScans += 1;

    for (const doc of candidateDocs()) {
      const button = findSessionWarningButton(doc);
      if (!button) continue;

      if (sessionKickTimer || !sessionKickFresh()) return true;

      markSessionKick();
      const delay = randInt(CONFIG.queue.sessionKickDelayMs[0], CONFIG.queue.sessionKickDelayMs[1]);
      const fromTop = doc !== document;

      // Presses the notice button. A single click can miss: the bundle can
      // re-render the button between the lookup and the press, or the click
      // handler can throw before it reloads. If the notice is still on screen
      // after one short beat, it presses once more before giving up.
      const press = (attempt) => {
        if (!button.isConnected) return;
        try {
          button.click();
        } catch (error) {
          log('Session warning click failed; trying again.', error);
        }
        if (attempt === 0 && button.isConnected) {
          sessionKickRetry = later(() => {
            sessionKickRetry = null;
            if (!button.isConnected) return;
            log(`${fromTop ? '(top window) ' : ''}Session warning still on screen after the first press; pressing again.`);
            press(1);
          }, 700);
        }
      };

      sessionKickTimer = later(() => {
        sessionKickTimer = null;
        if (!button.isConnected) {
          // The notice disappeared on its own (or the other instance pressed
          // it): release the local and shared cooldowns in case it reappears.
          clearSessionKick();
          return;
        }
        log(`Session warning: pressing «Yes, I'm here!»${fromTop ? ' (top window)' : ''}; the app reloads and the session is renewed.`);
        press(0);
      }, delay);

      log(`Session warning ("Logout Warning"): pressing it in ${Math.round(delay / 1000)}s.`);
      return true;
    }
    return false;
  }

  // Inert test hooks: schedule the notice without waiting for the heartbeat and
  // inspect the local/shared cooldown.
  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.sessionWarningHandle = () => handleSessionWarning(true);
  window.__ntaDebug.sessionKick = () => {
    let shared = 0;
    try { shared = Number(window.top.__ntaSessionKickAt) || 0; } catch { /* cross-origin */ }
    return { local: sessionKickAt, shared, pending: Boolean(sessionKickTimer) };
  };
  window.__ntaDebug.sessionKickReset = () => {
    if (sessionKickTimer) {
      clearLater(sessionKickTimer);
      sessionKickTimer = null;
    }
    if (sessionKickRetry) {
      clearLater(sessionKickRetry);
      sessionKickRetry = null;
    }
    clearSessionKick();
    return window.__ntaDebug.sessionKick();
  };

  // The session notice cannot depend on the queue or the panel. The top
  // window's queue may be stopped, without the turn, offline or mid-redirect;
  // the panel does not exist outside the race frame; and with a hidden tab the
  // browser slows setInterval to 1/min. This watcher runs in the top window and
  // the race frame with the Worker clock (the same one that keeps a hidden race
  // alive), and only presses the notice button. The shared cooldown stops both
  // frames from pressing at once.
  let sessionWatchErrorNoted = false;

  function startSessionWatcher() {
    const wait = (ms) => (typeof preciseSleep === 'function' ? preciseSleep(ms) : sleep(ms));
    const beat = () => {
      wait(1000).then(() => {
        try {
          handleSessionWarning();
        } catch (error) {
          // A failure every second would flood the console: count it once.
          if (!sessionWatchErrorNoted) {
            sessionWatchErrorNoted = true;
            log('Session warning check failed; the watcher keeps running.', error);
          }
        }
        beat();
      });
    };
    beat();
  }

  // The queue (top window) has no panel: it leaves its notices in localStorage and
  // the typer paints them on boot, so an automatic re-login shows up in the race
  // panel without opening the console.
  function flushQueueNotice() {
    const raw = disk.get('ntQueue:notice');
    if (!raw) return;

    disk.remove('ntQueue:notice');
    try {
      const notice = JSON.parse(raw);
      if (notice && notice.text && Date.now() - notice.at < 600000) log(notice.text);
    } catch { /* corrupt notice: ignored */ }
  }

