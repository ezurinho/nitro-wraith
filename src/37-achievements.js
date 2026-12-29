  /* --------------------------------------------------------------------------
   * Achievements rewards (round 76)
   *
   * /achievements lists every achievement with a "Claim" button when its reward
   * is ready. The script claims them itself: one at a time, with a human pause
   * between two claims, through the site's own button, and the same claim call
   * the old site API exposed (GET /api/achievements/claim/id/<id> and the v2
   * path, with the session bearer token) when the header login card or the
   * profile link to the achievements page instead of showing a list.
   *
   * The pure helpers below never touch the DOM, so the unit suite runs them in
   * Node against the real source. The queue worker (90-queue.js) and the panel
   * (paintAchievementsLog) only read what these helpers return.
   *
   * Text is data, not markup: nothing here clicks a link, opens a page or
   * touches a CAPTCHA. A challenge or captcha prompt on the page stops the run
   * until the next full pause, exactly like the Mystery Box.
   * -------------------------------------------------------------------------- */

  // Headers a request that claims a reward carries. The site adds `player_token`
  // as a bearer token and `x-uid` from its `sub` claim when the token exists;
  // without one the cookie session still travels. Same shape as the Mystery
  // Box call in 90-queue.js, minus the body (GET).
  function achievementsHeaders(token) {
    const headers = { accept: 'application/json, text/plain, */*' };
    if (!token) return headers;
    headers.Authorization = `Bearer ${token}`;
    try {
      const claims = jwtClaims(token);
      if (claims && claims.sub) headers['x-uid'] = String(claims.sub);
    } catch { /* unreadable token: the bearer alone is still sent */ }
    return headers;
  }

  // A reward is a claim when the site marks the row "Claimed"/"Collected"/"Completed"
  // or a disabled button; an achievement still in progress ("Locked", "In progress",
  // no button) is never claimed. Words like "still" or "progress" inside a
  // description are not a state, so they are not read as one.
  function achievementStateFromText(text) {
    const t = String(text || '').toLowerCase();
    if (/claimed|collected|already claimed|completed\b/.test(t)) return 'claimed';
    if (/locked|not earned|in progress/i.test(t)) return 'locked';
    return 'ready';
  }

  // The live card carries its state as classes: is-claimable when a reward is
  // ready, is-complete when it was claimed, is-claimable-noGold when Gold is
  // needed. The class wins over the card text, which can hold any description.
  function achievementsClassState(className) {
    const cls = String(className || '');
    if (/(?:^|\s)is-claimable-no-?gold(?:\s|$)/i.test(cls)) return 'locked';
    if (/(?:^|\s)(?:is-complete|is-claimed)(?:\s|$)/i.test(cls)) return 'claimed';
    if (/(?:^|\s)is-claimable(?:\s|$)/i.test(cls)) return 'ready';
    return '';
  }

  // Nitro Gold rows never carry a real claim: the site prints "Requires Nitro
  // Gold Membership To Claim!" with an "Upgrade Now To Claim" link. Those rows
  // stay locked for this script, whatever button text they show. A Gold member
  // sees "Nitro Gold Member" on the same card and can claim it, so that text
  // alone is not a lock.
  function achievementsGoldLocked(text) {
    return /requires?\s+(?:a\s+)?nitro\s*gold|nitro\s*gold\s+(?:membership\s+)?(?:is\s+)?required|gold\s+membership\s+to\s+claim|upgrade\s+(?:now\s+)?to\s+claim/i.test(String(text || ''));
  }

  // The claim control of one row: a real Claim/Collect button, never the
  // "Upgrade Now To Claim" link of a Gold row. Returns null when the row has
  // no usable control, so a row is only ready when it can really be claimed.
  function achievementsClaimButton(node) {
    if (!node || !node.querySelectorAll) return null;
    let controls = [];
    try { controls = Array.from(node.querySelectorAll('button, a, [role="button"]')); } catch { controls = []; }
    const usable = controls.filter((el) => !achievementsGoldLocked(el.textContent || ''));
    for (const el of usable) {
      if (/claim|collect/i.test(String(el.textContent || ''))) return el;
    }
    for (const el of usable) {
      if (/open|reward/i.test(String(el.textContent || ''))) return el;
    }
    return null;
  }

  // The id of one achievement card: a data attribute first, then the id in the
  // claim link. The scan and the button lookup share this rule, so a card whose
  // id only lives in its link is found the same way in both places.
  function achievementIdFromNode(node) {
    if (!node) return '';
    const dataId = node.dataset && (node.dataset.achievementId || node.dataset.achievement || node.dataset.id);
    if (dataId) return String(dataId).trim();
    const link = node.querySelector ? node.querySelector('a[href*="/claim"], a[href*="achievement"]') : null;
    if (link) {
      const href = String(link.getAttribute('href') || '');
      const idMatch = href.match(/claim\/id\/(\d+)/) || href.match(/achievements?\/(\d+)/) || href.match(/[?&]id=(\d+)/);
      if (idMatch) return idMatch[1];
    }
    const attr = node.getAttribute ? (node.getAttribute('data-id') || node.getAttribute('data-achievement-id') || '') : '';
    return String(attr || '').trim();
  }

  // The key of one achievement card: the real id when the card has one, else a
  // text key. The live /achievements page renders cards with no data
  // attributes, so the scan and the button lookup both use this rule to find
  // the same card again. A text key is never sent to the claim API.
  function achievementKeyFromNode(node) {
    if (!node) return '';
    const id = achievementIdFromNode(node);
    if (id) return id;
    const text = normalize((node.textContent || '')).trim();
    return `t:${text.slice(0, 80)}`;
  }

  // Reads the current /achievements markup into plain rows. Every row needs a
  // key: the real id (data-id / data-achievement-id / data-achievement / the id
  // in the claim button's href) or, when the card has none, the heading text.
  // Rows that carry no id fall back to the key, which is enough for counting
  // and for pressing the card's own button, but never for an API claim.
  function achievementsFromDocument(root) {
    const doc = root || document;
    const rows = [];
    const seen = new Set();

    const cardSelectors = [
      '[data-achievement-id]', '[data-achievement]', '[data-id].achievement',
      '.achievement', '.achievement-card', '.achievement-row', '.achv', '.achv-row', '.achievement-item',
    ];
    let candidates = [];
    for (const selector of cardSelectors) {
      try {
        const found = doc.querySelectorAll(selector);
        if (found && found.length) candidates = candidates.concat(Array.from(found));
      } catch { /* older DOM without matches */ }
    }
    // A row nested inside another row is the same achievement.
    candidates = candidates.filter((node) => !candidates.some((other) => other !== node && other.contains && other.contains(node)));

    for (const node of candidates) {
      const text = normalize((node.textContent || '')).trim();
      if (!text && !(node.querySelector && node.querySelector('button, a, [role="button"]'))) continue;
      const id = achievementIdFromNode(node);
      const key = id || `t:${text.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const button = achievementsClaimButton(node);
      const label = normalize((button && button.textContent || '')).trim();
      const cls = String(node.className || '');
      // The live page marks a Gold row with the `is-claimable-noGold` class, a
      // claimed card with `is-complete` and a ready card with `is-claimable`;
      // none of them has a data attribute.
      const clsState = achievementsClassState(cls);
      const gold = achievementsGoldLocked(text) || clsState === 'locked';
      const disabled = Boolean(cls && /locked|disabled|is-complete|is-claimed|claimed/i.test(cls));
      let state = gold ? 'locked' : (clsState || achievementStateFromText(`${text} ${label}`));
      if (disabled && state === 'ready') state = /claim/i.test(label) ? 'claimed' : 'locked';
      if (!gold && !/claim|collect|open|reward/i.test(label) && state === 'ready' && /locked|in progress/i.test(text)) state = 'locked';
      // A row that shows an unfinished counter ("3 / 20 Total Races") and has no
      // claim control is still in progress, not ready.
      const frac = text.match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/);
      const unfinished = Boolean(frac) && Number(frac[1].replace(/,/g, '')) < Number(frac[2].replace(/,/g, ''));
      if (!gold && state === 'ready' && !button && unfinished) state = 'locked';
      rows.push({ id, key, text, label, state, gold });
    }
    return rows;
  }

  // Achievement reward modal: after a claim the site opens a transparent modal
  // (`modal--achmoney`, `modal--achloot`, `modal--achcar`; inside it
  // `.modal-achInterior`, `.modal-achBG`, `.modal-achBox`) with a Close button
  // and, for a car, title, sticker or trail reward, an Equip button or link.
  // The modal has no X (`hideClose: true`), so the script presses Close and
  // never Equip. Other cards that mention earned or unlocked rewards return
  // null here and keep their own handlers.
  function achievementRewardKind(root) {
    if (!root) return null;
    const className = String(root.className || '');
    const html = typeof root.innerHTML === 'string' ? root.innerHTML : '';
    const text = String(root.textContent || '').replace(/\s+/g, ' ').trim();
    if (/events--rewards|takeoverTemp/.test(className)) return null;
    if (/(event car|race without event car|disqualif|logout warning|session will expire|currently in a race|mystery box|lootbox)/i.test(text)) return null;
    const classes = `${className} ${html}`;
    if (/modal--ach[a-z]/i.test(classes) || /modal-ach(?:Box|Interior|NewTitle|BG|Name|Crit|Title|MoneyEarned|Car|Sticker|BGInterior)/.test(classes)) return 'achievement';
    if (/daily[- ]challenge|problem claiming/i.test(text)) return null;
    if (/nice!\s*you have earned|whoa!\s*you have unlocked|awesome!\s*you have unlocked the title|cool!\s*you have earned a new (?:sticker|trail)|equip (?:car|title now|trail now|your sticker)/i.test(text)) return 'achievement';
    return null;
  }

  // Safe close control of the achievement reward modal: the X first (the live
  // modal hides it), then a button whose whole label is "Close". A disabled or
  // tiny control is skipped, and a link to another page is never used. The
  // Equip and Learn More controls never match the exact Close label.
  function achievementRewardCloseButton(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    const attr = (item, name) => (item && typeof item.getAttribute === 'function' ? item.getAttribute(name) : null);
    const usable = (item) => {
      if (!item) return false;
      if (item.disabled === true || attr(item, 'aria-disabled') === 'true') return false;
      const rect = typeof item.getBoundingClientRect === 'function'
        ? item.getBoundingClientRect()
        : { width: 0, height: 0 };
      if (!rect || rect.width < 8 || rect.height < 8) return false;
      const href = attr(item, 'href');
      if (href && !/^(#|javascript:)/i.test(String(href).trim())) return false;
      return true;
    };
    const xSelectors = 'button.modal-close, button[aria-label="Close"], [data-testid="close"]';
    const closeX = Array.from(root.querySelectorAll(xSelectors)).find(usable);
    if (closeX) return { button: closeX, label: 'Close', x: true };
    const buttons = Array.from(root.querySelectorAll('button, .btn, [role="button"], a')).filter(usable);
    const close = buttons.find((item) => /^close$/i.test(String(item.textContent || attr(item, 'aria-label') || '').trim()));
    if (!close) return null;
    return { button: close, label: 'Close', x: false };
  }

  function achievementRewardPick(root) {
    if (!achievementRewardKind(root)) return null;
    return achievementRewardCloseButton(root);
  }

  // Claims made today (local date): the saved view keeps the date and the
  // count, so a new day starts at zero without a reset pass.
  function achievementsToday(view, dayKey) {
    if (!view || view.todayKey !== dayKey) return 0;
    return Number(view.todayCount) > 0 ? Number(view.todayCount) : 0;
  }

  // One summary object shared by the queue, the panel and the LOG line:
  // claimed (done), left (claimable now), locked (not earned yet), total.
  function achievementsSummary(rows) {
    const list = Array.isArray(rows) ? rows : [];
    let claimed = 0;
    let left = 0;
    let locked = 0;
    for (const row of list) {
      if (!row) continue;
      if (row.state === 'claimed') claimed += 1;
      else if (row.state === 'locked') locked += 1;
      else left += 1;
    }
    return { total: claimed + left + locked, claimed, left, locked };
  }

  // A claim is only sent when the response says so. The v2 body may nest the
  // result under `data` or `results`; a bare `{ success: true }` or
  // `{ reward: true }` counts too. Anything else is a refusal, and a refusal is
  // never counted or retried in a loop.
  function achievementClaimAccepted(body, status) {
    const code = Number(status) || 0;
    if (code < 200 || code >= 300) return false;
    if (!body || typeof body !== 'object') return code === 200 || code === 204;
    const inner = body.data && typeof body.data === 'object' ? body.data : (body.results && typeof body.results === 'object' ? body.results : body);
    if (inner.success === true || inner.reward === true || inner.claimed === true || inner.updated === true) return true;
    if (inner.success === false || body.success === false) return false;
    if (body.error || (inner && inner.error)) return false;
    return true;
  }

  // Candidate URLs for one claim, most specific first. The v2 path is tried
  // before the old one; the old `claim/id/<id>` shape is the one the 2018 API
  // documentation names. The loop stops at the first 2xx.
  function achievementClaimUrls(id, version) {
    const key = encodeURIComponent(String(id == null ? '' : id));
    if (!key) return [];
    const legacy = [`/api/achievements/claim/id/${key}`, `/api/achievements/claim/${key}`];
    const v2 = [`/api/v2/achievements/claim/${key}`, `/api/v2/achievements/claim/id/${key}`];
    // version 1 asks for the legacy shape first; anything else tries v2 first.
    return Number(version) === 1 ? [...legacy, ...v2] : [...v2, ...legacy];
  }

  // When the page has no claim buttons but has unclaimed rows with ids, the
  // claim goes through the API instead (the same fallback the Mystery Box
  // uses while racing). Returns null when there is nothing to claim by API.
  function achievementApiTarget(rows) {
    const list = Array.isArray(rows) ? rows : [];
    for (const row of list) {
      if (row && row.state === 'ready' && row.id) return row;
    }
    return null;
  }

  // Reward value written on a card ("250 tokens", "500 XP", "reward: 100 cash"):
  // returns { amount, unit } or { amount: 0, unit: '' } when the card names none.
  function achievementRewardValue(text) {
    const t = String(text || '');
    const m = t.match(/(\d[\d,]*)\s*(tokens?|xp|nitro cash|cash|dollars?|points?)\b/i)
      || t.match(/\b(tokens?|xp|nitro cash|cash|dollars?|points?)\s*:?\s*(\d[\d,]*)/i);
    if (!m) return { amount: 0, unit: '' };
    const first = /^\d/.test(m[1]);
    const num = first ? m[1] : m[2];
    const raw = (first ? m[2] : m[1]).toLowerCase();
    let unit = raw;
    if (raw.startsWith('token')) unit = 'tokens';
    else if (raw.startsWith('point')) unit = 'points';
    else if (raw.startsWith('dollar')) unit = 'dollars';
    else if (raw.startsWith('nitro') || raw === 'cash') unit = 'cash';
    const amount = Number(String(num).replace(/,/g, ''));
    return { amount: Number.isFinite(amount) ? amount : 0, unit };
  }

  // Claim order: ready rows with the biggest reward first, ties keep page order.
  function achievementsClaimOrder(rows) {
    const list = Array.isArray(rows) ? rows.filter((row) => row && row.state === 'ready') : [];
    return list
      .map((row, index) => ({ row, index, value: achievementRewardValue(`${row.text || ''} ${row.label || ''}`).amount }))
      .sort((a, b) => (b.value - a.value) || (a.index - b.index))
      .map((item) => item.row);
  }

  // Total value still waiting in the ready rows, per unit: `2 rewards ready · 750 tokens`.
  function achievementsReadyReward(rows) {
    const list = Array.isArray(rows) ? rows.filter((row) => row && row.state === 'ready') : [];
    const totals = new Map();
    for (const row of list) {
      const value = achievementRewardValue(`${row.text || ''} ${row.label || ''}`);
      if (value.amount > 0 && value.unit) totals.set(value.unit, (totals.get(value.unit) || 0) + value.amount);
    }
    const parts = [];
    for (const [unit, amount] of totals) parts.push(`${amount.toLocaleString('en-US')} ${unit}`);
    let text = `${list.length} ${list.length === 1 ? 'reward' : 'rewards'} ready`;
    if (parts.length) text += ` · ${parts.join(' · ')}`;
    return { count: list.length, byUnit: Object.fromEntries(totals), text };
  }

  // One-line LOG row and panel text. Kept here so the unit test pins the exact
  // wording: `achievements rewards: 3 claimed · 2 left · ready`.
  function achievementsLine(summary, state) {
    const s = summary || { claimed: 0, left: 0, locked: 0 };
    const parts = [`${s.claimed || 0} claimed`, `${s.left || 0} left`];
    if (s.locked) parts.push(`${s.locked} locked`);
    parts.push(state || 'none');
    return `achievements rewards: ${parts.join(' · ')}`;
  }

  // The human pause between two claims: drawn from CONFIG.achievements.gapMs
  // and never below its floor, so a 0 configured value cannot turn the loop
  // into a burst of requests.
  function achievementsDelay(rng, range) {
    const cfg = CONFIG.achievements || {};
    const bounds = Array.isArray(range) ? range : (cfg.gapMs || [2500, 6500]);
    const lo = Math.max(cfg.minGapMs || 2000, Number(bounds[0]) || 0);
    const hi = Math.max(lo, Number(bounds[1]) || lo);
    const pick = Math.random;
    const r = typeof rng === 'function' ? rng() : pick();
    const value = Math.round(lo + (hi - lo) * (Number.isFinite(r) ? r : 0.5));
    return Math.min(30000, Math.max(cfg.minGapMs || 2000, value));
  }

  //
  // Rewards claim log: one small entry { at, id } per claimed reward, newest
  // last, capped at 60 rows. It lives next to the queue state under its own
  // key so a state rewrite never drops the history.
  const ACH_LOG_KEY = 'ntQueue:achLog';
  function achievementsLogAppend(id, at, cap = 60) {
    let list = [];
    try {
      const raw = localStorage.getItem(ACH_LOG_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) list = parsed;
    } catch { list = []; }
    const stamp = Number.isFinite(Number(at)) ? Number(at) : Date.now();
    list = list.filter((row) => row && Number(row.at) > 0)
      .concat([{ at: stamp, id: id == null ? null : String(id) }]);
    const limit = Math.max(1, Math.min(200, Math.round(Number(cap) || 60)));
    if (list.length > limit) list = list.slice(-limit);
    try { localStorage.setItem(ACH_LOG_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
    return list;
  }
  function achievementsLogRead() {
    try {
      const raw = localStorage.getItem(ACH_LOG_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }

  // Full auto (round 93): start, play, collect, repeat. Between races the
  // queue opens /achievements by itself when a look is due, claims what is
  // ready and goes back to racing. This pure planner says what the next step
  // is; 90-queue.js does the navigating. Missing input never visits.
  function achAutoPlan(input) {
    const i = input || {};
    if (!i.enabled) return { action: 'off', reason: 'achievements off' };
    if (!i.armed) return { action: 'idle', reason: 'bot not armed' };
    if (!i.signedIn) return { action: 'idle', reason: 'signed out' };
    if (!i.online) return { action: 'wait', reason: 'offline' };
    const now = Number(i.now) || 0;
    const maxRun = Math.max(1, Math.round(Number(i.maxPerRun) || 5));
    if (i.onAchievements) {
      if ((Number(i.claimsThisVisit) || 0) >= maxRun) return { action: 'return', reason: 'visit claims cap reached' };
      if (!(Number(i.ready) > 0)) return { action: 'return', reason: 'nothing left to claim' };
      if ((Number(i.gapLeft) || 0) > 0) return { action: 'wait', reason: 'human pause after claim' };
      if (i.blocked) return { action: 'wait', reason: String(i.blocked) };
      return { action: 'claim', reason: 'reward ready' };
    }
    if (i.racing) return { action: 'wait', reason: 'race in progress' };
    if (i.between !== true) return { action: 'wait', reason: 'no safe moment between races' };
    if (i.blocked) return { action: 'wait', reason: String(i.blocked) };
    const nextAt = Number(i.nextAt) || 0;
    if (nextAt > now + 1000 && nextAt <= now + 86400000) return { action: 'wait', reason: 'next check later' };
    return { action: 'visit', reason: Number(i.ready) > 0 ? 'rewards waiting' : 'scheduled check' };
  }

  // Where the bot goes back after a visit. Only a same-site path is accepted;
  // the achievements and login pages are never a return target.
  function achAutoReturnPath(saved, fallback) {
    const path = typeof saved === 'string' ? saved.trim() : '';
    const back = typeof fallback === 'string' && fallback.trim() ? fallback.trim() : '/race';
    if (!path || path[0] !== '/' || path.startsWith('//')) return back;
    if (path === '/achievements' || path.startsWith('/achievements/') || path.startsWith('/achievements?')) return back;
    if (path === '/login' || path.startsWith('/login/') || path.startsWith('/login?')) return back;
    return path;
  }

  // Next look after full auto leaves /achievements (round 112): the routine
  // wait plus the full-auto interval, but never earlier than a backoff that is
  // already saved (HTTP 429 rate limit 15 min, refused claim 30 min). The
  // return step used to write its own 10 minute timer over those pauses, so
  // full auto went back to the page too early. Stale or absurd saved values
  // (in the past, more than a day out) are ignored.
  function achAutoNextLook(now, delayMs, everyMs, savedNextAt) {
    const stamp = Number(now) || 0;
    const base = Math.max(600, Number(delayMs) || 1800);
    const every = Math.max(0, Number(everyMs) || 600000);
    const routine = stamp + base + every;
    const saved = Number(savedNextAt) || 0;
    if (saved > routine && saved <= stamp + 86400000) return saved;
    return routine;
  }

  // One line for the panel: what full auto is doing and when it looks again.
  // `sweep` is the text of the last finished sweep (`achSweepSummary`); it is
  // appended only while waiting for the next check or while returning, so the
  // row says what the sweep found: `next check in 10m · swept 3 categories · 2 claimed`.
  function achAutoLine(plan, nextAt, now, sweep) {
    const p = plan || { action: 'off', reason: '' };
    const left = Math.max(0, Math.round(((Number(nextAt) || 0) - (Number(now) || 0)) / 60000));
    const sw = typeof sweep === 'string' ? sweep.trim() : '';
    const tail = sw ? ` · ${sw}` : '';
    if (p.action === 'off') return 'full auto · off';
    if (p.action === 'idle') return `full auto · ready (${p.reason})`;
    if (p.action === 'visit') return 'full auto · going to collect now';
    if (p.action === 'claim') return 'full auto · claiming rewards';
    if (p.action === 'return') return `full auto · back to racing (${p.reason})${tail}`;
    if (p.reason === 'next check later') return `full auto · next check in ${left}m${tail}`;
    return `full auto · waiting (${p.reason})`;
  }

  // What a finished sweep did, for the full auto row: how many category pages
  // were checked (unique, same normalisation as the sweep list) and how many
  // rewards were claimed during the visit. No page gives an empty text, so
  // the line never shows a zero sweep.
  function achSweepSummary(visited, claimed) {
    const seen = new Set((Array.isArray(visited) ? visited : [])
      .map((entry) => String(entry || '').replace(/\/+$/, '').toLowerCase())
      .filter(Boolean));
    const categories = seen.size;
    const count = Math.max(0, Math.round(Number(claimed) || 0));
    if (!categories) return { categories: 0, claimed: count, text: '' };
    let text = `swept ${categories} ${categories === 1 ? 'category' : 'categories'}`;
    if (count > 0) text += ` · ${count} claimed`;
    return { categories, claimed: count, text };
  }

  // Category tabs on the achievements page. Each tab is a same-site path like
  // /achievements/winning; the page itself, claim endpoints and every other
  // link are dropped. Order is the page order, so the sweep walks top to bottom.
  function achievementsCategoryLinks(doc, currentPath, cap = 12) {
    const root = doc || (typeof document !== 'undefined' ? document : null);
    const here = String(currentPath || '').replace(/\/+$/, '').toLowerCase();
    const limit = Math.max(1, Math.min(24, Math.round(Number(cap) || 12)));
    const out = [];
    let links = [];
    if (root) {
      try { links = Array.from(root.querySelectorAll('a[href]')); } catch { links = []; }
    }
    for (const link of links) {
      let href = String((link && link.getAttribute && link.getAttribute('href')) || '').trim();
      if (!href) continue;
      href = href.replace(/^https?:\/\/(?:www\.)?nitrotype\.com(?=\/)/i, '');
      if (href[0] !== '/') continue;
      const clean = href.split(/[?#]/)[0].replace(/\/+$/, '');
      const match = clean.match(/^\/achievements\/([a-z0-9][a-z0-9-]*)$/i);
      if (!match) continue;
      const path = `/achievements/${match[1].toLowerCase()}`;
      if (path === here || out.includes(path)) continue;
      out.push(path);
      if (out.length >= limit) break;
    }
    return out;
  }

  // Next category page to sweep: the first one in `all` that was not visited
  // in this visit (`seen`) and is not the page the bot is on. Null means the
  // sweep is done and the bot can go back to racing.
  function achSweepNext(all, seen, currentPath) {
    const list = Array.isArray(all) ? all : [];
    const visited = new Set((Array.isArray(seen) ? seen : [])
      .map((entry) => String(entry || '').replace(/\/+$/, '').toLowerCase()));
    const here = String(currentPath || '').replace(/\/+$/, '').toLowerCase();
    for (const entry of list) {
      const path = String(entry || '').replace(/\/+$/, '').toLowerCase();
      if (!path || path === here || visited.has(path)) continue;
      return path;
    }
    return null;
  }

  // One line for the panel while the sweep walks the categories.
  function achSweepLine(index, total) {
    const at = Math.max(1, Math.round(Number(index) || 1));
    const of = Math.max(at, Math.round(Number(total) || at));
    return `full auto · checking category ${at}/${of}`;
  }

  // The panel-facing view of the saved achievements state. Missing or older
  // state is `off`/`none` instead of a guessed number.
  function achievementsStatusText(view) {
    if (!view || !view.enabled) return 'off';
    if (view.state === 'running') return 'claiming';
    if (view.state === 'limited') return `rate-limited, retry in ${view.retryMin || 1}m`;
    if (view.state === 'signed-out' || view.state === 'login') return 'wait for sign in';
    if (view.state === 'offline') return 'offline';
    if (view.state === 'error') return 'last claim failed';
    if (view.state === 'ready') return 'ready';
    if (view.state === 'empty') return 'no unclaimed rewards';
    if (view.state === 'done') return 'done';
    return 'waiting';
  }
