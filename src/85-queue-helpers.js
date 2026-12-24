  /* ==========================================================================
   * 13b. QUEUE HELPERS
   * ==========================================================================
  */

  // Helpers `runQueue` uses without reading its scope. They moved out of the
  // queue because `node tools/panel-map.js 90-queue.js --nested` flagged them
  // with zero closures: they touch no `runQueue` variable, only module things
  // (`CONFIG`, `normalize`, `siteUser`, `disk`). Living outside, other modules
  // can use them and the queue loses 200 lines of width without changing a line
  // of behavior.
  function usable(el) {
    if (!el || el.disabled === true || el.getAttribute('aria-disabled') === 'true') return false;
    if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none'
      && style.visibility !== 'hidden'
      && style.pointerEvents !== 'none';
  }

  // The daily goal survives a reload and closing the panel. It lives here, not
  // inside the queue, because the panel shortcut (80) also writes it, and both
  // doors must see the same key.
  const GOAL_KEY = 'ntQueue:raceGoal';

  function goalValue() {
    try {
      const raw = localStorage.getItem(GOAL_KEY);
      if (raw !== null) {
        const saved = Number(raw);
        if (Number.isFinite(saved)) return Math.max(0, Math.floor(saved));
      }
    } catch { /* blocked */ }
    const fallback = Number(CONFIG.goals.racesPerDay);
    return Number.isFinite(fallback) ? Math.max(0, Math.floor(fallback)) : 0;
  }

  function goalWrite(value) {
    const number = Number(value);
    const goal = Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
    try { localStorage.setItem(GOAL_KEY, String(goal)); } catch { /* blocked */ }
    return goal;
  }

  // Opt-in: stop the queue once today's goal is reached. Shared by the race
  // panel switch, the garage row and the limit checks so both windows agree.
  const GOAL_STOP_KEY = 'ntQueue:goalStop';

  function goalStopValue() {
    try { return localStorage.getItem(GOAL_STOP_KEY) === '1'; } catch { return false; }
  }

  function goalStopWrite(on) {
    const value = on === true;
    try { localStorage.setItem(GOAL_STOP_KEY, value ? '1' : '0'); } catch { /* blocked */ }
    return value;
  }

  // The panel stretches like a window: the grip moves width and height, and the
  // size is saved. The clamp lives here, pure, so tests/unit can check it
  // without the DOM and both the race panel and the garage share the same
  // limits.
  const PANEL_SIZE_MIN_WIDTH = 260;
  const PANEL_SIZE_MIN_HEIGHT = 180;

  // The live readout is a 4 Hz DOM pass while a race is running. Once the race
// has ended the final values are already painted; repainting them four times a
// second only burns the thread the results screen needs.
function liveReadoutActive(session, hidden, collapsed) {
  if (!session || hidden || collapsed) return false;
  if (!session.startedAt && !session.chars) return false;
  if (session.endedAt) return false;
  return true;
}

function panelSizeClamp(width, height, innerWidth, innerHeight) {
    const maxWidth = Math.max(PANEL_SIZE_MIN_WIDTH, Math.floor(Number(innerWidth) || 0) - 16);
    const maxHeight = Math.max(PANEL_SIZE_MIN_HEIGHT, Math.floor(Number(innerHeight) || 0) - 16);
    return {
      width: Math.round(Math.min(maxWidth, Math.max(PANEL_SIZE_MIN_WIDTH, Number(width) || 0))),
      height: Math.round(Math.min(maxHeight, Math.max(PANEL_SIZE_MIN_HEIGHT, Number(height) || 0))),
    };
  }

  // The grip label is plain ASCII: dragging and the keyboard show the same
  // "340 x 260" without reading the DOM.
  function panelSizeLabel(width, height) {
    const w = Math.max(0, Math.round(Number(width) || 0));
    const h = Math.max(0, Math.round(Number(height) || 0));
    return w + ' x ' + h;
  }

  function panelSizeParse(raw) {
    if (!raw) return null;
    try {
      const saved = JSON.parse(raw);
      const width = Number(saved && saved.width);
      const height = Number(saved && saved.height);
      return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
        ? { width, height }
        : null;
    } catch {
      return null;
    }
  }

  // One grip for both panels: pointer and keyboard go through the same clamp.
  // Each panel only says which element it moves and how it saves, so there are
  // no two copies that can drift apart.
  function bindPanelResize(grip, options) {
    if (!grip || !options || typeof options.panel !== 'function') return;
    let resizing = false;
    let startWidth = 0;
    let startHeight = 0;
    let startX = 0;
    let startY = 0;
    let hideTimer = 0;

    // The size is an attribute on the grip itself: CSS paints it while dragging
    // and no new nodes can break the panel.
    const hideSize = (after = 0) => {
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = 0;
      const clear = () => {
        delete grip.dataset.size;
        hideTimer = 0;
      };
      if (after > 0) {
        hideTimer = setTimeout(clear, after);
        return;
      }
      clear();
    };

    const showSize = (width, height) => {
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = 0;
      grip.dataset.size = panelSizeLabel(width, height);
    };

    const apply = (width, height) => {
      const size = panelSizeClamp(width, height, window.innerWidth, window.innerHeight);
      options.apply(size);
      showSize(size.width, size.height);
      return size;
    };

    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const panel = options.panel();
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      resizing = true;
      startWidth = rect.width;
      startHeight = rect.height;
      startX = event.clientX;
      startY = event.clientY;
      apply(startWidth, startHeight);
      try { grip.setPointerCapture?.(event.pointerId); } catch { /* synthetic pointer */ }
      event.preventDefault();
      event.stopPropagation();
    });

    grip.addEventListener('pointermove', (event) => {
      if (!resizing) return;
      apply(startWidth + event.clientX - startX, startHeight + event.clientY - startY);
      event.preventDefault();
    });

    const stop = () => {
      if (!resizing) return;
      resizing = false;
      options.save();
      hideSize();
    };

    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
    grip.addEventListener('dblclick', (event) => {
      event.preventDefault();
      options.reset();
    });
    grip.__ntaResizable = true;
    grip.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') {
        options.reset();
        hideSize();
        return;
      }
      const panel = options.panel();
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      const step = event.shiftKey ? 24 : 8;
      const width = rect.width + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0);
      const height = rect.height + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
      apply(width, height);
      options.save();
      hideSize(900);
    });
  }

  function findButton(matches) {
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const label = normalize(el.textContent);
      if (label && matches(label) && usable(el)) return el;
    }
    return null;
  }

  function fire(el, type, buttons) {
    const base = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons };
    let event;
    try {
      event = (type.startsWith('pointer') && typeof PointerEvent === 'function')
        ? new PointerEvent(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 })
        : new MouseEvent(type, base);
    } catch {
      event = new MouseEvent(type, base);
    }
    el.dispatchEvent(event);
  }

  function boxBanner() {
    const el = document.querySelector('.mysteryBox-arrival');
    return el ? normalize(el.textContent) : '';
  }

  // A missing or unreadable value must not reach the screen as "NaN": a reward
  // without an amount or a wait without a deadline reads as what it is. The
  // rest of the script already leaves missing values empty; this is the same
  // rule the CSV uses (absentValue in 20-utils), applied to panel text.
  function readableNumber(value) {
    if (absentValue(value)) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function boxRewardText(reward, carName = '') {
    if (!reward) return 'reward received';
    const value = readableNumber(reward.value);
    if (reward.type === 'money') return value === null ? 'money reward' : `$${value.toLocaleString()}`;
    if (reward.type === 'experience') return value === null ? 'XP reward' : `${value.toLocaleString()} XP`;
    if (reward.type === 'nitros') return value === null ? 'nitros reward' : `${value.toLocaleString()} nitros`;
    if (reward.type === 'car') {
      if (carName) return String(carName);
      return value === null ? 'car reward' : `car #${reward.value}`;
    }
    return String(reward.type || 'reward received');
  }

  // The API returns a car id for a car reward. The garage bootstrap carries
  // the names; the panel shows the name instead of "car #123" when it can.
  function boxCarName(id, cars) {
    const list = Array.isArray(cars) ? cars : [];
    const car = list.find((item) => item
      && (Number(item.carID) === Number(id) || Number(item.id) === Number(id)));
    return car && car.name ? String(car.name) : '';
  }

  // Reads the reward from the live Mystery Box modal text. The live modal says
  // "You Earned $ 1,500!" (with a space after the dollar sign), "You Earned
  // 1,500 XP!", "You Earned 2,500 Nitros!" or "You Earned <car name>". The old
  // parser missed the space and the XP and car forms, so the panel log said
  // "claimed" instead of the reward.
  function boxRewardFromText(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    if (/problem claiming|already checked|there was an error/i.test(t)) return '';
    if (/claim your gift|a gift of:|you've got cash|you’ve got cash/i.test(t)) return '';
    const money = t.match(/\$\s*([\d,]+)/);
    if (money) return `$${money[1]}`;
    const xp = t.match(/([\d,]+)\s*XP\b/i);
    if (xp) return `${xp[1]} XP`;
    const nitros = t.match(/([\d,]+)\s*Nitros?\b/i);
    if (nitros) return `${nitros[1]} nitros`;
    if (/check back tomorrow|mystery reward/i.test(t)) {
      const earned = t.match(/You Earned\s+(.+?)(?:!|Check back|$)/i);
      if (earned) {
        const name = earned[1].trim();
        if (name && !/^(a\s+)?reward$/i.test(name)) return name;
      }
    }
    if (/\bnitros\b/i.test(t)) return 'nitros';
    if (/\bcar\b|\bvehicle\b/i.test(t)) return 'car';
    return '';
  }

  // The live Mystery Box modal opens in a loading state ("Your reward is being
  // delivered") before the reward paints. The click flow waits for the reward
  // instead of counting the loading card as a claim.
  function boxModalLoading(text) {
    return /being delivered|ready in a moment/i.test(String(text || ''));
  }

  // The cash gift API check keeps a deadline in localStorage so a reload does
  // not ask again too soon. If storage is blocked the saved value is always 0,
  // so the queue keeps one in-memory deadline too. The later of the two wins.
  function giftApiNext(stored, memory) {
    const saved = Number(stored) || 0;
    const held = Number(memory) || 0;
    return Math.max(saved, held);
  }

  function shortWait(ms) {
    const value = readableNumber(ms);
    if (value === null) return 'a moment';
    const min = Math.max(0, Math.round(value / 60000));
    if (min < 1) return 'less than a minute';
    if (min < 60) return `${min} min`;
    return `${Math.round(min / 60)} h`;
  }

  // Time left on the session token. It comes from the same `exp` the proactive
  // renewal uses, so the panel and the queue cannot disagree.
  function sessionClockText(ms) {
    // A clock without a readable deadline says "0s", not "NaNs": `Infinity` used
    // to print "Infinityh NaNm" and a missing value "NaNs" on the panel.
    const value = readableNumber(ms);
    const total = value === null ? 0 : Math.max(0, Math.round(value / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
    if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
    return `${seconds}s`;
  }

  // Clipboard: `navigator.clipboard` needs a gesture and can fail inside frames;
  // the textarea fallback works anywhere. If that fails too, the report is still
  // in the console.
  function fallbackCopy(text) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.appendChild(area);
      area.select();
      const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
      area.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function garagePanelRoute() {
    const path = location.pathname;
    return path === '/' || path === '/garage' || path.startsWith('/garage/');
  }

  // Friends and Team share the small panel, but in read-only mode. The route
  // stays separate from garagePanelRoute(): only the garage can arm the queue
  // or press "Race Now".
  function socialPanelRoute() {
    const path = location.pathname;
    return path === '/friends' || path.startsWith('/friends/')
      || path === '/team' || path.startsWith('/team/');
  }

  function socialPageLabel() {
    const path = location.pathname;
    return path === '/team' || path.startsWith('/team/') ? 'team' : 'friends';
  }

  // The profile the site already saved is the immediate fallback: the panel has
  // something to show before the three read requests answer.
  function persistedSocial() {
    const user = siteUser(0) || {};
    const listed = Array.isArray(user.friends)
      ? user.friends.length
      : (user.friends && typeof user.friends === 'object' ? Object.keys(user.friends).length : null);
    const total = Number(user.totalFriends);
    const friends = Number.isFinite(listed) ? listed : (Number.isFinite(total) ? total : null);
    const tag = String(user.tag || user.teamTag || '').trim();
    const role = String(user.teamRole || user.teamRoleName || '').trim();
    const owner = String(user.userID || user.id || user.username || '').trim();
    return {
      friends: Number.isFinite(friends) ? friends : null,
      teamTag: tag || null,
      teamRole: role || null,
      owner,
    };
  }

  // The site stores the session in a JWT (`player_token` in localStorage) and
  // the app checks its `exp`: when it expires, the next screen is /login. The
  // "Yes, I'm here!" notice only reloads the page so the server issues another
  // token, so the same is done slightly earlier, and only between races:
  // reloading with the typer alive is exactly what should be avoided. If the
  // token is missing or has no `exp`, nothing is touched.
  function tokenExpiryAt() {
    const claims = jwtClaims();
    const exp = Number(claims && claims.exp);
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : 0;
  }

  // SSO can be a <button>, <a> or <input type="button|submit">. An input's
  // `textContent` is empty: its label is `value`.
  function controlLabel(el) {
    if (!el) return '';
    return normalize(el.tagName === 'INPUT' ? el.value : el.textContent);
  }

  // The timeout hash carries several numbers: #timeout-1800-<start>-<end>.
  // The LOG only needs the reason, not the timestamps.
  function loginReasonFromHash(hash) {
    let raw = String(hash || '').replace(/^#/, '');
    try { raw = decodeURIComponent(raw); } catch { /* keep the raw hash */ }
    raw = raw.trim();
    if (!raw) return '';
    if (/^timeout(?:-\d+)*$/i.test(raw)) return 'timeout';
    return raw.replace(/-[0-9]+$/, '');
  }

  // Punishment for a DQ streak ("Too Many Disqualifications … wait a few
  // minutes"): neither the garage nor "Race Now" fixes it, and every retry
  // spends one of the attempts the site counts. It lives in the queue because
  // this notice appears in the top window: the typer watcher only sees the race
  // iframe. The wait doubles with each consecutive block (15 -> 30 -> 60 -> 90
  // min), and a race that reaches the end resets it to the minimum.
  function blockUntil() {
    return Number(disk.get(DQ_BLOCK_UNTIL, 0)) || 0;
  }

  function stoppedRecently() {
    // A terminal ban does not expire: the garage must not rearm itself after
    // 24 h, and the watcher must not try to unstick it either.
    if (terminalBanActive()) return true;
    const saved = stoppedInfo();
    if (!saved) return false;
    // A manual stop does not expire: only Resume/Alt+A clears it.
    if (saved.manual) return true;
    // An emergency stop (DQ streak) brings its own hold: longer than a normal
    // cap, so it does not resume by itself during an absence and give away the
    // fifth DQ.
    const hold = Math.min(Number(saved.holdMs) || 0, 24 * 3600000) || CONFIG.queue.stopHoldMs;
    return Date.now() - saved.at < hold;
  }

  // A race frame must stay on /race. Older queue paths could follow a link to a
  // racer profile while a race was starting; keep that navigation inside the
  // race page. The test also checks that navigate() calls this guard.
  function raceSafePath(path, current) {
    const next = String(path || '');
    const here = String(current == null ? location.pathname : current);
    if (/^\/race(\/|$)/.test(here) && /^\/(profile|racer|racers)(\/|$)/.test(next)) {
      return '/race';
    }
    return next;
  }

  /* --------------------------------------------------------------------------
   * Live strip, session recap, goal forecast and dry run helpers
   * ------------------------------------------------------------------------ */
  const RECAP_KEY = 'ntQueue:lastRecap';

  // Current word split around the typing index plus the next few words.
  // Pure: the panel calls it with the site content and the React index.
  function raceStripFrom(content, index, maxAhead = 7) {
    const text = String(content || '');
    const total = text.length;
    const pos = clamp(Math.floor(Number(index) || 0), 0, total);
    if (!text) return { pos: 0, total: 0, typedPart: '', restPart: '', ahead: [], text: '' };
    let start = pos;
    while (start > 0 && text[start - 1] !== ' ' && text[start - 1] !== '\n') start -= 1;
    let end = pos;
    while (end < total && text[end] !== ' ' && text[end] !== '\n') end += 1;
    let typedPart = text.slice(start, pos);
    let restPart = text.slice(pos, end);
    const ahead = text.slice(end).trim().split(/\s+/).filter(Boolean).slice(0, Math.max(0, Math.floor(maxAhead)));
    if (!restPart && ahead.length) {
      typedPart = '';
      restPart = ahead.shift();
    }
    const line = [typedPart + restPart, ...ahead].join(' ').trim();
    return { pos, total, typedPart, restPart, ahead, text: line };
  }

  function recapDurationText(ms) {
    const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    if (total < 60) return `${total}s`;
    const minutes = Math.round(total / 60);
    if (minutes < 60) return `${minutes}m`;
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
  }

  function sessionRecapFrom(entry, extra = {}) {
    if (!entry || typeof entry !== 'object') return null;
    const races = Math.max(0, Math.floor(Number(entry.races) || 0));
    if (!races && !(Number(entry.dq) > 0)) return null;
    const wpm = Number(entry.wpm);
    const acc = Number(entry.acc);
    const best = Number(extra.best);
    return {
      at: Number(entry.at) || Date.now(),
      reason: String(entry.reason || 'closed'),
      races,
      wpm: Number.isFinite(wpm) && wpm > 0 ? Math.round(wpm) : null,
      acc: Number.isFinite(acc) && acc > 0 ? Math.round(acc) : null,
      xp: Math.max(0, Math.round(Number(entry.xp) || 0)),
      dq: Math.max(0, Math.floor(Number(entry.dq) || 0)),
      durationMs: Math.max(0, Math.round(Number(extra.durationMs) || 0)),
      best: Number.isFinite(best) && best > 0 ? Math.round(best) : null,
    };
  }

  function recapCopyLine(recap) {
    if (!recap || typeof recap !== 'object') return '';
    const parts = [`${recap.races} ${recap.races === 1 ? 'race' : 'races'}`];
    if (Number.isFinite(recap.wpm)) parts.push(`avg ${recap.wpm} wpm`);
    if (Number.isFinite(recap.acc)) parts.push(`${recap.acc}% acc`);
    if (Number(recap.xp) > 0) parts.push(`${Math.round(recap.xp).toLocaleString()} xp`);
    if (Number.isFinite(recap.best)) parts.push(`best ${recap.best} wpm`);
    if (Number(recap.dq) > 0) parts.push(`${recap.dq} dq`);
    if (Number(recap.durationMs) > 0) parts.push(recapDurationText(recap.durationMs));
    return `session recap: ${parts.join(' · ')}`;
  }

  // Races left to the daily goal and an estimate from the average cycle.
  function goalForecastText(goal, cycleMs) {
    if (!goal || !goal.on) return '';
    if (goal.done) return 'goal reached today';
    const left = Math.max(0, Math.floor(Number(goal.left) || 0));
    if (!left) return 'goal reached today';
    const base = `${left} ${left === 1 ? 'race' : 'races'} to go today`;
    const cycle = Number(cycleMs);
    if (!(cycle > 0)) return base;
    const minutes = Math.max(1, Math.round((left * cycle) / 60000));
    return `${base} · ~${minutes} min at this pace`;
  }

  function dryRunLine(result) {
    if (!result || !Number.isFinite(Number(result.wpm))) return 'idle';
    const wpm = Number(result.wpm).toFixed(1);
    const acc = Math.round(Number(result.accuracy) || 0);
    const secs = (Number(result.seconds) || 0).toFixed(1);
    return `target ${result.target} wpm · got ${wpm} wpm · ${acc}% acc · ${result.chars} chars in ${secs}s`;
  }
