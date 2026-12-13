  // These helpers are used inside runQueue but read nothing of its scope:
  // a reader finds them here instead of 3,000 lines into one function.
  // The iframe publishes a state summary in window.top.__ntaFrame on every
  // panel tick. If there is no recent publication (reload, new iframe), the
  // accessible frames are checked.
  function typerState() {
    const direct = window.__ntaFrame;
    if (direct && Date.now() - direct.at < 5000) return direct;

    for (const frame of document.querySelectorAll('iframe')) {
      try {
        const state = frame.contentWindow && frame.contentWindow.__ntaFrame;
        if (state && Date.now() - state.at < 5000) return state;
      } catch {
        /* cross-origin iframe (ads) */
      }
    }
    return null;
  }

  // Current garage markup (ga.js): the ready box has `.mysteryBox.is-here`
  // and its button is a `.btn` with the text "Claim Now!" inside
  // `.mysteryBox-action`; `.mysteryBox-btn.is-disabled` is the counter, not a
  // click target. The old selector (`button.mysteryBox-btn:not(.is-disabled)`)
  // no longer exists on the site, which is why the box was never claimed
  // automatically.
  function claimTrace(...parts) {
    try {
      if (localStorage.getItem('nta:claimTrace') !== '1') return;
      const line = parts.map((part) => String(part == null ? '' : part)).join(' ').trim();
      console.info('[NTA claim]', ...parts);
      // A short local ring makes the one-shot claim test possible without
      // scraping the console. It holds claim decisions only, never chat data.
      const raw = localStorage.getItem('ntQueue:claimTraceLog');
      const list = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(list) ? list.filter((item) => item && item.line) : [];
      next.push({ at: Date.now(), line });
      localStorage.setItem('ntQueue:claimTraceLog', JSON.stringify(next.slice(-40)));
    } catch { /* storage blocked */ }
  }

  // The card paints before its gold button. Watch the document and resolve on
  // the first mutation that brings the button; the timeout is the fallback.
  // On a document without MutationObserver (a test sandbox) it falls back to a
  // short recursive timeout, so the same path works everywhere.
  function waitForBoxButton(timeoutMs = 1800) {
    return new Promise((resolve) => {
      const found = boxButton();
      if (found) return resolve(found);

      let done = false;
      let observer = null;
      let timer = null;
      const finish = (value) => {
        if (done) return;
        done = true;
        if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
        if (observer) observer.disconnect();
        resolve(value || null);
      };
      const root = document.documentElement || document.body;
      if (typeof MutationObserver === 'function' && root) {
        observer = new MutationObserver(() => {
          const button = boxButton();
          if (button) finish(button);
        });
        observer.observe(root, { childList: true, subtree: true });
        timer = setTimeout(() => finish(boxButton()), timeoutMs);
        return;
      }
      const started = Date.now();
      const look = () => {
        const button = boxButton();
        if (button) return finish(button);
        if (Date.now() - started >= timeoutMs) return finish(null);
        timer = setTimeout(look, 120);
      };
      timer = setTimeout(look, 120);
    });
  }

  function boxButton() {
    claimTrace('scan', location.pathname);
    const selectors = [
      '.mysteryBox.is-here .mysteryBox-action button',
      '.mysteryBox.is-here button',
      'button.mysteryBox-btn:not(.is-disabled)',
    ];

    for (const selector of selectors) {
      const button = document.querySelector(selector);
      if (button && usable(button)) {
        claimTrace('found', selector);
        return button;
      }
    }

    // The site also offers the box in the player menu: a visible claim button
    // inside the header, a menu or the box itself is accepted, but not a stray
    // "claim" from another card.
    const claimLabel = /^(claim( now| box| reward| the box)?!?|open box)$/;
    const scope = 'header, nav, [role="menu"], [class*="menu"], [class*="Menu"], '
      + '[class*="dropdown"], [class*="Dropdown"], [class*="mystery"], [class*="Mystery"]';
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      if (!claimLabel.test(normalize(el.textContent))) continue;
      if (!el.closest(scope)) continue;
      if (el.closest('.mysteryBox.is-coming, .is-disabled')) continue;
      if (usable(el)) {
        claimTrace('found by text', normalize(el.textContent));
        return el;
      }
    }

    // Last resort: if the site changes the card class, a visible container
    // with the box text is found and its button is clicked. Size is limited so
    // the whole page is not mistaken for the card.
    const claimText = /^(claim( now| box| reward| the box)?!?|open box)$/i;
    for (const card of document.querySelectorAll('[class*="mystery" i], [class*="reward" i], [class*="daily" i], [id*="mystery" i], [id*="reward" i]')) {
      if (card.closest('.is-coming, .is-disabled')) continue;
      if (!isVisible(card)) continue;
      const rect = card.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 30 || rect.width > 900 || rect.height > 600) continue;
      const text = normalize(card.textContent);
      if (!/mystery box/i.test(text) || !/claim|open/i.test(text)) continue;
      for (const el of card.querySelectorAll('button, a, [role="button"]')) {
        if (!claimText.test(normalize(el.textContent))) continue;
        if (usable(el)) {
          claimTrace('found in card', normalize(el.textContent));
          return el;
        }
      }
    }
    claimTrace('not found', document.querySelectorAll('button, a, [role="button"]').length);
    return null;
  }

  function boxCloseModal(root) {
    for (const el of (root || document).querySelectorAll('button, a')) {
      if (normalize(el.textContent) === 'close' && usable(el)) return el;
    }
    return null;
  }

  // The typer leaves this mark when it stops on purpose (run cap, Esc). The
  // garage respects it: opening a race with nobody typing is a free inactivity
  // DQ. It expires on its own and MODE clears it. The key is the typer's own
  // STOP_MARK (one constant).
  // The credit watchdog was removed: its 24 h stop cannot survive the update
  // or hold the queue for a reason that no longer exists. It is deleted when
  // the mark is read (here and in lastStopInfo, the other reader), along with
  // its notice and key, and its stops from the 7-day history.
  function clearRetiredCreditStop() {
    const retired = (value) => /not crediting races/i.test(String(value || ''));
    try {
      const stop = JSON.parse(localStorage.getItem(STOP_MARK) || 'null');
      if (stop && retired(stop.reason)) localStorage.removeItem(STOP_MARK);
      const last = JSON.parse(localStorage.getItem(LAST_STOP) || 'null');
      if (last && retired(last.reason)) localStorage.removeItem(LAST_STOP);
      const notice = JSON.parse(localStorage.getItem('ntQueue:notice') || 'null');
      if (notice && /account watchdog/i.test(String(notice.text || ''))) {
        localStorage.removeItem('ntQueue:notice');
      }
      const history = JSON.parse(localStorage.getItem('ntQueue:stopHistory') || 'null');
      if (Array.isArray(history)) {
        const kept = history.filter((entry) => !retired(entry && entry.reason));
        if (kept.length !== history.length) {
          if (kept.length) localStorage.setItem('ntQueue:stopHistory', JSON.stringify(kept));
          else localStorage.removeItem('ntQueue:stopHistory');
        }
      }
      localStorage.removeItem('autoTyperAccountCredit');
    } catch {
      /* blocked storage or broken JSON: nothing to clean */
    }
  }

  function stoppedInfo() {
    clearRetiredCreditStop();
    try {
      const saved = JSON.parse(localStorage.getItem(STOP_MARK) || 'null');
      if (!saved || !Number.isFinite(saved.at)) return null;
      // An old stop for the results page must not hold the queue for hours:
      // that failure is already solved by going to the garage.
      if (/results page will not open another race/i.test(saved.reason || '')
        && Number(saved.holdMs) > 2 * 60000) {
        saved.holdMs = 2 * 60000;
      }
      return saved;
    } catch {
      return null;
    }
  }

  // The write is AWAITED before saying "Copied": the modern API rejects the
  // promise without a gesture or permission, and announcing success before
  // knowing left the user pasting nothing. On failure it tries the fallback,
  // and the report is in the console either way.
  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* no gesture, permission or API: try the fallback */
    }
    return fallbackCopy(text);
  }

  function panelRoute() {
    return garagePanelRoute() || socialPanelRoute();
  }

  // The social cache must not survive an account switch without a reload: the
  // previous user's counters are not the new user's. The token covers the case
  // where the profile has not been written to persist:nt yet.
  function socialOwner(profile = persistedSocial()) {
    if (profile.owner) return profile.owner;
    const claims = jwtClaims();
    return claims && claims.sub ? String(claims.sub) : '';
  }

  function setSocialText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  function setSocialTitle(el, value) {
    if (el && el.title !== value) el.title = value;
  }

  function loginFormPresent() {
    const field = document.querySelector('input[type="password"]');
    return Boolean(field && usable(field));
  }

  // The disqualification modal ALWAYS closes, and goes to the garage: the next
  // race starts from there. It also works with the typer stopped, which was the
  // other dead end.
  //
  // The click is confirmed, not assumed: the game repaints the modal (React
  // unmounts and repaints it) and the button saved when scheduling the press
  // may already be out of the document. With the old latch, that silent
  // failure left the page stuck on the modal forever (and the watcher counted
  // it as progress, so it never reloaded either). Now the button is looked up
  // again at press time and, if the modal is still on screen, retried after a
  // pause; after a few attempts it exits through the garage, which is always
  // there.
  function dqButton() {
    // The real label may be just "Garage"; requiring "your garage" kept the
    // modal open until it navigated away by timeout.
    const garage = findButton((label) => /garage/.test(label));
    const again = findButton((label) => /race again|play again|next race/.test(label));
    return garage || again;
  }

