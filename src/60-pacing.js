
  /* ==========================================================================
   * 6. PACE
   * ========================================================================== */
  const LEFT_HAND = new Set('qwertasdfgzxcvb');
  const COMMON_BIGRAMS = new Set([
    'th', 'he', 'in', 'er', 'an', 're', 'on', 'at', 'en', 'nd', 'ti', 'es',
    'or', 'te', 'of', 'ed', 'is', 'it', 'al', 'ar', 'st', 'to', 'nt', 'ng',
    'se', 'ha', 'as', 'ou', 'io', 'le', 've', 'co', 'me', 'de', 'hi', 'ri',
    'ro', 'ic', 'ne', 'ea', 'ra', 'ce', 'li', 'ch', 'll', 'be', 'ma', 'si',
  ]);

  // `forWpm` measures the cadence for a target without touching the session:
  // the harness asks "at 196 WPM, what delay do you ask per key?" and the
  // engine answers without changing what the current race is typing.
  function baseDelay(forWpm = raceWpm(), pausePerChar = MODEL_STATS.pausePerChar) {
    // T is the time per CORRECT character that targetWPM implies.
    const correctMs = 60000 / (forWpm * 5);

    // A mistake costs a whole keystroke (which does not advance) plus the
    // correction pause. With p mistakes per correct character, T = d(1 + p) + p*c,
    // hence d = (T - p*c) / (1 + p). Without this the measured WPM drops ~8% at
    // 97% accuracy, because the old discount was a flat 1%.
    const correction = average(CONFIG.humanize.correctionMs);
    const typingBudget = typingMsForAccepted(correctMs, raceAccuracyGoal(), correction);
    // trim: auto-calibration factor (see autocalibrate). 1 = as configured.
    // Same floor as autocalibrate and for the same reason: trim multiplies the
    // delay, so the value that can cross the ceiling is the LOW one (typing
    // faster), not the high one. An old, small trim is raised to the floor
    // instead of planning above the ceiling.
    // A pending win or top-3 challenge raises the race target to the account
    // ceiling; the trim may not make that race faster than the ceiling.
    const boost = typeof winChallengeBoostNow === 'function' ? winChallengeBoostNow() : { boost: false };
    const trimFloor = boost.boost ? 1 : Math.max(0.9, sessionTargetWpm() / paceCap());
    const trim = Math.max(session.trim, trimFloor);
    // The typing budget is the time per correct character. `nextDelay` adds the
    // word and punctuation pauses on top, so the base interval must leave their
    // average out or the race runs slower than the target. The old fixed 8.8 ms
    // discount overcorrected every lesson; this one is measured on the lesson
    // being typed.
    const motor = (typingBudget - pausePerChar) * trim;
    // After a scare (a DQ or a guard pause) the next races are typed a little
    // more slowly: that is what a person who has just been disqualified does,
    // and it leaves extra margin under the ceiling.
    const careful = session.carefulRaces > 0 ? CONFIG.humanize.carefulFactor : 1;
    // Close the loop inside the race: the clock says how the plan is really
    // going, and the remaining keys take more or less time so the race lands
    // within 5% of the target. It waits for 40 keys and 3 seconds, so a first
    // keystroke or a pause does not throw the delay.
    let live = 1;
    if (session.typing && typeof wpmNow === 'function'
      && Number(session.chars) >= 40 && Number(session.startedAt) > 0) {
      const elapsed = (Number(session.endedAt) || Date.now()) - Number(session.startedAt);
      const observed = elapsed >= 3000 ? wpmNow() : 0;
      if (observed > 0 && Number(forWpm) > 0) {
        // An early pause or a run of mistakes can drag the session average
        // under the plan. A gain of one only matched the plan from then on and
        // never repaid the lost time: a 60 s race ended 10 WPM under its
        // target. A gain above one repays the debt inside the same race, and
        // the band keeps the correction human.
        // The loop may not aim above the cap it is allowed to type. On a
        // 228/230 account the target sits over the cap, the HUD holds the
        // race at the cap, and comparing with the target made the loop speed
        // up against its own governor.
        const allowed = Math.min(Number(forWpm), paceCap());
        const ratio = observed / allowed;
        live = clamp(1 + 5 * (ratio - 1), 0.7, 1.3);
      }
    }

    return Math.max(12, motor * careful * live);
  }

  // Log-logistic by inverse transform: X = (U/(1-U))^(1/beta). Free typing
  // intervals are asymmetric with a right tail, and the log-logistic fits better
  // than the log-normal (Gonzalez et al. 2021, "On the shape of timings
  // distributions in free-text keystroke dynamics").
  function logLogistic(beta) {
    let u = Math.random();
    while (u === 0 || u === 1) u = Math.random();

    return Math.pow(u / (1 - u), 1 / beta);
  }

  // Log-logistic mean: (pi/beta)/sin(pi/beta). It rescales the cadence to the
  // WPM target: it changes the shape, not the mean.
  function logLogisticMean(beta) {
    return (Math.PI / beta) / Math.sin(Math.PI / beta);
  }

  // Fatigue: intervals grow slowly with time on task (+2% per hour, +6% cap).
  // Source: de Jong et al. 2020 (PLOS One): over two hours of real work the
  // inter-keystroke interval rises ~11.6 ms (~4%). Here it is a gentle drift that
  // resets when a session starts.
  let fatigueAt = 0;

  function fatigueFactor() {
    if (!fatigueAt) return 1;

    const { fatiguePerHour, fatigueMax } = CONFIG.humanize;
    const hours = (Date.now() - fatigueAt) / 3600000;
    const factor = 1 + hours * fatiguePerHour;

    // An odd config value must not end in machine typing: if the result is not
    // a sane number, fatigue is not applied.
    if (!Number.isFinite(factor) || !Number.isFinite(fatigueMax)) return 1;

    return clamp(factor, 1, fatigueMax);
  }

  // The same hand is slower than alternating hands; common digraphs are faster.
  // The same-hand/alternating ratio lands at 1.12/0.97 = ~1.15, inside the
  // +17-19% reported by Pinet et al. 2022 (beta = 0.16-0.17 in log-IKI for
  // unimanual transitions).
  function digraphFactor(previous, expected) {
    const a = (previous || '').toLowerCase();
    const b = (expected || '').toLowerCase();
    if (!/[a-z]/.test(a) || !/[a-z]/.test(b)) return 1;

    const { sameHandFactor, alternateHandFactor, commonBigramFactor, repetitionFactor } = CONFIG.humanize;
    // Repetition of one key is its own case: the same finger presses twice and
    // the mixed studies put it faster than a hand change (Dhakal et al. 2018).
    // A missing or junk knob is ignored so an old profile never breaks the cadence.
    if (a === b) {
      return Number.isFinite(repetitionFactor) && repetitionFactor > 0 ? repetitionFactor : 1;
    }
    let factor = LEFT_HAND.has(a) === LEFT_HAND.has(b) ? sameHandFactor : alternateHandFactor;
    if (COMMON_BIGRAMS.has(a + b)) factor *= commonBigramFactor;
    return factor;
  }

  // Per-word model: a longer word is typed slower per letter and its first key
  // costs more; from there on intervals shorten. All three are in the literature
  // (Pinet et al. 2022 for length, position and hand; Baus et al. 2013 for
  // word-initiation latency).
  function wordShapeFactor(pos, length) {
    const { wordLengthPerLetter, wordLengthClamp, wordStartFactors } = CONFIG.humanize;
    const lengthFactor = clamp(1 + wordLengthPerLetter * (length - 5), wordLengthClamp[0], wordLengthClamp[1]);

    if (pos === 0) return lengthFactor * wordStartFactors[0];
    if (pos === 1) return lengthFactor * wordStartFactors[1];
    return lengthFactor * wordStartFactors[2];
  }

  // Position and length of the word for the current character: two short
  // walks (back to the previous space, forward to the next), no tables or
  // cache to maintain.
  function wordContext(content, index) {
    if (!content) return { pos: 0, length: 1 };

    let start = index;
    while (start > 0 && content[start - 1] !== ' ') start--;

    let end = index;
    while (end < content.length && content[end] !== ' ') end++;

    return { pos: index - start, length: Math.max(1, end - start) };
  }

  // Pauses at the start of a word. The "thinking" pause exceeds 500 ms, the
  // threshold the literature uses to classify an interval as a pause. The
  // pauses are placed on a schedule, not rolled at every space: a 60 s race
  // has about 550 spaces, so a rolled 1% hesitation could land two long
  // pauses in the last ten seconds and pull the measured WPM 9 under target
  // with no time left to repay them. A scheduled pause keeps the same mean
  // spacing and cost, and spreads the long ones across the race.
  function wordPause(previous) {
    if (previous !== ' ') return 0;
    if (CONFIG.humanize.pauses === false) return 0;
    const { wordPauseChance, wordPauseMs, hesitationChance, hesitationMs } = CONFIG.humanize;
    if (session.pauseKey !== session.startedAt) {
      session.pauseKey = session.startedAt;
      session.pauseSpaces = 0;
      session.nextHesitation = 0;
      session.nextWordPause = 0;
    }
    session.pauseSpaces = (Number(session.pauseSpaces) || 0) + 1;
    const gap = (chance, low) => Math.max(
      low,
      Math.round((1 / Math.max(0.0001, Number(chance) || 0))
        * (0.75 + 0.5 * Math.random()))
    );
    if (!(Number(session.nextHesitation) > 0)) {
      session.nextHesitation = gap(hesitationChance, 1);
    }
    if (session.pauseSpaces >= session.nextHesitation) {
      session.nextHesitation = session.pauseSpaces + gap(hesitationChance, 1);
      return randInt(hesitationMs[0], hesitationMs[1]);
    }
    if (!(Number(session.nextWordPause) > 0)) {
      session.nextWordPause = gap(wordPauseChance, 1);
    }
    if (session.pauseSpaces >= session.nextWordPause) {
      session.nextWordPause = session.pauseSpaces + gap(wordPauseChance, 1);
      return randInt(wordPauseMs[0], wordPauseMs[1]);
    }
    return 0;
  }

  // Pause after punctuation: the gap after a comma or a sentence ending is
  // longer than a normal word boundary (Fuchs & Krivokapic 2016). It applies
  // to the space after the mark, where the typist breathes.
  function punctuationPause(content, index) {
    if (!content || index < 2 || content[index - 1] !== ' ') return 0;
    if (CONFIG.humanize.pauses === false) return 0;

    const before = content[index - 2];
    const { sentencePauseMs, commaPauseMs } = CONFIG.humanize;

    if (before === '.' || before === '!' || before === '?') return randInt(sentencePauseMs[0], sentencePauseMs[1]);
    if (before === ',') return randInt(commaPauseMs[0], commaPauseMs[1]);
    return 0;
  }

  // Reference text: a typical Nitro Type lesson with short words, long words, commas and
  // sentence endings. On it, the average gain of the model (digraph x word) and the average
  // pause per character are measured once. Without that normalization, these rules would move
  // the measured WPM: the scale is calculated so that the average cadence remains that of the
  // target.
  const REFERENCE_TEXT = 'the quick brown fox jumps over the lazy dog, and the race keeps going while the clock runs. a steady pace wins races, but nobody types the same way twice. ';

  function modelStats(text) {
    const lengths = String(text).split(' ').map((word) => Math.max(1, word.length));
    const h = CONFIG.humanize;
    let gain = 0;
    let pause = 0;
    let wordIndex = -1;
    let pos = 0;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const previous = i > 0 ? text[i - 1] : '';

      if (previous === ' ' || i === 0) {
        wordIndex++;
        pos = 0;
      }

      gain += digraphFactor(previous, char) * wordShapeFactor(pos, lengths[wordIndex] || 1);
      pos++;

      if (previous === ' ' && h.pauses !== false) {
        pause += h.wordPauseChance * average(h.wordPauseMs)
          + h.hesitationChance * average(h.hesitationMs);

        const before = i >= 2 ? text[i - 2] : '';
        if (before === '.' || before === '!' || before === '?') pause += average(h.sentencePauseMs);
        else if (before === ',') pause += average(h.commaPauseMs);
      }
    }

    return { gain: gain / text.length, pausePerChar: pause / text.length };
  }

  const MODEL_STATS = modelStats(REFERENCE_TEXT);

  // The pause and shape model is measured on the lesson being typed, once per
  // content string. The cache keeps the per-key path free of the model walk.
  // The mean gain must come from this lesson too: normalizing a symbol-heavy
  // lesson by the reference text was worth 8 WPM on the measured race.
  let shapeStatsCache = {
    text: '',
    gain: MODEL_STATS.gain,
    pausePerChar: MODEL_STATS.pausePerChar,
  };
  function shapeStatsFor(content) {
    if (!content) return MODEL_STATS;
    if (shapeStatsCache.text !== content) {
      shapeStatsCache = { text: content, ...modelStats(content) };
    }
    return shapeStatsCache;
  }

  // The pause switch changes the reference mean and the cached lesson mean.
  // Calling this after the switch moves keeps the cadence at the same target:
  // without it the first lesson after the click would plan with the old mean.
  function refreshPauseModel() {
    const fresh = modelStats(REFERENCE_TEXT);
    MODEL_STATS.gain = fresh.gain;
    MODEL_STATS.pausePerChar = fresh.pausePerChar;
    shapeStatsCache = { text: '', gain: MODEL_STATS.gain, pausePerChar: MODEL_STATS.pausePerChar };
  }

  function nextDelay(content, index, forWpm = raceWpm()) {
    const expected = content ? content[index] || '' : '';
    const previous = content && index > 0 ? content[index - 1] : '';
    const { pos, length } = wordContext(content, index);

    // The base cadence already takes into account the expected pauses. Here goes everything
    // else: the shape of the log-logistic (divided by its mean, which is 1), the fatigue and
    // the character structure (digraph x word), normalized by the mean gain of this lesson
    // so that these rules do not move the measured WPM.
    const { shape } = CONFIG.humanize;
    const stats = shapeStatsFor(content);
    // At the 196 target a word pause is a hole in the cadence, not a human
    // beat: a 652 ms hesitation cost 18 keys of lost time. Treat the 85%
    // target as fast too. The plan is flat per key and the clock keeps the mean.
    const fast = Number(forWpm) >= 190;
    const pausePerChar = fast ? 0 : stats.pausePerChar;
    const scale = (baseDelay(forWpm, pausePerChar) / logLogisticMean(shape)) * fatigueFactor() / stats.gain;
    const delay = scale * digraphFactor(previous, expected) * wordShapeFactor(pos, length) * logLogistic(shape);

    // A non-finite interval must never happen: setTimeout(NaN) fires instantly
    // and that is machine typing (the exact bug that tripped the guard in the
    // bench tests).
    if (!Number.isFinite(delay)) return baseDelay(forWpm, stats.pausePerChar);

    // The site's own result corrects the whole interval (base, word pauses and
    // punctuation) when Nitro Type measures slower or faster than planned.
    // A site correction may not throw a race outside target ±5%; the in-race
    // loop closes the rest against the clock.
    const siteScale = clamp(Number(session.siteDelayScale) || 1, 0.95, 1.05);
    // The nitro debt is paid here: 1-2 ms per key are not noticeable, but they
    // add up to exactly the time it would take to type what it skipped.
    const pause = fast ? 0 : wordPause(previous) + punctuationPause(content, index);
    // The base cadence already pays for the accuracy goal, so the fast path
    // adds no second speed trim. That trim landed the race above target.
    const tuned = delay + pause + session.nitroSpread;
    const value = clamp(tuned * siteScale, 10, 4000);
    // A long log-logistic tail is a 100 ms gap, which reads as a stall in a
    // 55 ms cadence. At fast pace the plan cap leaves room for the press work
    // and the DOM update, and the real interval stays under 80 ms.
    return fast ? Math.min(66, value) : value;
  }

  /* ==========================================================================
   * 7. ACCURACY
   * ========================================================================== */
  const WRONG_POOL = 'abcdefghijklmnopqrstuvwxyz';

  // Physical neighbours on a QWERTY. Human errors are not random letters: the
  // typical mistake is the key next to it (a finger slip), not a 'q' when typing
  // an 'l'. With uniform luck, 1 in 4 errors landed on the far side of the
  // keyboard, which is exactly what a hand never does.
  const KEY_NEIGHBORS = {
    q: 'wa', w: 'qeas', e: 'wrsd', r: 'etdf', t: 'ryfg', y: 'tugh', u: 'yihj',
    i: 'uojk', o: 'ipkl', p: 'ol',
    a: 'qwsz', s: 'awedxz', d: 'serfcx', f: 'drtgvc', g: 'ftyhbv', h: 'gyujnb',
    j: 'huikmn', k: 'jiolm', l: 'kop',
    z: 'asx', x: 'zsdc', c: 'xdfv', v: 'cfgb', b: 'vghn', n: 'bhjm', m: 'njk',
  };

  function wrongChar(expected) {
    const lower = (expected || '').toLowerCase();
    const neighbors = KEY_NEIGHBORS[lower];

    // 85% slip to an adjacent key; the rest come from the pool. Space and
    // punctuation have no neighbours in the map and fall back to the pool.
    if (neighbors && Math.random() < 0.85) {
      return neighbors[randInt(0, neighbors.length - 1)];
    }

    let candidate = lower;
    while (candidate === lower) {
      candidate = WRONG_POOL[randInt(0, WRONG_POOL.length - 1)];
    }
    return candidate;
  }

  // Fixed mistake budget per race, with the mistakes placed on a schedule
  // instead of rolled per key. The older version compared the target with the
  // OBSERVED accuracy, which can only fall: a few early mistakes pushed
  // accuracy below target and the controller switched itself off for good.
  // The per-key roll then had a second defect: over a 60 s race its variance
  // could spend 4% of the keys on a 3% budget, and the race ended 10 WPM under
  // the target with the time already gone. The schedule keeps the budget over
  // the whole lesson and adds a small jitter, so the realized accuracy follows
  // the goal and the pacer can trust it.
  function rollError(content) {
    if (session.chars < 5) return false;                       // no mistakes at the start
    if (session.chars - session.lastErrorAt < 4) return false; // no clustered mistakes

    const chars = content ? content.length : 0;
    if (!chars) return false;

    // The race goal moves with the accuracy wave. Recomputing the budget from
    // the current goal keeps the mistakes tracking that wave instead of
    // freezing one count at the first key and calling the result varied.
    const desired = Math.max(1, Math.round((1 - raceAccuracyGoal() / 100) * chars));
    if (!session.errorBudget) {
      session.errorBudget = desired;
      session.errors = 0;
      session.nextErrorAt = 0;
    } else if (desired !== session.errorBudget) {
      const before = session.errorBudget;
      session.errorBudget = Math.max(session.errors, desired);
      // A wider budget moves the next mistake earlier; a narrower one leaves
      // the current schedule alone so the count cannot fall below the spent
      // mistakes.
      if (session.errorBudget > before) session.nextErrorAt = 0;
    }
    if (session.errors >= session.errorBudget) return false;

    // One mistake every `chars / errorBudget` keys, with a 0.75-1.25 jitter.
    // The first one starts inside the first step, so a short race still spends
    // its budget instead of loading every mistake at the end.
    const step = chars / session.errorBudget;
    if (!(Number(session.nextErrorAt) > 0)) {
      session.nextErrorAt = Math.max(6, Math.round(step * (0.4 + 0.4 * Math.random())));
    }
    if (session.chars < session.nextErrorAt) return false;

    session.nextErrorAt += step * (0.75 + 0.5 * Math.random());
    session.errors++;
    return true;
  }

  // Local sample for the dry run: ordinary lesson words with commas and full
  // stops. It never touches the site or the queue.
  const DRY_RUN_TEXT = 'the quick brown fox jumps over the lazy dog, and the race keeps going while the clock runs. a steady pace wins races, but nobody types the same way twice. every lesson mixes short words with longer ones, so the rhythm stays steady from the first key to the last.';

  // Dry run: simulate one full pass over a sample with the real pacer
  // (nextDelay) and the real accuracy schedule (rollError). Every session field
  // touched here is restored before returning, so the live session never moves
  // and the always-AUTO flow stays untouched.
  function dryRunSimulate(content = DRY_RUN_TEXT, forWpm = 0) {
    const text = String(content || DRY_RUN_TEXT);
    if (!text) return null;
    const cap = Number(CONFIG.wpm && CONFIG.wpm.hardCap) || 300;
    const planned = Math.round(Number(raceWpm()) || Number(sessionTargetWpm()) || 100);
    const goalWpm = clamp(Math.round(Number(forWpm) || planned || 100), 20, Math.max(20, cap));
    const keys = ['chars', 'total', 'errors', 'errorBudget', 'nextErrorAt', 'lastErrorAt',
      'startedAt', 'endedAt', 'typing', 'trim', 'carefulRaces', 'nitroSpread', 'siteDelayScale',
      'raceAccDrift', 'raceAccPhase', 'pauseKey', 'pauseSpaces', 'nextHesitation', 'nextWordPause',
      'racePlanWpm', 'missKeys', 'keyCounts'];
    const saved = {};
    for (const key of keys) saved[key] = session[key];
    try {
      session.chars = 0;
      session.total = text.length;
      session.errors = 0;
      session.errorBudget = 0;
      session.nextErrorAt = 0;
      session.lastErrorAt = 0;
      session.startedAt = 0;
      session.endedAt = 0;
      session.typing = false;
      session.trim = 1;
      session.carefulRaces = 0;
      session.nitroSpread = 0;
      session.siteDelayScale = 1;
      session.raceAccDrift = 0;
      session.raceAccPhase = 0;
      session.pauseKey = -1;
      session.pauseSpaces = 0;
      session.nextHesitation = 0;
      session.nextWordPause = 0;

      const correction = average(CONFIG.humanize.correctionMs);
      let attempts = 0;
      let errors = 0;
      let typed = 0;
      let ms = 0;
      while (typed < text.length) {
        session.chars = attempts;
        const fail = rollError(text);
        const delay = Number(nextDelay(text, typed, goalWpm));
        ms += Number.isFinite(delay) && delay > 0 ? delay : 0;
        attempts += 1;
        if (fail) {
          errors += 1;
          ms += correction;
        } else {
          typed += 1;
        }
      }
      if (!(ms > 0)) return null;
      return {
        target: goalWpm,
        chars: typed,
        words: Math.round(typed / 5),
        errors,
        wpm: (typed / 5) / (ms / 60000),
        accuracy: attempts > 0 ? clamp((1 - errors / attempts) * 100, 0, 100) : 100,
        seconds: ms / 1000,
      };
    } finally {
      for (const key of keys) session[key] = saved[key];
    }
  }

  /* ==========================================================================
   * 8. NITRO
   * ========================================================================== */
  function useNitro(app) {
    // Normal path: the same one used by typing, with the line break that the game interprets as
    // nitro (Enter jumps the current word, one per race since the 2019 change).
    try {
      app.handleKeyPress('character', new KeyboardEvent('keypress', {
        key: '\n', bubbles: true, cancelable: true,
      }));
      return true;
    } catch {
      return false;
    }
  }

  // If the game does not accept the `handleKeyPress` synthetic event, Enter is still the actual
  // nitro key: the keydown/keyup that listens to the document is dispatched. It is only called
  // when the index did NOT move, so as not to spend the nitro twice or trigger the "race again"
  // Enter in the results.
  function pressNitroKey() {
    try {
      for (const type of ['keydown', 'keyup']) {
        document.dispatchEvent(new KeyboardEvent(type, {
          key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
          bubbles: true, cancelable: true,
        }));
      }
      return true;
    } catch {
      return false;
    }
  }

  // Nitro distribution limit: more of this per key is noticeable in the cadence. The same
  // number is used to decide if the nitro is spent (see shouldUseNitro).
  const NITRO_MAX_SPREAD = 25;

  // Last word that Auto Nitro would use in the current race. It lives only in memory: the panel
  // shows it before spending the only nitro, and it is cleared when you spend it or when you
  // start another race.
  let nitroPreview = null;

  // The nitro is spent on the LONGEST word that leaves enough lesson to pay
  // for the time it gives away. It is chosen from the words still ahead: if the
  // best one is already behind (a mistake or a recovery), it does not announce
  // a word the bot can no longer skip. The first word is discarded:
  // shouldUseNitro does not fire on index 0.
  function nitroFits(content, index) {
    if (!content || index <= 0 || index >= content.length) return false;
    const length = wordContext(content, index).length;
    if (length < 4) return false;

    const left = content.length - (index + length);
    const perCharMs = 60000 / ((CONFIG.wpm.hardCap - 1) * 5);
    const planMs = 60000 / (sessionTargetWpm() * 5);
    // The price of the nitro is the time it gives away, at a ceiling price (length *
    // perCharMs), and is distributed among the remaining keys. If the planned rhythm already
    // leaves that gap to spare (slack above the ceiling), the gift costs nothing and is used:
    // with a target well below the ceiling, requiring the distribution of 25 ms per key turned
    // off the nitro completely.
    const slack = Math.max(0, planMs - perCharMs);
    if (length * perCharMs <= left * slack) return true;
    const roomPerChar = Math.max(0, NITRO_MAX_SPREAD - slack);
    return roomPerChar > 0 && length * perCharMs <= left * roomPerChar;
  }

  function nitroTarget(content, from = 0, strategy = CONFIG.nitroStrategy) {
    if (!content) return -1;
    const start = Math.max(0, Number(from) || 0);
    const mode = normalizeNitroStrategy(strategy);

    let best = -1;
    let bestLength = 0;
    const re = /\S+/g;
    let match;

    while ((match = re.exec(content))) {
      const index = match.index;
      if (index <= 0 || index < start) continue;
      const length = match[0].length;
      // A word of one or two letters does not pay for the race's only nitro: it
      // is saved for a real word, which is the hard part.
      if (!nitroFits(content, index)) continue;
      if (mode === 'first') return index;
      if (mode === 'last') {
        best = index;
        continue;
      }
      if (length > bestLength) {
        bestLength = length;
        best = index;
      }
    }
    return best;
  }

  // Daily challenge switch: while a pending challenge needs races without
  // nitro, auto nitro rests. The preview also hides, because Enter would not
  // jump there.
  function nitroRestNow() {
    if (CONFIG.challenges.nitroRest === false) return { rest: false, reason: '', type: '' };
    try {
      if (typeof challengeProgressAll !== 'function') return { rest: false, reason: '', type: '' };
      return nitroChallengeRest(challengeProgressAll(), true);
    } catch {
      return { rest: false, reason: '', type: '' };
    }
  }

  function shouldUseNitro(content, index) {
    const target = nitroTarget(content, index);
    const canTry = !session.nitroDone && session.nitroTries < 3;
    const rest = canTry && CONFIG.useNitro ? nitroRestNow() : { rest: false };
    const allowed = CONFIG.useNitro && !rest.rest;

    // The preview is calculated even if the switch is off: so TUNE can tell what it would skip
    // if it is turned on. It turns off when the nitro is already spent or when the attempts are
    // exhausted, so as not to announce a jump that is not going to happen.
    if (canTry && !rest.rest && target >= 0) {
      const length = wordContext(content, target).length;
      const word = content.slice(target, target + length);
      nitroPreview = word ? { index: target, word, chars: length } : null;
    } else {
      nitroPreview = null;
    }

    if (!allowed || !canTry) return false;
    if (index <= 0) return false;
    return target >= 0 && index === target;
  }

  /* ==========================================================================
   * 9. LOGS
   * ========================================================================== */
  function logStart() {
    log('NITRO WRAITH · made by ezur');
    log(`WPM sample ${profile.wpmSession}/${profile.wpm.length}: ${sessionTargetWpm()} WPM`);
    log(`Accuracy sample ${profile.accSession}/${profile.accuracy.length}: ${accInt(sessionTargetAccuracy())}% (band ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%)`);
    log(`LEGIT pace · ${Math.round(baseDelay())} ms/char base · trim x${Math.round(session.trim * 100)}% · mode AUTO`);
  }

  function logProgress(force = false) {
    const now = Date.now();
    if (!force && now - session.lastLogAt < 5000) return;
    session.lastLogAt = now;

    const wpm = wpmNow();
    if (!wpm) return;
    log(`WPM ${wpmInt(wpm)}/${raceWpm()} (session ${sessionTargetWpm()}, ramp ${Math.min(session.races + 1, CONFIG.calibration.rampRaces)}/${CONFIG.calibration.rampRaces}) · accuracy ${accInt(accuracyNow())}% (race ${accInt(raceAccuracyGoal())}%, band ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%) · ${session.chars} keys`);
  }

