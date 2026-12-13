
  /* ==========================================================================
   * 15. STICKERS (COUNTDOWN AND RACE)
   * ========================================================================== */
  // One sticker per race, with the clock running and only once. `chance`
  // stays at 100 by explicit request; the daily challenge no longer needs a
  // boost, but it is kept for accounts with an old configuration. If the chat
  // is not mounted when the time comes, the next tick retries.
  function stickerChallengePending() {
    if (CONFIG.stickers.challengeBoost === false) return null;
    try {
      return challengeProgressAll().find((item) => item
        && Number(item.goal) > 0
        && Number(item.progress) < Number(item.goal)
        && /sticker/i.test(`${item.short || ''} ${item.title || ''}`)) || null;
    } catch {
      return null;
    }
  }

  // The garage can be slow to write `user.challenges`; meanwhile the counter
  // stays at 0 even if the challenge already has races. Without a cap, the
  // boost would send stickers in every race of the day. The ledger lives in
  // the top window (it survives each race reload) and records the progress
  // seen at the start and the sends made: at the goal it turns off even if
  // progress is still 0.
  const localStickerBoost = {};

  function stickerBoostLedger() {
    try {
      const top = window.top;
      if (top && (!top.__ntaStickerBoost || typeof top.__ntaStickerBoost !== 'object')) {
        top.__ntaStickerBoost = {};
      }
      if (top && top.__ntaStickerBoost) return top.__ntaStickerBoost;
    } catch { /* cross-origin */ }
    return localStickerBoost;
  }

  function stickerBoostPlan(challenge, ledger = stickerBoostLedger()) {
    if (!challenge || !ledger) return { boost: false, remaining: 0, entry: null };
    const key = String(challenge.key || challenge.title || 'sticker');
    const goal = Math.max(0, Number(challenge.goal) || 0);
    const progress = Math.max(0, Number(challenge.progress) || 0);
    // The ledger lives in the top window and survives races, reloads and days.
    // The daily challenge resets at midnight, but the same challenge id comes
    // back; without the day stamp the old baseline and sends would mark it done
    // and the boost would stay off for the whole new day.
    const day = localDayKey();
    let entry = ledger[key];
    if (!entry || !Number.isFinite(Number(entry.baseline)) || entry.day !== day) {
      entry = { baseline: progress, sent: 0, at: Date.now(), day };
      ledger[key] = entry;
    }
    const used = Math.max(0, Number(entry.baseline) || 0) + Math.max(0, Number(entry.sent) || 0);
    const remaining = Math.max(0, goal - used);
    return { boost: remaining > 0, remaining, entry, key };
  }

  function noteStickerBoostSent(plan) {
    if (!plan || !plan.entry) return;
    plan.entry.sent = Math.max(0, Number(plan.entry.sent) || 0) + 1;
    plan.entry.at = Date.now();
  }

  function stickerBoostRemaining() {
    const challenge = stickerChallengePending();
    if (!challenge) return 0;
    return Math.max(0, Number(stickerBoostPlan(challenge).remaining) || 0);
  }

  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.stickerChallengePending = () => Boolean(stickerChallengePending());
  window.__ntaDebug.stickerBoostPlan = () => {
    const challenge = stickerChallengePending();
    return challenge ? stickerBoostPlan(challenge) : null;
  };
  window.__ntaDebug.stickerBoostSent = () => {
    const challenge = stickerChallengePending();
    if (!challenge) return false;
    noteStickerBoostSent(stickerBoostPlan(challenge));
    return true;
  };

  function countdownSticker() {
    if (!CONFIG.stickers.autoSticker || CONFIG.stickers.enabled === false) return false;
    if (session.autoStickerSent || session.typing || Number(session.chars) > 0) return false;
    if (session.stopped || standbyActive()) return false;
    const opts = [...document.querySelectorAll('.raceChat-pickerOpt')]
      .filter((node) => node && node.isConnected !== false);
    if (!opts.length) return false;
    const app = findTypingApp();
    if (!app || typeof app.handleKeyPress !== 'function') return false;
    const choice = Math.min(opts.length, 8, Math.max(1, Math.trunc(Number(CONFIG.stickers.autoStickerChoice) || 1)));
    const key = String(choice);
    // The game reads 1-8 in its own key handler, and its keyboard listener
    // drops untrusted DOM events before that handler runs. Call the same
    // handler the typing path uses, with the key the handler maps to a sticker.
    try {
      app.handleKeyPress('keydown', { key });
    } catch (error) {
      log(`Countdown sticker ${key} failed: the game handler threw.`, error);
      return false;
    }
    session.autoStickerSent = true;
    log(`Countdown sticker ${key} sent before GO.`);
    return true;
  }

  window.__ntaDebug.countdownSticker = () => countdownSticker();

  function initStickers() {
    let sentThisRace = false;
    let pending = false;
    let challengeNoted = false;

    // The chat may be closed: visible options are used when present, otherwise
    // the hidden ones (which is what the original script did).
    const options = () => {
      const all = [...document.querySelectorAll('.raceChat-pickerOpt')];
      if (!all.length) return [];
      const shown = all.filter(isVisible);
      return shown.length ? shown : all;
    };

    let lastIndex = -1;

    function send() {
      // The wait may end after the turn was already handed to another copy.
      if (standbyActive()) return false;
      const opts = options();
      if (!opts.length) return false;

      let index;
      if (CONFIG.stickers.choice > 0) {
        index = Math.min(CONFIG.stickers.choice, opts.length) - 1;
      } else {
        index = Math.floor(Math.random() * opts.length);

        // Repeating the same sticker two races in a row stands out more than
        // varying: with more than one option, the previous one is avoided.
        if (opts.length > 1 && index === lastIndex) {
          index = (index + 1 + Math.floor(Math.random() * (opts.length - 1))) % opts.length;
        }
      }

      lastIndex = index;
      const target = opts[index].firstElementChild || opts[index];
      target.click();
      log(`Sticker ${index + 1}/${opts.length} sent.`);
      return true;
    }

    setInterval(() => {
      // Auto sticker owns the countdown send: never add a second key in the race.
      if (CONFIG.stickers.autoSticker) return;
      // Stickers are automation: nothing is sent while stopped, and turning
      // them off in TUNE must take effect without reloading the page.
      if (!CONFIG.stickers.enabled) return;
      if (session.stopped) return;
      // Another copy holds the keyboard: a sticker from the standby copy is a
      // duplicate action and reveals that two instances exist.
      if (standbyActive()) return;

      // New race: the session returns to zero and another sticker is allowed.
      if (session.chars === 0) {
        sentThisRace = false;
        return;
      }
      if (sentThisRace || pending) return;
      if (!options().length) return;

      // It is decided once per race, not on every tick. `sentThisRace` is only
      // set when the click really happened: if the chat was not mounted yet,
      // the next tick retries instead of losing the race.
      const challenge = stickerChallengePending();
      const plan = challenge ? stickerBoostPlan(challenge) : null;
      const boost = Boolean(plan && plan.boost);
      if (boost && !challengeNoted) {
        challengeNoted = true;
        log('Daily Challenge: sticker challenge pending; sending a sticker in every race until it is complete.');
      } else if (!boost) {
        challengeNoted = false;
      }
      if (!boost && CONFIG.stickers.chance < 100
        && Math.random() * 100 >= CONFIG.stickers.chance) return;

      pending = true;
      const [min, max] = CONFIG.stickers.delayMs;
      preciseSleep(min + Math.random() * (max - min)).then(() => {
        pending = false;
        if (session.chars > 0 && session.typing && !session.stopped) {
          const sent = send();
          if (sent) {
            sentThisRace = true;
            if (boost) noteStickerBoostSent(plan);
          }
        }
      });
    }, 700);
  }

