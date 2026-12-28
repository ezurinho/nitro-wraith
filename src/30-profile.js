
  /* ==========================================================================
   * 3. PROFILE: WPM AND ACCURACY PER SESSION
   * ========================================================================== */
  // localStorage may be blocked (private mode, site policies).
  // A getItem that throws cannot take down the whole script: it degrades to
  // memory and everything depending on it behaves like a fresh install.
  let storageWriteWarned = false;
  let storageWriteFailed = false;
  function warnStorageWriteFailure() {
    storageWriteFailed = true;
    if (storageWriteWarned) return;
    storageWriteWarned = true;
    log('Settings could not be saved: browser storage is blocked or full. Allow site data, then reload; changes last only until then.');
  }

  const disk = {
    get(key, fallback = null) {
      noteStorageRead(key);
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : raw;
      } catch {
        return fallback;
      }
    },
    set(key, value, quiet = false) {
      try {
        localStorage.setItem(key, value);
        countReadCache.delete(key);
        if (key === KEYS.calibrationAt) calibrationReadAt = 0;
        if (key === 'persist:nt') clearPersistRaw();
        return true;
      } catch {
        if (!quiet) warnStorageWriteFailure();
        return false;
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
        countReadCache.delete(key);
        if (key === KEYS.calibrationAt) calibrationReadAt = 0;
        if (key === 'persist:nt') clearPersistRaw();
        return true;
      } catch {
        return false;
      }
    },
  };

  // What this script keeps in local storage, for the diagnostic report. Only
  // its own keys are counted: the site shares the same five megabytes.
  function storageReport() {
    let keys = 0;
    let bytes = 0;
    let historyRows = null;
    try {
      const raw = localStorage.getItem(KEYS.history);
      const rows = raw ? JSON.parse(raw) : [];
      if (Array.isArray(rows)) historyRows = rows.length;
    } catch {
      /* blocked storage or a corrupt list */
    }
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !/^(nta:|ntQueue:)/.test(key)) continue;
        keys += 1;
        bytes += key.length + String(localStorage.getItem(key) || '').length;
      }
    } catch {
      /* storage blocked */
    }
    return { keys, bytes, write_failed: storageWriteFailed, history_rows: historyRows };
  }

  // Write a list of rows. A browser that is out of quota gets shorter tails,
  // halving each time: a full store may fit a quarter even when half does not,
  // and the newest rows are the ones worth keeping. Returns the rows that ended
  // up stored, or null.
  function saveJsonList(key, rows) {
    if (disk.set(key, JSON.stringify(rows), true)) return rows;
    if (Array.isArray(rows) && rows.length > 1) {
      let keep = Math.ceil(rows.length / 2);
      while (keep >= 1) {
        const trimmed = rows.slice(-keep);
        if (disk.set(key, JSON.stringify(trimmed), true)) {
          log(`Storage is nearly full: kept the newest ${trimmed.length} rows.`);
          return trimmed;
        }
        if (keep === 1) break;
        keep = Math.ceil(keep / 2);
      }
    }
    warnStorageWriteFailure();
    return null;
  }

  function readCount(key) {
    const now = Date.now();
    const hit = countReadCache.get(key);
    if (hit && now - hit.at < 500) return hit.value;
    const parsed = parseInt(disk.get(key, '') || '', 10);
    // 0 is a valid value: it is the "no cycle" state and makes the first
    // advanceSessions start at 1. A corrupt value also falls back to 0; returning
    // 1 delayed the series restart until the counter returned to 1.
    const value = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    countReadCache.set(key, { at: now, value });
    return value;
  }

  // Write for real, do not ask whether it is allowed: blocked storage
  // (private mode, permissions) is the first thing to rule out when the session
  // forgets everything between reloads. It goes in the diagnostic report.
  function storageUsable() {
    const probe = `${KEYS.session}:probe`;
    try {
      localStorage.setItem(probe, '1');
      const ok = localStorage.getItem(probe) === '1';
      localStorage.removeItem(probe);
      return ok;
    } catch {
      return false;
    }
  }

  // Data the site itself stores for the player in `localStorage.persist:nt`
  // (redux-persist serializes `user` as text). The game's stats script uses it
  // and it is read-only here: it feeds the Mystery Box `rewardCountdown` and
  // the racer name/ID.
  let siteUserAt = 0;
  let siteUserValue = null;
  let siteUserRaw = null;

  // Single read of the site JWT. `player_token` may be a raw JWT, quoted (the
  // app saved it with JSON.stringify) or prefixed with "Bearer": all three
  // forms are accepted here and nowhere else. It used to be parsed in three
  // functions and the Mystery Box one read the raw value, so it sent quotes in
  // the Authorization header.
  function readToken() {
    const raw = disk.get('player_token', '');
    return String(raw || '').replace(/^"|"$/g, '').replace(/^Bearer\s+/i, '');
  }

  function jwtClaims(token = readToken()) {
    const payload = token && token.split('.')[1];
    if (!payload) return null;
    try {
      const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const claims = JSON.parse(atob(padded));
      return claims && typeof claims === 'object' ? claims : null;
    } catch {
      return null;   // unreadable token or blocked storage
    }
  }

  // Time left on the site session token (`player_token`). It is cached for one
  // second: the panel repaints many times per race and the JWT does not change.
  let sessionExpAt = 0;
  let sessionExpReadAt = 0;
  function sessionExpiryAt() {
    const now = Date.now();
    if (now - sessionExpReadAt < 1000) return sessionExpAt;
    sessionExpReadAt = now;
    sessionExpAt = 0;
    const claims = jwtClaims();
    const exp = Number(claims && claims.exp);
    if (Number.isFinite(exp) && exp > 0) sessionExpAt = exp * 1000;
    return sessionExpAt;
  }

  function siteUser(maxAge = 3000) {
    const now = Date.now();
    if (siteUserAt && now - siteUserAt < maxAge) return siteUserValue;

    try {
      const raw = persistRaw();
      // `persist:nt` can be large. If the text did not change, the cached object
      // is still valid: no need to parse it again every few seconds.
      if (raw === siteUserRaw) {
        siteUserAt = now;
        return siteUserValue;
      }
      siteUserRaw = raw;
      siteUserValue = null;
      siteUserAt = now;
      const root = raw ? JSON.parse(raw) : null;
      if (!root || !root.user) return siteUserValue;
      const user = typeof root.user === 'string' ? JSON.parse(root.user) : root.user;
      if (user && typeof user === 'object') siteUserValue = user;
    } catch {
      /* corrupt or blocked storage */
    }
    return siteUserValue;
  }

  /* ==========================================================================
   * 3a. PACE PROFILE AND PREFERENCES
   * ========================================================================== */
  // Three profiles INSIDE the legitimate envelope: all three spend the same
  // human cadence and all three stay under the hard ceiling. The only thing
  // they change is the range the session target is drawn from, so a new account
  // can run slower (soft) or a little tighter on yours (fast, capped one WPM
  // under the ceiling). It is not a fast mode: the old BLATANT mode is still
  // removed. The middle profile is BALANCED: the account's calibrated range.
  // It used to be called "normal", and that name is still read as balanced so
  // an old preference on disk does not fall back to the default profile.
  // Panel themes. The order matches the TUNE grid and the first one is painted
  // on a new install. Carbon is the dark base skin, so a new install opens
  // dark; paper stays one click away in the TUNE grid.
  const THEMES = ['carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb', 'paper'];
  const THEME_LABELS = {
    paper: 'Paper',
    carbon: 'Carbon',
    aurora: 'Aurora',
    sunset: 'Sunset',
    ice: 'Ice',
    violet: 'Violet',
    rgb: 'RGB',
  };

  let panelTheme = (() => {
    const saved = disk.get(KEYS.panelTheme, 'carbon');
    // One-time move to the dark default. The old build opened on paper, so a
    // saved paper without the marker is the old default, not a choice. The
    // marker is written once and a later pick of paper is kept.
    if (saved === 'paper' && !disk.get(KEYS.themeDarkOnce, '')) {
      disk.set(KEYS.themeDarkOnce, '1');
      disk.set(KEYS.panelTheme, 'carbon');
      return 'carbon';
    }
    // The first move wrote its marker even when the user never picked paper,
    // so a profile that still says paper is the old light default again. This
    // second, separate marker forces carbon once more and keeps a later pick.
    if (saved === 'paper' && !disk.get(KEYS.themeCarbonOnce, '')) {
      disk.set(KEYS.themeCarbonOnce, '1');
      disk.set(KEYS.panelTheme, 'carbon');
      return 'carbon';
    }
    return THEMES.includes(saved) ? saved : 'carbon';
  })();

  const VISUAL_DEFAULTS = Object.freeze({
    rgbSpeed: 1,
    rgbColorA: '#ff5f6d',
    rgbColorB: '#b06bff',
    rgbIntensity: 90,
    rgbRaceMode: 'full',
    density: 'comfortable',
    scale: 100,
    highContrast: false,
    raceFocus: true,
    motion: 'full',
  });
  const RGB_SPEEDS = [0.5, 1, 2];
  const RGB_RACE_MODES = ['static', 'border', 'full'];
  const PANEL_DENSITIES = ['comfortable', 'compact'];
  const PANEL_SCALES = [100, 115];
  // Three motion levels: calm keeps only color transitions, standard keeps
  // entries and hovers without loops, full adds the ambient loops (header
  // scanner, status ring, Live card equalizer). The OS wins over all three:
  // prefers-reduced-motion also turns full off.
  const PANEL_MOTIONS = ['calm', 'standard', 'full'];

  function normalizeVisualColor(value, fallback) {
    const color = String(value || '').trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(color) ? color : fallback;
  }

  function normalizeVisualPrefs(value) {
    const source = value && typeof value === 'object' ? value : {};
    const speed = RGB_SPEEDS.includes(Number(source.rgbSpeed)) ? Number(source.rgbSpeed) : VISUAL_DEFAULTS.rgbSpeed;
    const intensity = clamp(Math.round(Number(source.rgbIntensity) || VISUAL_DEFAULTS.rgbIntensity), 25, 100);
    const scale = PANEL_SCALES.includes(Number(source.scale)) ? Number(source.scale) : VISUAL_DEFAULTS.scale;
    return {
      rgbSpeed: speed,
      rgbColorA: normalizeVisualColor(source.rgbColorA, VISUAL_DEFAULTS.rgbColorA),
      rgbColorB: normalizeVisualColor(source.rgbColorB, VISUAL_DEFAULTS.rgbColorB),
      rgbIntensity: intensity,
      rgbRaceMode: RGB_RACE_MODES.includes(source.rgbRaceMode) ? source.rgbRaceMode : VISUAL_DEFAULTS.rgbRaceMode,
      density: PANEL_DENSITIES.includes(source.density) ? source.density : VISUAL_DEFAULTS.density,
      scale,
      highContrast: source.highContrast === true,
      raceFocus: source.raceFocus !== false,
      motion: PANEL_MOTIONS.includes(source.motion) ? source.motion : VISUAL_DEFAULTS.motion,
    };
  }

  let visualPrefs = (() => {
    try {
      const raw = JSON.parse(disk.get(KEYS.visuals, '{}'));
      // The old build saved rgbRaceMode 'static', so the RGB hue froze as soon
      // as a race started and the panel looked stuck on one colour. Move a
      // stored 'static' to 'full' once; a later pick of static is kept.
      if (raw && raw.rgbRaceMode === 'static' && !disk.get(KEYS.rgbFullOnce, '')) {
        disk.set(KEYS.rgbFullOnce, '1');
        raw.rgbRaceMode = 'full';
        disk.set(KEYS.visuals, JSON.stringify(raw));
      }
      return normalizeVisualPrefs(raw);
    } catch {
      return { ...VISUAL_DEFAULTS };
    }
  })();

  function saveVisualPrefs() {
    return disk.set(KEYS.visuals, JSON.stringify(visualPrefs));
  }

  function setVisualPref(key, value, options = {}) {
    const previous = visualPrefs;
    const next = normalizeVisualPrefs({ ...visualPrefs, [key]: value });
    if (JSON.stringify(next) === JSON.stringify(previous)) return false;
    const repaint = () => {
      if (typeof paintTheme === 'function') paintTheme();
      if (typeof paintVisualControls === 'function') paintVisualControls();
      if (typeof schedulePanelReclamp === 'function') schedulePanelReclamp();
    };
    if (!applyPersistedToggle('Display settings', previous, next,
      (prefs) => { visualPrefs = prefs; },
      options.persist === false ? null : saveVisualPrefs, repaint)) return false;
    repaint();
    return true;
  }

  // @property is not registered inside a shadow root: the browser ignores it
  // and --nt-hue jumps from 0 to 360 abruptly, which leaves it red/yellow.
  // CSS.registerProperty registers it on the document and both panels inherit
  // it; it does not depend on injected styles or the page CSP.
  function registerThemeProperties() {
    try {
      if (window.__ntaThemeProps || !window.CSS || typeof CSS.registerProperty !== 'function') return;
      CSS.registerProperty({ name: '--nt-hue', syntax: '<number>', inherits: true, initialValue: '160' });
      CSS.registerProperty({ name: '--nt-angle', syntax: '<angle>', inherits: true, initialValue: '0deg' });
      window.__ntaThemeProps = true;
    } catch { /* already registered or browser unsupported */ }
  }

  // The names select a shift around the account band. They do not carry a
  // speed of their own: without an account read every tier is empty.
  const PACE_PROFILES = {
    soft: { min: 0, max: 0 },
    balanced: { min: 0, max: 0 },
    fast: { min: 0, max: 0 },
  };
  const NITRO_STRATEGIES = ['longest', 'first', 'last'];
  function normalizeNitroStrategy(value) {
    return NITRO_STRATEGIES.includes(value) ? value : 'longest';
  }

  let paceProfile = (() => {
    const saved = disk.get(KEYS.paceProfile);
    const name = saved === 'normal' ? 'balanced' : saved;
    if (!PACE_PROFILES[name]) return 'balanced';
    // The migration is written: whatever was saved under the old name does not
    // reappear in a config export.
    if (name !== saved) disk.set(KEYS.paceProfile, name);
    return name;
  })();

  // Range read from the stats API. `null` = never read, so the range written
  // by hand in PACE_PROFILES.balanced wins.
  let calibratedRange = (() => {
    try {
      const raw = JSON.parse(disk.get(KEYS.calibratedRange, 'null'));
      if (raw && Number.isFinite(raw.min) && Number.isFinite(raw.max)) {
        const min = Math.round(raw.min);
        const max = Math.round(raw.max);
        const center = Number(raw.center);
        return {
          min,
          max,
          center: Number.isFinite(center) ? Math.round(center) : Math.round((min + max) / 2),
        };
      }
    } catch { /* corrupt preference: ignored */ }
    return null;
  })();

  // Average accuracy read from the API. `null` = never read, so the hand-written
  // 96-98 wins.
  // The profile is declared after the ceiling restore: the goal series can
  // only be reshuffled once it exists.
  let goalSeriesReady = false;
  // Set by the state module once `session` exists. Account clearing runs at boot
  // before that, when touching the session would hit its temporal dead zone.
  let sessionReady = false;
  // Same guard for the history module, which loads after this one.
  let historyReady = false;
  // The panel is mounted after every startup IIFE: the state owner only
  // repaints it once this is true, so the boot never touches panel bindings.
  let panelReady = false;
  let accountStats = null;
  // The last rejected read, so the card can say so after a reload.
  let rejectedRead = null;
  // Average the session ramp starts from. It is updated from the account read
  // and reset when the account changes; the race frame reads it through the
  // session snapshot, never from a constant.
  let accountPaceAverage = 0;
  // The top read with the average. Both are needed for a target: the formula
  // lives between them, so a read without a top has no target either.
  let accountPaceTop = 0;
  // When this session last read the signed-in account, and where the average
  // came from. No target is painted before this is set: the beginner floor is
  // a floor for a read person, not a number for an empty panel.
  let accountReadAt = 0;
  let accountReadSource = '';
  // Why the last read cannot be typed against. A missing top, or a top under
  // the average, is not a slow account: it is a broken read, and the race must
  // not start on it. The panel shows this text in the Account row.
  let accountReadProblem = '';
  let lastAccountAttempts = [];

  function hasAccountRead() {
    const avg = Number(accountPaceAverage) || 0;
    const top = Number(accountPaceTop) || 0;
    return accountReadAt > 0 && !accountReadProblem && avg > 0 && top > avg;
  }

  function noteAccountAttempt(entry) {
    lastAccountAttempts.push({ at: Date.now(), ...entry });
    if (lastAccountAttempts.length > 4) lastAccountAttempts.shift();
  }

  function accountReadShort() {
    if (accountReadProblem) return `account not usable · ${accountReadProblem}`;
    const last = lastAccountAttempts[lastAccountAttempts.length - 1];
    if (!last) return 'account not read';
    const what = last.status ? `HTTP ${last.status}` : last.error || 'no answer';
    return `account not read · ${what}${last.url ? ` · ${last.url}` : ''}`;
  }

  function accountReadTitle() {
    if (hasAccountRead()) {
      const when = new Date(accountReadAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `Account read at ${when} from ${accountReadSource || 'the site'}: ${Math.round(accountPaceAverage)} WPM average.`;
    }
    if (accountReadProblem) return `No race until the account read is usable: ${accountReadProblem}.`;
    const last = lastAccountAttempts[lastAccountAttempts.length - 1];
    if (!last) return 'Account not read yet: waiting for the first read.';
    const when = new Date(last.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const what = last.status ? `HTTP ${last.status}` : last.error || 'no answer';
    return `Account not read. Last try ${when}: ${what} ${last.url || ''}`.trim();
  }
  // A new account must read its full history before the first race; applyPrefs
  // can leave a range from the short persist:nt average, but the monthly average
  // is what shows whether the account is 100 or 50.
  let calibrationNeedsAccountRead = false;
  // State of the last account read. It lives here, before applyPrefs:
  // ensureCalibrationAccount can clear the range at boot.
  let calibrationError = '';
  let calibrationFailures = 0;
  let calibrationRetryAt = 0;
  let calibrationRaceMark = 0;
  // The bench writes localStorage by hand; the reload triggered by an account
  // switch can be muted for a few seconds so it does not cut a test in half.
  let accountReloadMutedUntil = 0;

  let calibratedAccuracy = (() => {
    try {
      const raw = JSON.parse(disk.get(KEYS.calibratedAccuracy, 'null'));
      if (raw && Number.isFinite(raw.min) && Number.isFinite(raw.max)) {
        const min = Math.round(raw.min);
        const max = Math.round(raw.max);
        const center = Number(raw.center);
        return {
          min,
          max,
          center: Number.isFinite(center) ? Math.round(center * 10) / 10 : Math.round((min + max) / 2 * 10) / 10,
        };
      }
    } catch { /* corrupt preference: ignored */ }
    return null;
  })();

  // The localStorage calibration belongs to the browser, not the account. If
  // another account signs in on this browser, the previous range cannot keep
  // winning: it is cleared once and the current account is read again.
  function readAccountIdentity() {
    const user = siteUser(0) || {};
    const claims = jwtClaims() || {};
    // The token is the session the game is using now; `persist:nt` can still
    // hold the previous user for a moment after login.
    const id = claims.sub ?? claims.userID ?? claims.userId ?? claims.username
      ?? user.userID ?? user.userId ?? user.user_id ?? user.id
      ?? user.username ?? user.userName;
    return id === undefined || id === null ? '' : String(id).trim().toLowerCase();
  }

  function clearAccountCalibration() {
    for (const key of [
      KEYS.calibratedRange,
      KEYS.calibratedAccuracy,
      KEYS.calibrationAt,
      KEYS.calibrationVersion,
      KEYS.lifetimeWpm,
      KEYS.wpmCeiling,
      KEYS.knownPace,
      KEYS.paceRejected,
    ]) disk.remove(key);
    calibratedRange = null;
    calibratedAccuracy = null;
    accountReadAt = 0;
    accountReadSource = '';
    accountReadProblem = '';
    accountPaceAverage = 0;
    accountPaceTop = 0;
    lastAccountAttempts = [];
    // The previous account's accuracy band cannot survive the switch either.
    CONFIG.accuracy.min = 88;
    CONFIG.accuracy.max = 98;
    CONFIG.wpm.min = PACE_PROFILES.balanced.min;
    CONFIG.wpm.max = PACE_PROFILES.balanced.max;
    if (goalSeriesReady) {
      profile.wpm = series(KEYS.wpmSeries, CONFIG.sessions, CONFIG.wpm.min, CONFIG.wpm.max, paceProfile);
      profile.accuracy = accuracySeriesForProfile();
    }
    if (sessionReady) {
      session.paceStartWpm = 0;
      session.paceTargetWpm = 0;
      session.paceAccuracy = 0;
    }
    if (historyReady) {
      raceHistory = [];
      tandaLog = [];
      livePasses = [];
    }
    // Manual WPM/accuracy are account-specific too: a 196 typed for account A
    // cannot become the plan for account B.
    CONFIG.calibration.customWpm = 0;
    CONFIG.calibration.customAccuracy = 0;
    try {
      const raw = JSON.parse(disk.get(KEYS.prefs, 'null'));
      if (raw && typeof raw === 'object' && (raw.customWpm || raw.customAccuracy)) {
        raw.customWpm = 0;
        raw.customAccuracy = 0;
        disk.set(KEYS.prefs, JSON.stringify(raw));
        log('Cleared the previous account\'s manual WPM/accuracy override.');
      }
    } catch {
      /* corrupt preferences: the automatic path below still applies */
    }
    // The ceiling returns to the historical value: the previous account's
    // ceiling cannot keep winning over this one.
    CONFIG.wpm.hardCap = Number(CONFIG.calibration.ceilingMin) || 120;
    CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;
    accountStats = null;
    accountPaceAverage = 0;
    calibrationError = '';
    calibrationFailures = 0;
    calibrationRetryAt = 0;
    calibrationRaceMark = 0;
    calibrationReadAt = 0;
    calibrationReadValue = 0;
  }

  function clearAccountRuntimeStorage() {
    const keys = [
      KEYS.history, KEYS.session, KEYS.tandaLog, KEYS.wpmSeries, KEYS.accSeries,
      KEYS.wpmCount, KEYS.accCount, KEYS.trim, KEYS.season, KEYS.paused,
      'autoTyperAccountCredit', 'ntQueue:raceGoal',
      // Account-specific runtime state that lives outside the session snapshot.
      'ntQueue:raceLog', 'ntQueue:raceLogAccount', 'nta:afkFreeze', 'nta:keepAliveState',
      'nta:flight',
      DAY_STATE, STUCK_STATE, DQ_BLOCK_STAGE, DQ_BLOCK_UNTIL, DQ_BLOCK_CHECKED_AT,
      BOX_STATE_NEXT, BOX_STATE_LAST, BOX_STATE_READY, BOX_STATE_LOG, BOX_STATE_DIAG,
      BOX_VISIT, BOX_FORCE, 'ntQueue:boxTriedAt', 'ntQueue:boxFailAt', 'ntQueue:lastFail',
      'ntQueue:stoppedAt', 'ntQueue:lastStop', 'ntQueue:stopHistory', 'ntQueue:banClearHold',
      'ntQueue:notice', 'ntQueue:typerReloadedAt', 'ntQueue:lastLogin', 'ntQueue:reloginPending',
    ];
    for (const key of keys) disk.remove(key);
    const prefixes = [DAY_PART_PREFIX, DAY_HIST_PREFIX];
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && prefixes.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key);
      }
    } catch {
      /* storage blocked: the rest of the state cannot be read either */
    }
    // The garage queue keeps its own working state in sessionStorage. It is
    // still the previous account's state until this clears it.
    try {
      if (typeof sessionStorage !== 'undefined') {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i);
          if (key && key.startsWith('ntQueue:')) sessionStorage.removeItem(key);
        }
      }
    } catch {
      /* session storage blocked: the queue will rebuild its state */
    }
    countReadCache.clear();
    clearPersistRaw();
    todayCache = null;
    dayHistCache = null;
    dayHistCacheRaw = '';
    dayHistCacheAt = 0;
  }

  // Returns true when the saved account is not the current one. In that case
  // boot cannot apply the old range; applyPrefs then reads `persist:nt` for the
  // new account and creates the correct target.
  function ensureCalibrationAccount() {
    const id = readAccountIdentity();
    if (!id) return false;
    const stored = disk.get(KEYS.calibrationAccount, '');
    if (stored === id) {
      // After a userscript update the full history is read again before the
      // next race, not just the short profile average.
      if (calibratedRange && disk.get(KEYS.calibrationVersion, '') !== VERSION) {
        calibrationNeedsAccountRead = true;
      }
      return false;
    }
    clearAccountCalibration();
    clearAccountRuntimeStorage();
    calibrationNeedsAccountRead = true;
    disk.set(KEYS.calibrationAccount, id);
    return true;
  }

  function rememberCalibrationAccount() {
    const id = readAccountIdentity();
    if (id) disk.set(KEYS.calibrationAccount, id);
  }

  // The profile `avgSpeed` is a short window. When the bot has run below it,
  // that window sits at 30-40 even if the top stays at 230. A target that only
  // looks at that average feeds back on itself: every race lowers the average
  // and the average lowers the target. The hard ceiling used to come from a
  // constant (120) and calibration was decoration: `wpmRangeFor` clipped the
  // center to the ceiling and a 230 account typed at 119 forever. Now the
  // ceiling is derived from the top, just below the account's own mark, and it
  // is still a real ceiling: the planner does not go above it, the governor
  // slows a race that touches it and the guard aborts if the game HUD goes
  // over. Without an account read the historical 120 wins.
  // The rule lives in 24-pace.js next to the target, and every caller here
  // reads it, so the cap and the target can never disagree.
  function ceilingFor(top) {
    return paceCeilingFor(
      top,
      CONFIG.calibration.ceilingMin,
      CONFIG.calibration.ceilingMax,
    );
  }

  // The ceiling that fits both the account top and the target it asks for.
  function accountCeiling(top) {
    const best = Number(top);
    const goal = Number(accountPaceAverage) > 0 ? accountTarget(accountPaceAverage, best) : 0;
    return ceilingForTarget(
      best,
      goal,
      CONFIG.calibration.ceilingMin,
      CONFIG.calibration.ceilingMax,
    );
  }

  // Applies the ceiling and saves it with the top it came from: on reload it is
  // derived again from the same value instead of trusting a loose number
  // another account may have left.
  // The ceiling is hard and wins over the ratchet: when the account top drops,
  // the saved range is trimmed to the new ceiling. Without this the panel kept
  // advertising 190-202 and a target of 196 while the governor typed ~130, so
  // the target was never reached.
  function clampCalibratedRangeToCeiling() {
    const cap = wpmInt(CONFIG.wpm.hardCap);
    if (!cap || !calibratedRange || calibratedRange.max <= cap - 1) return null;
    // The band follows the account formula, bounded by the live ceiling: a
    // lower top makes a lower target, not a band the engine cannot type.
    const top = Math.min(Number(accountPaceTop) || 0, cap);
    const next = hasAccountRead() && top > accountPaceAverage
      ? accountBand(accountPaceAverage, top)
      : null;
    if (!next) {
      calibratedRange = null;
      disk.remove(KEYS.calibratedRange);
      return null;
    }
    if (!next || (next.min === calibratedRange.min && next.max === calibratedRange.max)) return null;
    const previous = calibratedRange;
    calibratedRange = next;
    disk.set(KEYS.calibratedRange, JSON.stringify(next));
    // The account card is the same range: its target cannot sit outside the
    // band being typed.
    if (accountStats && Number(accountStats.targetWpm) > next.max) {
      accountStats.targetWpm = next.center;
    }
    log(`Pace range: ${previous.min}-${previous.max} -> ${next.min}-${next.max} WPM under the ${cap} WPM ceiling.`);
    // The series (the dots) is the same range: after a reload it cannot keep
    // drawing 190-202 while the band already types 123-130.
    if (goalSeriesReady) {
      profile.wpm = series(KEYS.wpmSeries, CONFIG.sessions, CONFIG.wpm.min, CONFIG.wpm.max, paceProfile);
    }
    // The painted manual field and range have to follow the ceiling right
    // away: without this TUNE kept saying 196 until the next full cycle. The
    // startup path does not paint because the panel does not exist yet.
    if (panelReady) {
      paintPace();
      paintConfig();
    }
    return { previous, range: next };
  }

  function applyCeiling(top) {
    const previous = wpmInt(CONFIG.wpm.hardCap);
    const best = Number(top);
    // A read without a top (network failure, page without highestSpeed)
    // cannot drop the ceiling: it keeps the one it had.
    if (!Number.isFinite(best) || best <= 0) {
      return { cap: previous, previous, changed: false, trimmed: null };
    }
    // The cap and the top it came from must be one number. The account read
    // updates both, but a cap set on its own left the old top in place and the
    // next paint lifted the ceiling back to it.
    accountPaceTop = usableTop(best, accountPaceAverage) || Number(accountPaceTop) || 0;
    const cap = accountCeiling(best);
    CONFIG.wpm.hardCap = cap;
    // The guard compares the game HUD with this number: if the ceiling rises
    // and the tripwire stays at 120, the first fast race aborts by itself.
    CONFIG.guard.maxWpmLegit = cap;
    disk.set(KEYS.wpmCeiling, JSON.stringify(ceilingRecord(best, cap)));
    if (cap !== previous) {
      log(`Pace ceiling: ${previous} -> ${cap} WPM (account top ${wpmInt(best)}).`);
    }
    const trimmed = cap < previous ? clampCalibratedRangeToCeiling() : null;
    return { cap, previous, changed: cap !== previous, trimmed };
  }

  // Boot: the saved ceiling is derived again from its top. If the ceiling
  // formula changed it is recalculated; if nothing is saved, 120 wins.
  (function restoreCeiling() {
    try {
      const raw = JSON.parse(disk.get(KEYS.wpmCeiling, 'null'));
      if (!raw || !Number.isFinite(Number(raw.top)) || Number(raw.top) <= 0) return;
      const cap = accountCeiling(raw.top);
      CONFIG.wpm.hardCap = cap;
      CONFIG.guard.maxWpmLegit = cap;
      clampCalibratedRangeToCeiling();
    } catch { /* no saved ceiling */ }
  })();

  // The top floor can only raise the target. Lowering it is what custom or an
  // explicit reset is for: that way a short average never drags calibration
  // down.
  function applyCalibratedRange(value, options = {}) {
    const average = options.manual ? 0 : Number(options.average) || 0;
    const top = options.manual ? 0 : Number(options.top) || 0;
    // Automatic calibration is the account formula, not a band around a saved
    // centre. A manual value keeps its symmetric band, bounded by the account.
    let range = !options.manual && average > 0 && top > 0
      ? accountBand(average, top)
      : wpmRangeFor(value, { average });
    if (!range) return { applied: false, range: calibratedRange, blocked: false };
    const previous = calibratedRange && Number.isFinite(calibratedRange.center)
      ? calibratedRange.center : null;
    if (options.allowLower !== true && previous !== null && range.center < previous - 0.5) {
      return { applied: false, range: calibratedRange, blocked: true };
    }
    // Step climb: going from 104 to 196 in one race puts a jump in the account
    // history no person makes. Each calibration (at race close or every 5 min)
    // can rise up to 25% (`climbedCenter`), so the account reaches the top
    // target in three reads. A manual override goes exact: if the owner types
    // it, that is their decision.
    if (options.allowLower !== true && previous !== null) {
      const capped = climbedCenter(previous, range.center, CONFIG.calibration.maxStepRatio);
      if (capped !== range.center) range = wpmRangeFor(capped) || range;
    }
    range = boundRangeToTop(range, top || (accountStats && accountStats.bestWpm), average);
    if (!range) return { applied: false, range: calibratedRange, blocked: false };
    calibratedRange = range;
    disk.set(KEYS.calibratedRange, JSON.stringify(range));
    return { applied: true, range, blocked: false };
  }

  function accuracyRangeFor(value) {
    // The band is fixed by the product rule: 93-100, centered at 96.5. The
    // account accuracy moves the label a little, never the floor or the roof.
    // The old path clamped the roof to 98 and pulled the center to 94, so the
    // 100 races the panel promised could never happen.
    const center = clamp(Number(value) || 96.5, 96.5, 100);
    return { min: 93, max: 100, center: Math.round(center * 10) / 10 };
  }

  function applyCalibratedAccuracy(value, options = {}) {
    const range = accuracyRangeFor(value, options.maxCenter, options.exact === true);
    if (!range) return { applied: false, range: calibratedAccuracy, blocked: false };
    const previous = calibratedAccuracy && Number.isFinite(calibratedAccuracy.center)
      ? calibratedAccuracy.center : null;
    if (options.allowLower !== true && previous !== null && range.center < previous - 0.5) {
      return { applied: false, range: calibratedAccuracy, blocked: true };
    }
    calibratedAccuracy = range;
    CONFIG.accuracy.min = range.min;
    CONFIG.accuracy.max = range.max;
    disk.set(KEYS.calibratedAccuracy, JSON.stringify(range));
    return { applied: true, range, blocked: false };
  }

  function customWpm() {
    const value = Number(CONFIG.calibration.customWpm);
    const cap = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 1);
    return Number.isFinite(value) && value >= 15 ? clamp(Math.round(value), 15, cap) : 0;
  }

  function customAccuracy() {
    const value = Number(CONFIG.calibration.customAccuracy);
    return Number.isFinite(value) && value >= 93 ? clamp(Math.round(value), 93, 100) : 0;
  }

  function paceRange(name = paceProfile) {
    const cap = Number.isFinite(CONFIG.wpm.hardCap) ? CONFIG.wpm.hardCap : 120;
    const floor = Math.max(1, Number(CONFIG.calibration.minWpm) || 15);

    // With an account average, all three profiles move around IT: soft drops
    // half a width, fast rises half a width and balanced stays at the center.
    // soft/fast used to be fixed 98-108/110-119: an account at 43 that touched
    // fast jumped to 90+ and that is exactly what must be avoided.
    if (CONFIG.calibration.auto && calibratedRange) {
      const width = Math.max(0, calibratedRange.max - calibratedRange.min);
      const shift = name === 'soft'
        ? -Math.round(width / 2)
        : name === 'fast' ? Math.round(width / 2) : 0;
      const max = clamp(calibratedRange.max + shift, floor, cap);
      const min = clamp(calibratedRange.min + shift, floor, max);
      return { min: Math.min(min, max), max };
    }

    // No account read: no range. The old fixed tier planned 104-117 before
    // the first read, which is exactly the fallback this rule removes.
    return { min: 0, max: 0 };
  }

  // autoTyperPrefs object version. The reader still accepts objects without
  // `schema` (old installs): new fields are filled with their safe value and
  // the next save writes the current version.
  const PREFS_SCHEMA = 2;

  // Switches that used to live only in CONFIG: turning one off from the panel
  // was lost on the next reload. They are now saved in autoTyperPrefs.
  function readPrefs() {
    let saved = null;
    try {
      saved = JSON.parse(disk.get(KEYS.prefs) || 'null');
    } catch {
      saved = null;
    }
    if (!saved || typeof saved !== 'object') saved = {};

    const flag = (key) => (typeof saved[key] === 'boolean' ? saved[key] : true);
    // An old install (schema 1) had no interlock: it is read as off, its
    // previous behavior, until its first save. From schema 2 it starts on,
    // because it only holds back hidden races without audio.
    const schema = Math.max(1, Number(saved.schema) || 1);
    return {
      schema,
      breaks: flag('breaks'),
      mysteryBox: flag('mysteryBox'),
      achievements: flag('achievements'),
      achAuto: flag('achAuto'),
      stickers: flag('stickers'),
      autoSticker: saved.autoSticker === true,
      autoStickerChoice: Math.min(8, Math.max(1, Math.round(Number(saved.autoStickerChoice) || 1))),
      guard: flag('guard'),
      backgroundFarm: saved.backgroundFarm === true,
      keepAlive: saved.keepAlive === true,
      afkRequireKeepAlive: schema >= 2
        ? saved.afkRequireKeepAlive !== false
        : saved.afkRequireKeepAlive === true,
      // Absent in old installs: it starts on because it only acts on the
      // freeze -> DQ correlation, not in a normal race.
      afkFreezeGuard: saved.afkFreezeGuard !== false,
      notifications: saved.notifications === true,
      useNitro: flag('useNitro'),
      nitroStrategy: normalizeNitroStrategy(saved.nitroStrategy),
      challenges: flag('challenges'),
      calibration: true,
      customWpm: Number.isFinite(Number(saved.customWpm)) && Number(saved.customWpm) >= 15
        ? clamp(Math.round(Number(saved.customWpm)), 15, Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 1)) : 0,
      customAccuracy: Number.isFinite(Number(saved.customAccuracy)) && Number(saved.customAccuracy) >= 88
        ? clamp(Math.round(Number(saved.customAccuracy)), 88, 98) : 0,
      // Natural pauses (word, hesitation and punctuation gaps). Old installs
      // have no key and start with them on, which is how they always typed.
      humanPauses: saved.humanPauses !== false,
    };
  }

  // A switch that could not be written must not stay on: the next reload
  // would silently undo it. Restore the previous value and say why.
  function applyPersistedToggle(label, previous, next, assign, save, repaint) {
    if (previous === next) return false;
    assign(next);
    if (!save || save()) return true;
    assign(previous);
    repaint();
    log(`${label} was not saved and has been reverted. Allow site data, then try again.`);
    return false;
  }

  function savePrefs() {
    return disk.set(KEYS.prefs, JSON.stringify({
      schema: PREFS_SCHEMA,
      breaks: CONFIG.breaks.enabled !== false,
      mysteryBox: CONFIG.mysteryBox.enabled !== false,
      achievements: CONFIG.achievements.enabled !== false,
      achAuto: CONFIG.achievements.autoVisit !== false,
      stickers: CONFIG.stickers.enabled !== false,
      autoSticker: CONFIG.stickers.autoSticker === true,
      autoStickerChoice: Math.min(8, Math.max(1, Math.round(Number(CONFIG.stickers.autoStickerChoice) || 1))),
      guard: CONFIG.guard.enabled !== false,
      backgroundFarm: CONFIG.queue.backgroundFarm === true,
      keepAlive: CONFIG.queue.keepAlive === true,
      afkRequireKeepAlive: CONFIG.queue.afkRequireKeepAlive === true,
      afkFreezeGuard: CONFIG.queue.afkFreezeGuard !== false,
      notifications: CONFIG.notifications.enabled === true,
      useNitro: CONFIG.useNitro !== false,
      nitroStrategy: normalizeNitroStrategy(CONFIG.nitroStrategy),
      challenges: CONFIG.challenges.enabled !== false,
      calibration: CONFIG.calibration.auto !== false,
      customWpm: customWpm(),
      customAccuracy: customAccuracy(),
      humanPauses: CONFIG.humanize.pauses !== false,
    }));
  }

  // AFK is changed in the race iframe (TUNE) or in the garage (top window).
  // The prefs object can hold other settings this window does not know; only
  // this key is merged so they are not overwritten.
  function saveQueuePref(key, next) {
    let saved = {};
    try {
      const raw = JSON.parse(disk.get(KEYS.prefs) || '{}');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) saved = raw;
    } catch {
      saved = {};
    }
    // Only one key is merged so settings the other window knows and this one
    // does not are not overwritten. The schema rises on save without touching
    // the rest.
    saved.schema = PREFS_SCHEMA;
    saved[key] = next === true;
    try { return disk.set(KEYS.prefs, JSON.stringify(saved)); } catch { return false; }
  }

  const savePrefFlag = saveQueuePref;

  function saveBackgroundFarmPref(next) {
    return saveQueuePref('backgroundFarm', next);
  }

  function saveKeepAlivePref(next) {
    return saveQueuePref('keepAlive', next);
  }

  // Applied BEFORE the WPM series is drawn: the profile range is part of the
  // series signature, so changing it remakes the targets by itself.
  ensureCalibrationAccount();
  (function applyPrefs() {
    const prefs = readPrefs();
    CONFIG.breaks.enabled = prefs.breaks;
    CONFIG.mysteryBox.enabled = prefs.mysteryBox;
    CONFIG.achievements.enabled = prefs.achievements;
    CONFIG.achievements.autoVisit = prefs.achAuto;
    CONFIG.stickers.enabled = prefs.stickers;
    CONFIG.stickers.autoSticker = prefs.autoSticker;
    CONFIG.stickers.autoStickerChoice = prefs.autoStickerChoice;
    CONFIG.guard.enabled = prefs.guard;
    CONFIG.queue.backgroundFarm = prefs.backgroundFarm;
    CONFIG.queue.keepAlive = prefs.keepAlive;
    CONFIG.queue.afkRequireKeepAlive = prefs.afkRequireKeepAlive;
    CONFIG.queue.afkFreezeGuard = prefs.afkFreezeGuard;
    CONFIG.notifications.enabled = prefs.notifications;
    CONFIG.useNitro = prefs.useNitro;
    CONFIG.nitroStrategy = prefs.nitroStrategy;
    CONFIG.challenges.enabled = prefs.challenges;
    // Calibration is not a mode that can be turned off: pace ALWAYS comes from
    // the account stats. Any old `false` is ignored and the saved switch is
    // kept only for compatibility.
    CONFIG.calibration.auto = true;
    CONFIG.calibration.customWpm = prefs.customWpm;
    CONFIG.calibration.customAccuracy = prefs.customAccuracy;
    CONFIG.humanize.pauses = prefs.humanPauses;
    CONFIG.challenges.selector = disk.get(KEYS.challengeSelector, '') || '';

    // First snapshot WITHOUT waiting for the fetch: the garage already left
    // avgSpeed and highestSpeed in persist:nt. The manual override wins; if
    // there is none, the short average can only raise the range, never overwrite
    // a higher one. Before, this line overwrote 110-116 with an avgSpeed of 38
    // on every reload.
    const persisted = readPersistedUser();
    // A saved band is not a read. Drop it at boot, whatever its numbers: the
    // panel shows no target and the engine waits until this page reads the
    // account average and top. A 15-33 band from a failed read is gone with it.
    calibratedRange = null;
    disk.remove(KEYS.calibratedRange);
    if (CONFIG.calibration.auto && hasAccountRead()) {
      const manual = customWpm();
      if (manual) {
        applyCalibratedRange(manual, { allowLower: true, manual: true });
      }
    }
    if (persisted && persisted.accuracy) {
      applyCalibratedAccuracy(persisted.accuracy, { maxCenter: 99 });
    }
    const manualAccuracy = customAccuracy();
    if (manualAccuracy) applyCalibratedAccuracy(manualAccuracy, { allowLower: true });

    const range = paceRange();
    CONFIG.wpm.min = range.min;
    CONFIG.wpm.max = range.max;
  })();

  function series(key, count, min, max, pace = '') {
    // The profile is part of the signature: two profiles can share a range
    // (calibrated balanced and some future one), and the series must not be
    // reused as if its targets belonged to the same pace.
    const signature = `${pace}:${count}:${min}:${max}`;
    let stored = null;
    try {
      stored = JSON.parse(disk.get(key, 'null'));
    } catch {
      stored = null;
    }

    const valid = disk.get(`${key}:signature`) === signature
      && Array.isArray(stored)
      && stored.length === count
      && stored.every((value) => Number.isInteger(value) && value >= min && value <= max);

    if (valid) return stored;

    const next = Array.from({ length: count }, () => randInt(min, max));
    disk.set(key, JSON.stringify(next));
    disk.set(`${key}:signature`, signature);
    return next;
  }

  function accountSeed() {
    const text = readAccountIdentity() || 'guest';
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    return Math.abs(hash);
  }

  function generatedSeries(key, values, signature) {
    let stored = null;
    try {
      stored = JSON.parse(disk.get(key, 'null'));
    } catch {
      stored = null;
    }
    const valid = disk.get(`${key}:signature`) === signature
      && Array.isArray(stored)
      && stored.length === values.length
      && stored.every((value) => Number.isFinite(value));
    if (valid) return stored;
    disk.set(key, JSON.stringify(values));
    disk.set(`${key}:signature`, signature);
    return values;
  }

  function accuracySeriesForProfile() {
    const band = { min: CONFIG.accuracy.min, max: CONFIG.accuracy.max };
    const seed = accountSeed();
    const values = Array.from({ length: CONFIG.sessions }, (_, index) =>
      accuracySessionGoal(band, index + 1, seed));
    return generatedSeries(KEYS.accSeries, values, `acc:${band.min}:${band.max}:${seed}`);
  }

  const profile = {
    wpm: series(KEYS.wpmSeries, CONFIG.sessions, CONFIG.wpm.min, CONFIG.wpm.max, paceProfile),
    accuracy: accuracySeriesForProfile(),

    get wpmSession() {
      return clamp(readCount(KEYS.wpmCount), 1, this.wpm.length);
    },
    get accSession() {
      return clamp(readCount(KEYS.accCount), 1, this.accuracy.length);
    },
    get targetWPM() {
      return this.wpm[this.wpmSession - 1];
    },
    get targetAccuracy() {
      return this.accuracy[this.accSession - 1];
    },
    get accuracyGoal() {
      return this.targetAccuracy;
    },
  };

  goalSeriesReady = true;

  // The first race starts at the account average and the next few climb to the
  // session target on a smoothstep curve. The ramp key is the number of races
  // already counted, so a lost race does not skip a step.
  function sessionPaceStart() {
    // The plan starts on the target. A saved start from an older session (the
    // 15 floor) is not used.
    return sessionTargetWpm();
  }

  // The target is chosen once per session. `advanceSessions` moves the series
  // forward after every counted race, so reading `profile.targetWPM` directly
  // during a race would move the plan under the ramp. The session snapshot is
  // the value the panel, the log and the engine all use until the next session.
  // A saved ceiling from an old install can sit at the historical 120 while
  // the account read already proved a 230 top and the session shows a 217
  // target. The panel then says 217 but the engine plans against 118. When the
  // account top supports the target, raise the ceiling and the guard with it.
  // The top is the proof; no saved number or constant may hold the race down.
  function ensureCeilingForTarget(target) {
    // The ceiling follows the target, never the other way around. A saved cap
    // from an older read used to win here, so a 145 average account kept a 145
    // cap while the panel asked for 217 and every race typed the average. The
    // rule now covers the case where the top is not in memory yet: the target
    // itself sets the floor, so the cap can never sit under it.
    const safe = ceilingForSession(
      CONFIG.wpm.hardCap,
      accountPaceTop,
      target,
      CONFIG.calibration.ceilingMin,
      CONFIG.calibration.ceilingMax
    );
    const goal = Number(target);
    if (!(goal > 0)) return;
    const cap = wpmInt(CONFIG.wpm.hardCap) || 0;
    const guard = wpmInt(CONFIG.guard.maxWpmLegit) || 0;
    if (cap >= safe && guard >= safe) return;
    CONFIG.wpm.hardCap = safe;
    CONFIG.guard.maxWpmLegit = safe;
    try {
      disk.set(KEYS.wpmCeiling, JSON.stringify(ceilingRecord(accountPaceTop, safe)));
    } catch { /* no storage: the in-memory ceiling still applies */ }
    log(`Pace ceiling: ${cap} -> ${safe} WPM (target ${Math.round(goal)}, account top ${wpmInt(accountPaceTop)}).`);
  }

  function sessionTargetWpm() {
    // The account formula is the target. A saved snapshot or a manual value
    // cannot keep a number the account did not produce.
    if (!hasAccountRead()) return 0;
    const avg = Number(accountPaceAverage);
    // The target is fixed at the session start. A later read can change the
    // average the panel shows, not the number the races are typed against.
    const base = sessionTargetForLock(session && session.paceTargetWpm, avg, accountPaceTop);
    ensureCeilingForTarget(base);
    const hardCap = wpmInt(CONFIG.wpm.hardCap) || 0;
    let bounded = base;
    // A measured site ceiling may hold the plan down, but never below 95% of
    // the fixed target: one bad site row used to drop a 216 session to 25 and
    // every later race planned that crawl. The fixed target wins that fight.
    const siteCap = Number(session && session.siteTargetCap);
    const siteFloor = Math.round(base * 0.95);
    if (siteCap > 0 && siteCap >= siteFloor) bounded = Math.min(bounded, Math.round(siteCap));
    // A hard cap under the average cannot erase the target: the target stands
    // and the governor limits what is typed, as the 228/230 account does.
    if (hardCap > 0 && hardCap >= Math.ceil(avg + 1)) bounded = Math.min(bounded, hardCap);
    if (bounded < Math.ceil(avg + 1)) return Math.round(avg) || 0;
    return Math.round(bounded);
  }

  function sessionTargetAccuracy() {
    const saved = Number(session && session.paceAccuracy);
    if (Number.isFinite(saved) && saved > 0) return saved;
    return profile.accuracyGoal;
  }

  function sessionRampWpm(races = session ? session.races : 0) {
    const start = sessionPaceStart();
    // The session target is already bounded by the account. A manual WPM below
    // the average and a no-headroom account both need that lower value planned
    // as-is; ramping up to `start` would paint a target the race never uses.
    const target = Number(sessionTargetWpm()) || 0;
    return sessionRampTarget(start, target, races, CONFIG.calibration.rampRaces);
  }

  // Race pace for one race. The ramp point is the base; the hourly curve and
  // the per-race drift are applied at race start. The hard ceiling is still the
  // only upper clamp, so a slower race can actually be slower.
  function raceWpmAt(base, drift) {
    const value = Number(base);
    if (!Number.isFinite(value) || value <= 0) return 0;
    const hard = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 2);
    // The plan holds within 5% of the target and never under the account
    // average, even when the drift roll asks for a slow race.
    return racePlanFor(value, accountPaceAverage, drift, CONFIG.calibration.minWpm, hard);
  }

  function plannedRaceWpmAt() {
    // The session target is the number the panel, the log and the race use. An
    // hourly multiplier turned a 196 target into ~186; the curve is display-only
    // now, so every session can actually average its planned target.
    const base = sessionRampWpm();
    if (!(Number(base) > 0)) return 0;
    const floor = Math.max(1, wpmInt(CONFIG.calibration.minWpm) || 15);
    const cap = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 2);
    return clamp(Math.round(base), floor, cap);
  }

  function plannedRaceWpm() {
    return plannedRaceWpmAt();
  }

  // Kept as a debug hook: it now means "the race goal at this base with this
  // drift", without clipping back into the target band. Slow races are part of
  // the behaviour, not an accident to be clamped away.
  function raceWpmInBand(planned, drift) {
    return raceWpmAt(planned, drift);
  }

  // Only the visual bench uses this: it pins the painted value without touching
  // the hourly curve or the race drift.
  let pinnedRaceTarget = null;

  // Win / top-3 boost for a pending daily challenge. The helper lives in
  // 36-queue-policy.js; the guards keep unit tests that load this fragment
  // alone working.
  function winChallengeBoostNow() {
    if (CONFIG.challenges.winAssist === false) return { boost: false, reason: '', type: '', kind: '' };
    try {
      if (typeof winChallengeBoost !== 'function' || typeof challengeProgressAll !== 'function') {
        return { boost: false, reason: '', type: '', kind: '' };
      }
      return winChallengeBoost(challengeProgressAll(), true);
    } catch {
      return { boost: false, reason: '', type: '', kind: '' };
    }
  }

  // Race target while the win boost is on: the account ceiling, never below
  // the normal plan. Without an account read the plan is 0 and stays 0.
  function winBoostTargetNow() {
    const planned = plannedRaceWpm();
    if (!(planned > 0)) return 0;
    if (typeof winBoostWpm !== 'function') return planned;
    return winBoostWpm(planned, CONFIG.wpm.hardCap);
  }

  // Base pace for the next race. A pending win or top-3 challenge lifts the
  // base to the account ceiling so the race can place higher.
  function racePlanBase() {
    const planned = plannedRaceWpm();
    if (!(planned > 0)) return planned;
    const boost = winChallengeBoostNow();
    if (!boost.boost) return planned;
    return winBoostTargetNow();
  }

  function raceWpm() {
    if (pinnedRaceTarget) return pinnedRaceTarget.wpm;
    // The race plan is fixed at the green light and does not move while keys
    // are typed, even if a calibration read lands in the middle.
    const fixed = Number(session && session.racePlanWpm);
    if (fixed > 0) return Math.round(fixed);
    return raceWpmAt(racePlanBase(), session.raceWpmDrift);
  }

  // Accuracy floor for a pending daily challenge (96%+ or 98%+ accuracy).
  // The helper lives in 36-queue-policy.js; the guards keep unit tests that
  // load this fragment alone working.
  function accuracyChallengeFloorNow() {
    if (CONFIG.challenges.accuracyAssist === false) return 0;
    try {
      if (typeof accuracyChallengeFloor !== 'function' || typeof challengeProgressAll !== 'function') return 0;
      return accuracyChallengeFloor(challengeProgressAll(), true).floor;
    } catch {
      return 0;
    }
  }

  // Session race limit floor for a pending session challenge. The helper lives
  // in 36-queue-policy.js; the guards keep unit tests that load this fragment
  // alone working.
  function sessionChallengeFloorNow() {
    if (CONFIG.challenges.sessionAssist === false) return 0;
    try {
      if (typeof sessionChallengeFloor !== 'function' || typeof challengeProgressAll !== 'function') return 0;
      return sessionChallengeFloor(challengeProgressAll(), true).floor;
    } catch {
      return 0;
    }
  }

  function raceAccuracyGoal() {
    if (pinnedRaceTarget) return pinnedRaceTarget.accuracy;
    const progress = session && session.total > 0 ? session.chars / session.total : 0;
    const goal = accuracyGoalAt(
      CONFIG.accuracy,
      sessionTargetAccuracy(),
      session.raceAccDrift,
      progress,
      session.raceAccPhase
    );
    // Long and fast races cost a point: a human loses accuracy as the text and
    // the pace stretch, instead of printing the same number every race.
    const long = Number(session && session.total) > 450;
    // A pending accuracy challenge raises the goal to its floor, so the race
    // can still count for the challenge.
    const floor = accuracyChallengeFloorNow();
    return accuracyGoalWithFloor(goal - (long ? 1 : 0), floor, CONFIG.accuracy.min, CONFIG.accuracy.max);
  }

  function pinRaceTarget(wpm, accuracy) {
    if (wpm === null || wpm === undefined || accuracy === null || accuracy === undefined) {
      pinnedRaceTarget = null;
      return null;
    }
    const nextWpm = Math.round(Number(wpm));
    const nextAcc = Math.round(Number(accuracy) * 10) / 10;
    pinnedRaceTarget = Number.isFinite(nextWpm) && Number.isFinite(nextAcc)
      ? { wpm: nextWpm, accuracy: nextAcc } : null;
    return pinnedRaceTarget;
  }

  function rollRaceDrift() {
    // A saved cap from an older read can sit under this session target. Raise
    // it before the plan is fixed: the governor reads the same number.
    const targetWpm = sessionTargetWpm();
    CONFIG.wpm.hardCap = raceCeilingFor(CONFIG.wpm.hardCap, targetWpm);
    CONFIG.guard.maxWpmLegit = CONFIG.wpm.hardCap;
    // Most races stay within ±2 WPM of the ramp point. A short dip and now and
    // then a slower race are part of a human session; both scale with speed.
    session.raceWpmDrift = paceDriftFor(plannedRaceWpm());
    session.raceAccDrift = accuracyOffsetFor(Math.random());
    session.raceAccPhase = Math.random();
    session.racePlanWpm = raceWpmAt(racePlanBase(), session.raceWpmDrift);
    return {
      wpm: session.racePlanWpm,
      accuracy: raceAccuracyGoal(),
      wpmDrift: session.raceWpmDrift,
      accDrift: session.raceAccDrift,
      ramp: sessionRampWpm(),
    };
  }

  function advanceSessions() {
    const bump = (key, max) => {
      const next = readCount(key) + 1;
      const value = next > max ? 1 : next;
      disk.set(key, String(value));
      return value;
    };

    const wpmSession = bump(KEYS.wpmCount, profile.wpm.length);
    bump(KEYS.accCount, profile.accuracy.length);

    // A full cycle starts a new series for both metrics.
    if (wpmSession === 1) {
      for (const key of [KEYS.wpmSeries, KEYS.accSeries]) {
        disk.remove(key);
        disk.remove(`${key}:signature`);
      }
      profile.wpm = series(KEYS.wpmSeries, CONFIG.sessions, CONFIG.wpm.min, CONFIG.wpm.max, paceProfile);
      profile.accuracy = accuracySeriesForProfile();
    }
  }

  // Alt+W: cycle the profile with the same path as the TUNE segment, so the
  // range, the target series and the saved key move together.
  function cyclePaceProfile() {
    return setPaceProfile(nextPaceProfile(paceProfile));
  }

  // Hot profile switch: adjusts the range and draws the target series again
  // (the signature saved on disk stops matching and series() regenerates it).
  // It does not touch accuracy or history.
  function setPaceProfile(name, options = {}) {
    if (!PACE_PROFILES[name]) return false;

    const before = paceProfile;
    paceProfile = name;
    const range = paceRange(name);
    CONFIG.wpm.min = range.min;
    CONFIG.wpm.max = range.max;
    // The profile goes in the signature just like in the declaration and
    // advanceSessions: otherwise the saved series from another profile with the
    // same range was reused.
    profile.wpm = series(KEYS.wpmSeries, CONFIG.sessions, CONFIG.wpm.min, CONFIG.wpm.max, paceProfile);
    if (options.persist !== false) disk.set(KEYS.paceProfile, name);

    if (before !== name || options.force) {
      log(`Pace profile ${name.toUpperCase()}: target ${CONFIG.wpm.min}-${CONFIG.wpm.max} WPM (ceiling ${CONFIG.wpm.hardCap}).`);
      paintPace();
      paintConfig();
      updatePanel();
    }
    return true;
  }

  // Manual overrides: 0/empty returns to automatic. A manual value can lower
  // the target; automatic calibration cannot, so a short average does not drag
  // the pace down.
  function setCustomWpm(value, options = {}) {
    const raw = Number(value);
    const top = Number(accountPaceTop) || 0;
    const avg = Number(accountPaceAverage) || 0;
    // A manual target lives inside the read account. Without both numbers there
    // is nothing to override, so the field clears.
    const next = !Number.isFinite(raw) || raw <= 0 ? 0 : clampManualTarget(raw, top, avg);
    if (next === customWpm()) return false;

    CONFIG.calibration.customWpm = next;
    if (options.persist !== false) savePrefs();
    // The account formula owns the target. A manual value is kept as a note and
    // never painted as the plan, because the app did not read it.
    if (next) {
      log(`Custom WPM: ${next} saved. The account formula sets the target; this value is not used.`);
      if (Math.round(raw) !== next) {
        log(`Custom WPM: ${Math.round(raw)} is outside the ${Math.ceil(avg + 1)}-${Math.floor(top)} WPM account range; saved as ${next}.`);
      }
    } else {
      log('Custom WPM cleared; the account formula sets the target.');
    }
    paintConfig();
    paintCalibration();
    updatePanel();
    return true;
  }

  function setCustomAccuracy(value, options = {}) {
    const raw = Number(value);
    const next = !Number.isFinite(raw) || raw <= 0 ? 0 : clamp(Math.round(raw), 88, 98);
    if (next === customAccuracy()) return false;

    CONFIG.calibration.customAccuracy = next;
    if (options.persist !== false) savePrefs();
    if (next) {
      applyCalibratedAccuracy(next, { allowLower: true, exact: true, maxCenter: 98 });
      log(`Custom accuracy: ${next}% target, range ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%. Automatic calibration is overridden until you clear it.`);
    } else {
      const source = accountStats || readPersistedUser();
      const accuracy = Number(source && source.accuracy);
      if (Number.isFinite(accuracy) && accuracy >= 96) {
        applyCalibratedAccuracy(accuracy, { allowLower: true, maxCenter: 98 });
        log(`Custom accuracy cleared; automatic range ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%.`);
      } else {
        log('Custom accuracy cleared; keeping the current automatic range.');
      }
    }
    profile.accuracy = accuracySeriesForProfile();
    paintConfig();
    paintCalibration();
    updatePanel();
    return true;
  }

  /* --------------------------------------------------------------------------
   * Pace auto-calibration (stats API)
   * ------------------------------------------------------------------------ */
  // The API returns the account average inside an object with several layers
  // (`data.stats.wpm`, `data.speed`, etc.). There is no public JSON contract,
  // so it looks for the first known key with a plausible value instead of
  // pinning a path that changes with the next patch.
  function pickAccountStat(value, keys, min, max, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 4) return null;

    for (const key of keys) {
      const number = Number(value[key]);
      // The range discards car speeds, levels and percentages.
      if (Number.isFinite(number) && number >= min && number <= max) return number;
    }

    for (const child of Object.values(value)) {
      const found = pickAccountStat(child, keys, min, max, depth + 1);
      if (found) return found;
    }
    return null;
  }

  // The API summary does not always include averages: the game stores them in
  // `persist:nt`, with the `user` object serialized again. It is the same figure
  // the profile paints in the garage, so it works as a fallback when the API
  // only returns race counters.
  function readPersistedUser() {
    try {
      const raw = JSON.parse(persistRaw());
      if (!raw || !raw.user) return null;
      const user = JSON.parse(raw.user);
      const accuracy = Number(user.avgAcc);
      // The garage has carried the top under several names; a missing top used
      // to send the target back to the short average alone, which is how a
      // 135/230 account ended up aiming at 76.
      // Only the fields that mean what they say. A bare `wpm`, `speed` or
      // `topSpeed` can be a per-race value or a rate, and taking one is how a
      // 135 average became 27.
      const avgKey = ['avgSpeed', 'averageSpeed', 'avgWpm', 'averageWpm']
        .find((name) => Number.isFinite(Number(user[name]))
          && Number(user[name]) >= 15 && Number(user[name]) <= 300);
      const avgWpm = avgKey ? Number(user[avgKey]) : NaN;
      const topKey = ['highestSpeed', 'bestSpeed']
        .find((name) => Number.isFinite(Number(user[name]))
          && Number(user[name]) >= 15 && Number(user[name]) <= 400);
      const bestWpm = usableTop(topKey ? Number(user[topKey]) : NaN, avgWpm);
      const races = Number(user.racesPlayed !== undefined ? user.racesPlayed : user.races);
      return {
        wpm: Number.isFinite(avgWpm) && avgWpm >= 15 && avgWpm <= 300 ? avgWpm : null,
        accuracy: Number.isFinite(accuracy) && accuracy >= 50 && accuracy <= 100 ? accuracy : null,
        bestWpm: bestWpm || null,
        username: String(user.username || ''),
        avgKey: avgKey || null,
        topKey: bestWpm ? topKey || null : null,
        races: Number.isFinite(races) && races >= 0 ? Math.round(races) : null,
        source: 'persist:nt',
      };
    } catch {
      return null;
    }
  }

  // The last average and top this browser accepted for this account. It seeds
  // from the lifetime monthly average, never from the profile blob under
  // suspicion, so a corrupt profile cannot become its own reference.
  function readKnownPace(accountId = readAccountIdentity()) {
    try {
      const raw = JSON.parse(disk.get(KEYS.knownPace, 'null'));
      if (raw && Number(raw.average) > 0 && (!raw.account || raw.account === accountId)) return raw;
    } catch { /* fall through to the cache */ }
    let lifetime = null;
    try { lifetime = JSON.parse(disk.get(KEYS.lifetimeWpm, 'null')); } catch { /* no cache */ }
    const average = Number(lifetime && lifetime.wpm) || 0;
    let ceiling = null;
    try { ceiling = JSON.parse(disk.get(KEYS.wpmCeiling, 'null')); } catch { /* no saved ceiling */ }
    const top = Number(ceiling && ceiling.top) || 0;
    if (!average) return top ? { account: accountId, average: 0, top, at: 0, seeded: true } : null;
    return { account: accountId, average, top, at: 0, seeded: true };
  }

  function rememberKnownPace(average, top) {
    const avg = Number(average);
    if (!(avg > 0)) return;
    const known = readKnownPace();
    disk.set(KEYS.knownPace, JSON.stringify({
      account: readAccountIdentity(),
      average: Math.round(avg),
      top: Math.round(Number(usableTop(top, avg)) || Number(known && known.top) || 0),
      at: Date.now(),
    }));
  }

  function readRejected() {
    try {
      const raw = JSON.parse(disk.get(KEYS.paceRejected, 'null'));
      return raw && Number(raw.average) > 0 ? raw : null;
    } catch {
      return null;
    }
  }

  let expiredTokenLogged = false;

  // A saved bearer token can outlive its session. Sent next to a valid cookie
  // it makes the API answer 401, and the account read fails on a page that is
  // still logged in. An expired token is dropped; the cookie does the read.
  function tokenUsable(token) {
    const claims = jwtClaims(token);
    if (!claims || !Number.isFinite(Number(claims.exp))) return true;
    return Number(claims.exp) * 1000 > Date.now() + 60000;
  }

  function accountHeaders() {
    const headers = { accept: 'application/json, text/plain, */*' };
    try {
      const token = readToken();
      if (token && !tokenUsable(token)) {
        if (!expiredTokenLogged) {
          expiredTokenLogged = true;
          log('Account read: the saved token expired; using the session cookie.');
        }
      } else if (token) {
        headers.Authorization = `Bearer ${token}`;
        const claims = jwtClaims(token);
        if (claims && claims.sub) headers['x-uid'] = String(claims.sub);
      }
    } catch { /* unreadable token: cookie is still valid */ }
    return headers;
  }

  function accountRows(body) {
    const candidates = [
      body,
      body && body.data,
      body && body.results,
      body && body.logs,
      body && body.data && body.data.logs,
      body && body.results && body.results.logs,
      body && body.data && body.data.rows,
      body && body.results && body.results.rows,
    ];
    return candidates.find(Array.isArray) || [];
  }

  function readLifetimeCache(races) {
    try {
      const raw = JSON.parse(disk.get(KEYS.lifetimeWpm, 'null'));
      if (!raw || !Number.isFinite(raw.wpm) || !Number.isFinite(raw.at)) return null;
      // Another account can have a similar total; a large race count change
      // invalidates the snapshot so one account is not calibrated with
      // another's average.
      if (raw.races && races && Math.abs(raw.races - races) > Math.max(500, races * 0.2)) return null;
      return {
        ...raw,
        rows: Number(raw.rows) || 0,
        pages: Number(raw.pages) || 0,
      };
    } catch {
      return null;
    }
  }

  // The average the profile paints is a short window: if the bot runs below
  // it, its own races push it down and calibration feeds back. The monthly
  // totals from the same API give the whole-account average; it is used as a
  // floor, never as an excuse to lower the pace.
  async function fetchLifetimeWpm(races, accountId = readAccountIdentity()) {
    const cached = readLifetimeCache(races);
    const cacheValue = cached ? {
      wpm: cached.wpm,
      at: cached.at,
      rows: Number(cached.rows) || 0,
      pages: Number(cached.pages) || 0,
      cached: true,
      stale: false,
    } : null;
    const now = Date.now();
    if (cacheValue && now - cached.at < 24 * 60 * 60 * 1000) return cacheValue;

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), CONFIG.calibration.timeoutMs) : null;
    let typed = 0;
    let secs = 0;
    let totalRaces = 0;
    let rowsSeen = 0;
    let pagesSeen = 0;
    let complete = true;

    try {
      const headers = accountHeaders();
      for (let page = 0; page < 12; page++) {
        // A page that fails does not invalidate the whole history: it retries
        // once before giving up. The retry also covers a brief network cut; only
        // a complete read moves the target.
        let response = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            response = await fetch(`/api/v2/stats/data/bymonth?page=${page}&limit=30`, {
              method: 'GET',
              credentials: 'include',
              headers,
              signal: controller ? controller.signal : undefined,
            });
            if (readAccountIdentity() !== accountId) return null;
            if (response.ok) break;
          } catch (error) {
            if (error && error.name === 'AbortError') throw error;
          }
          if (attempt === 0) await sleep(250);
        }
        if (!response || !response.ok) {
          complete = false;
          break;
        }
        pagesSeen++;
        const body = await response.json();
        if (readAccountIdentity() !== accountId) return null;
        const rows = accountRows(body);
        if (!rows.length) break;

        for (const row of rows) {
          const rowTyped = Number(row && (row.typed ?? row.characters ?? row.chars));
          const rowSecs = Number(row && (row.secs ?? row.seconds ?? row.time));
          const rowRaces = Number(row && row.races);
          if (Number.isFinite(rowTyped) && rowTyped > 0
            && Number.isFinite(rowSecs) && rowSecs > 0) {
            typed += rowTyped;
            secs += rowSecs;
            rowsSeen++;
          }
          if (Number.isFinite(rowRaces) && rowRaces > 0) totalRaces += rowRaces;
        }
        if (rows.length < 30) break;
      }

      // A page that fails halfway leaves a partial snapshot: using it as
      // history would lower the target without the user getting worse.
      if (!complete) return cacheValue ? { ...cacheValue, stale: true } : null;
      if (!rowsSeen || typed <= 0 || secs <= 0) return cacheValue ? { ...cacheValue, stale: true } : null;
      const wpm = (typed / 5) / (secs / 60);
      if (!Number.isFinite(wpm) || wpm < 15 || wpm > 300) {
        return cacheValue ? { ...cacheValue, stale: true } : null;
      }
      const result = {
        wpm,
        at: now,
        rows: rowsSeen,
        pages: pagesSeen,
        cached: false,
        stale: false,
      };
      if (readAccountIdentity() !== accountId) return null;
      disk.set(KEYS.lifetimeWpm, JSON.stringify({
        wpm,
        at: now,
        races: totalRaces || races || 0,
        rows: rowsSeen,
        pages: pagesSeen,
      }));
      return result;
    } catch {
      return cacheValue ? { ...cacheValue, stale: true } : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Every value the page parser saw, and every URL it tried, for the dump.
  let pageStatCandidates = [];
  let pageStatAttempts = [];
  let lastApiDump = null;

  // Read the numbers where the site prints them. A racer profile that is not
  // the signed-in account is skipped, so a visited profile cannot supply the
  // numbers. The live DOM is the only source: this script never loads a site
  // page in a frame, so no site script can move the race tab.
  async function readPageStats() {
    const candidates = [];
    const attempts = [];
    const own = (readPersistedUser() || {}).username || '';
    const ownRacer = own ? `/racer/${encodeURIComponent(own)}`.toLowerCase() : '';
    // The session keeps the pair it read before its first race, keyed by the
    // account name. A later read never loads the page again, and a race in
    // progress never reads.
    if (session && own && session.pageName === own
      && Number(session.pageWpm) > 0
      && Number(session.pageTop) > Number(session.pageWpm)) {
      return {
        wpm: Number(session.pageWpm), bestWpm: Number(session.pageTop),
        averageText: 'stored session pair', topText: 'stored session pair',
      };
    }
    if (session && session.typing) {
      pageStatCandidates = [];
      pageStatAttempts = [{ mode: 'page', error: 'race in progress' }];
      return { wpm: null, bestWpm: null, averageText: '', topText: '' };
    }
    const allowed = (loc) => {
      if (!loc) return true;
      const path = String(loc.pathname || '').toLowerCase().replace(/\/$/, '');
      if (!path.startsWith('/racer/')) return true;
      return Boolean(ownRacer) && path === ownRacer;
    };
    const harvest = (doc, where) => {
      try {
        if (!doc || !doc.body || !allowed(doc.defaultView && doc.defaultView.location)) return [];
        const found = statsFromText(doc.body.innerText, where);
        candidates.push(...found);
        return found;
      } catch { return []; }
    };
    // The live profile sidebar and speedometer print the number before its
    // label ("135 WPM Avg Speed", "230 TOP WPM"). The flat text parser cannot
    // tell that order from a label above its value, so the live containers are
    // read by their own class first.
    const harvestLive = (doc, where) => {
      try {
        if (!doc || !doc.body || !allowed(doc.defaultView && doc.defaultView.location)) return [];
        const found = [];
        const add = (el, kind) => {
          const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
          const value = Number((text.match(/\d+(?:\.\d+)?/) || [])[0]);
          if (!(value > 0)) return;
          found.push({
            kind,
            label: kind === 'average' ? 'Avg Speed' : 'Top Speed',
            value,
            context: text,
            source: where,
          });
        };
        for (const el of doc.querySelectorAll('.pane-userStat')) {
          const text = String(el.innerText || el.textContent || '');
          if (/avg/i.test(text)) add(el, 'average');
          else if (/top|best|highest/i.test(text)) add(el, 'top');
        }
        for (const el of doc.querySelectorAll('.speedometer-text')) {
          const text = String(el.innerText || el.textContent || '');
          if (/avg/i.test(text)) add(el, 'average');
          else if (/top|best|highest/i.test(text)) add(el, 'top');
        }
        candidates.push(...found);
        return found;
      } catch { return []; }
    };
    const pick = (kind) => candidates
      .filter((item) => item.kind === kind && item.value >= 15 && item.value <= 400)
      .sort((a, b) => a.context.length - b.context.length)[0] || null;
    if (typeof document !== 'undefined') {
      const live = harvestLive(document, 'page:dom');
      if (!live.length) harvest(document, 'page:dom');
    }
    const average = pick('average');
    const top = pick('top');
    pageStatCandidates = candidates;
    pageStatAttempts = attempts;
    const result = {
      wpm: average ? average.value : null,
      bestWpm: top ? top.value : null,
      averageText: average ? average.context : '',
      topText: top ? top.context : '',
    };
    // Store the pair once, with the account name, for the rest of the session.
    if (session && own && result.wpm && result.bestWpm) {
      session.pageWpm = result.wpm;
      session.pageTop = result.bestWpm;
      session.pageName = own;
      if (typeof saveCounters === 'function') saveCounters();
    }
    return result;
  }

  async function fetchAccountStats(accountId = readAccountIdentity()) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), CONFIG.calibration.timeoutMs) : null;
    const failed = (reason) => {
      noteAccountAttempt({ stage: 'result', url: '/api/v2/stats/summary', error: reason });
      return { wpm: null, accuracy: null, reason };
    };

    try {
      let data = null;
      const pagePromise = readPageStats();
      noteAccountAttempt({ stage: 'summary', url: '/api/v2/stats/summary' });
      const response = await fetch('/api/v2/stats/summary', {
        method: 'GET',
        credentials: 'include',
        headers: accountHeaders(),
        signal: controller ? controller.signal : undefined,
      });
      noteAccountAttempt({ stage: 'summary', url: '/api/v2/stats/summary', status: response.status, ok: response.ok });
      if (readAccountIdentity() !== accountId) return failed('account changed');
      if (response.ok) {
        const body = await response.json();
        if (readAccountIdentity() !== accountId) return failed('account changed');
        data = (body && (body.data || body.results)) || body;
      }

      // What the API calls an average is a guess at a key name. The page shows
      // the number next to the label the site prints, so that read comes first.
      // The live summary carries racingStats and lessonStats rows instead of
      // the guessed keys; summaryAccountStats reads those rows.
      const summary = summaryAccountStats(data);
      const apiWpm = pickAccountStat(data, ['avgWpm', 'averageWpm', 'avg_wpm', 'average_wpm', 'wpm'], 15, 300)
        || (summary && summary.wpm) || null;
      const accuracy = pickAccountStat(data, ['accuracy', 'acc', 'avgAccuracy', 'averageAccuracy', 'avg_accuracy'], 50, 100)
        || (summary && summary.accuracy) || null;
      const apiTop = pickAccountStat(data, ['highestSpeed', 'bestWpm', 'bestSpeed'], 15, 400)
        || (summary && summary.top) || null;
      const persisted = readPersistedUser();
      const races = pickAccountStat(data, ['racesPlayed', 'totalRaces', 'races'], 0, 100000000)
        || (summary && summary.races) || (persisted && persisted.races) || null;
      // A failed summary needs no month walk: it only delays the error state
      // and keeps the next read blocked. The page or the store can still pair.
      const lifetime = response.ok ? await fetchLifetimeWpm(races, accountId) : null;
      if (readAccountIdentity() !== accountId) return failed('account changed');
      const lifetimeWpm = lifetime ? lifetime.wpm : null;
      // A failed summary must report at once. A rendered page can still answer,
      // but it must not hold the error state for a second.
      const page = (response.ok ? await pagePromise
        : await Promise.race([
          pagePromise,
          new Promise((done) => { setTimeout(() => done(null), 150); }),
        ])) || {};
      lastApiDump = {
        url: '/api/v2/stats/summary',
        status: response.status,
        body: (() => {
          try { return JSON.stringify(data || null).slice(0, 1200); } catch { return 'unreadable'; }
        })(),
        picked: { wpm: Number(apiWpm) || 0, top: Number(apiTop) || 0, accuracy: Number(accuracy) || 0 },
      };
      // One pair, one source. A lifetime figure never stands in for the average.
      const sources = [
        { name: 'page', wpm: Number(page.wpm) || 0, top: Number(page.bestWpm) || 0 },
        { name: 'profile', wpm: Number(persisted && persisted.wpm) || 0, top: Number(persisted && persisted.bestWpm) || 0 },
        { name: 'api', wpm: Number(apiWpm) || 0, top: Number(apiTop) || 0 },
      ];
      const pair = sources.find((item) => item.wpm > 0 && item.top > item.wpm) || null;
      const source = pair ? pair.name : 'partial';
      let wpm = pair ? pair.wpm
        : (Number(page.wpm) || Number(apiWpm) || Number(persisted && persisted.wpm) || 0);
      let bestWpm = pair ? pair.top
        : (Number(page.bestWpm) || Number(apiTop) || Number(persisted && persisted.bestWpm) || 0);
      // A low average is not corruption: the formula tolerates it (15 average
      // with a 230 top aims at 198). Only a missing number or a top under the
      // average leaves no target.
      rejectedRead = null;
      disk.remove(KEYS.paceRejected);
      bestWpm = usableTop(bestWpm, wpm) || null;
      if (!(wpm > 0)) wpm = null;
      // A target exists only when both numbers come from the same read.
      const targetWpm = Number(bestWpm) > Number(wpm) ? accountTarget(wpm, bestWpm) : 0;
      // A read that jumps by more than 20% from the first good read of this
      // session is not this account's afternoon: reject it and keep the fixed
      // target. A lifetime figure or a partial page used to move the plan here.
      const lockAvg = Number(session && session.paceLockAverage);
      const lockTop = Number(session && session.paceLockTop);
      if (session && lockAvg > 0
        && (!readCloseEnough(lockAvg, wpm) || (lockTop > 0 && bestWpm > 0 && !readCloseEnough(lockTop, bestWpm)))) {
        log(`Account read rejected mid-session: ${Math.round(Number(wpm) || 0)} avg / ${Math.round(Number(bestWpm) || 0)} top differs by more than 20% from this session's first read ${lockAvg} avg / ${lockTop} top; keeping ${sessionTargetWpm()} WPM.`);
        return { rejectedMidSession: true, reason: 'mid-session read rejected' };
      }
      const recovery = {
        average: wpm || null,
        top: Number(bestWpm) > 0 ? Number(bestWpm) : null,
        floor: null,
      };

      if (wpm || targetWpm || accuracy) {
        accountStats = {
          wpm, targetWpm, recovery, currentWpm: Number(apiWpm) || null, lifetimeWpm, lifetime,
          accuracy, bestWpm, races, source,
        };
        return { ...accountStats, reason: null };
      }
      return failed(response.ok ? 'no average in the response' : `HTTP ${response.status}`);
    } catch (error) {
      const reason = error && error.name === 'AbortError' ? 'timeout' : 'network';
      // The site's own profile is still a read of this account. A blocked or
      // timed-out summary must not throw away the average and top the garage
      // already saved: that was the silent path that left the panel empty.
      const saved = readPersistedUser();
      const avg = Number(saved && saved.wpm) || 0;
      const top = Number(saved && saved.bestWpm) || 0;
      if (avg > 0 && top > avg) {
        accountStats = {
          ...saved,
          wpm: avg,
          targetWpm: accountTarget(avg, top),
          recovery: { average: avg, top, floor: null },
          currentWpm: avg,
          lifetimeWpm: null,
          lifetime: null,
          accuracy: saved.accuracy,
          bestWpm: top,
          races: saved.races,
          source: 'persist:nt',
        };
        noteAccountAttempt({ stage: 'summary', url: '/api/v2/stats/summary', error: `${reason}; used persist:nt` });
        return { ...accountStats, reason: null };
      }
      noteAccountAttempt({ stage: 'summary', url: '/api/v2/stats/summary', error: reason });
      return failed(reason);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Sets the balanced range center to the account's real average. wpmRangeFor
  // decides the width; the hard ceiling is applied there. Automatic calibration
  // only rises: a short average cannot erase a high target.

  function applyCalibration(stats) {
    // A full read clears the previous error and the retry backoff.
    if (Number(stats && stats.wpm) > 0) {
      accountReadAt = Date.now();
      accountReadSource = (stats && stats.source) || 'account';
    }
    calibrationError = '';
    calibrationFailures = 0;
    calibrationRetryAt = 0;
    const beforeWpm = { min: CONFIG.wpm.min, max: CONFIG.wpm.max };
    const beforeAcc = { min: CONFIG.accuracy.min, max: CONFIG.accuracy.max };
    // Ceiling first: the center that comes from the top cannot be planned
    // against the previous account's ceiling.
    applyCeiling((stats && stats.bestWpm) || (stats && stats.recovery && stats.recovery.top));
    const manualWpm = customWpm();
    const manualAcc = customAccuracy();
    const pace = effectivePaceCenter(stats || {});
    // The formula uses the average this read returned, not a recovery floor
    // that another model derived from the top.
    const readAverage = Number(stats && (stats.wpm || stats.currentWpm)) || 0;
    accountPaceAverage = readAverage > 0 ? readAverage : (pace.average || accountPaceAverage);
    // The target comes from the account as it is now, not from the number saved
    // on disk: keeping the saved 111 with a 230 top was why the account never
    // reached its own top share. The manual override still wins.
    const accountTop = Number(stats && stats.bestWpm)
      || Number(stats && stats.recovery && stats.recovery.top)
      || 0;
    // Both numbers come from this read. A top under the average, or no top at
    // all, clears the top: keeping the previous read's top let a broken read
    // pass hasAccountRead and start races on numbers this read never returned.
    // The panel names the problem and waitForRaceStart refuses to type.
    const readTop = usableTop(accountTop, accountPaceAverage);
    accountPaceTop = readTop;
    accountReadProblem = paceReadProblem(accountPaceAverage, accountTop);
    // The account formula decides; nothing else sets the target.
    const target = accountTarget(accountPaceAverage, readTop);

    if (target) {
      // No ratchet: the read decides, so the target can follow a lower average.
      const applied = applyCalibratedRange(target, {
        allowLower: true,
        average: accountPaceAverage,
        top: accountTop,
      });
      if (applied.range) {
        const range = applied.range;
        // The climb ratchet can leave the center below the requested one: the
        // row must show the target of the range actually typed, not the one
        // calculated before the step.
        if (accountStats) accountStats.targetWpm = range.center;
        // Only an applied read moves the reference. A blocked drop keeps the
        // old average, so the 70% rule cannot be walked down one read at a
        // time.
        if (applied.applied)       rememberKnownPace(accountPaceAverage, accountTop);
        if (applied.applied) {
          const top = Number(stats.bestWpm) > 0 ? `; top ${Number(stats.bestWpm).toFixed(0)} WPM` : '';
          const profileAverage = Number(stats.wpm) || 0;
          const info = stats.lifetime;
          const provenance = info && info.rows
            ? `; ${info.rows} month${info.rows === 1 ? '' : 's'} / ${info.pages} page${info.pages === 1 ? '' : 's'}${info.stale ? ' cached' : ''}`
            : '';
          const source = `${wpmInt(stats.bestWpm)} WPM top and ${wpmInt(profileAverage)} WPM average (top formula)`;
          const count = Number(stats.races) > 0 ? `, ${Number(stats.races).toLocaleString()} races` : '';
          log(`Pace auto-calibrated: ${wpmInt(target)} WPM target (${source}${top}${provenance}${count}) -> ${range.min}-${range.max} under a ${CONFIG.wpm.hardCap} WPM ceiling.`);
        } else if (applied.blocked) {
          log(`Pace kept at ${range.min}-${range.max}: the latest data would lower it to ${wpmInt(target)} WPM. Use custom WPM or clear the override to reset it; reload the page to try the re-base again.`);
        }
        setPaceProfile(paceProfile, { force: true });
      }
    }

    if (!target) {
      // A read without a usable average/top pair leaves no target: drop any band
      // and the card target that an older read left behind.
      if (accountStats) accountStats.targetWpm = 0;
      if (calibratedRange) {
        calibratedRange = null;
        disk.remove(KEYS.calibratedRange);
        const empty = paceRange();
        CONFIG.wpm.min = empty.min;
        CONFIG.wpm.max = empty.max;
      }
      if (session) {
        session.paceTargetWpm = 0;
        session.paceStartWpm = 0;
      }
    }

    // The visible target must be the one from the range actually used. If the
    // ratchet blocks a drop, leaving targetWpm at the new center made it look
    // like the bot aimed at 110 while it still typed 117.
    if (!manualWpm && accountStats && calibratedRange
      && (accountStats.targetWpm < calibratedRange.min || accountStats.targetWpm > calibratedRange.max)) {
      accountStats.targetWpm = Math.round((calibratedRange.min + calibratedRange.max) / 2);
    }

    if (manualAcc) {
      const applied = applyCalibratedAccuracy(manualAcc, { allowLower: true });
      if (applied.applied) {
        profile.accuracy = accuracySeriesForProfile();
        log(`Accuracy set manually: ${manualAcc}% -> ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%.`);
      }
    } else if (stats.accuracy) {
      // 96% is the reward cliff: below it you earn $0. It stays one point above
      // and one below the average, never reaching 100% (which stands out on a
      // normal account) and never going below the floor.
      if (stats.accuracy < 96) {
        log(`Accuracy calibration skipped: account average ${accInt(stats.accuracy)}% is under the 96% reward floor; keeping ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%.`);
      } else {
        const applied = applyCalibratedAccuracy(stats.accuracy, { maxCenter: 98, allowLower: true });
        if (applied.applied) {
          profile.accuracy = accuracySeriesForProfile();
          if (session) {
            session.paceAccuracy = clamp(
              session.paceAccuracy || profile.accuracyGoal,
              CONFIG.accuracy.min,
              CONFIG.accuracy.max
            );
          }
          log(`Accuracy auto-calibrated: account average ${accInt(stats.accuracy)}% -> ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}% for this account's last races; this session aims at ${accInt(sessionTargetAccuracy())}%.`);
        } else if (applied.blocked) {
          log(`Accuracy kept at ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}: the latest average would lower it.`);
        }
      }
    }

    const moved = beforeWpm.min !== CONFIG.wpm.min || beforeWpm.max !== CONFIG.wpm.max
      || beforeAcc.min !== CONFIG.accuracy.min || beforeAcc.max !== CONFIG.accuracy.max;
    const targetBefore = session && session.races > 0 ? sessionTargetWpm() : 0;

    // The session target is chosen once per session. A fresh account read may
    // clamp it to the account's bounds or pick it if the session has not
    // started yet, but it never replaces the session's variation with the
    // calibration center. The accuracy goal is clamped to the final band for
    // the same reason: the panel and the log must agree with the band.
    if (session) {
      // The plan starts on the target itself: there is no climb from the
      // average to the formula, so the first race is the number on the panel.
      const chosen = sessionTargetFor(accountPaceAverage, accountTop);
      // The first good read of the session fixes the target. A later read
      // updates the account card, not the number the races type against. An old
      // saved target under the average or off the formula is repaired here.
      if (!(Number(session.paceTargetWpm) > 0) || !(Number(session.paceLockAverage) > 0)) {
        const repaired = repairedSessionTarget(session.paceTargetWpm, accountPaceAverage, accountTop);
        session.paceTargetWpm = repaired || chosen;
        session.paceStartWpm = session.paceTargetWpm;
        session.paceLockAverage = Number(accountPaceAverage) || 0;
        session.paceLockTop = Number(accountTop) || 0;
      }
      session.paceAccuracy = clamp(
        session.paceAccuracy || profile.accuracyGoal,
        CONFIG.accuracy.min,
        CONFIG.accuracy.max
      );
      if (typeof saveCounters === 'function') saveCounters();
    }
    if (moved && session && session.races > 0) {
      const targetAfter = sessionTargetWpm();
      const targetNote = targetAfter === targetBefore
        ? `The session target stays at ${targetAfter} WPM; only the range and accuracy band changed.`
        : `The session target moved ${targetBefore} -> ${targetAfter} WPM to stay inside the account bounds.`;
      log(`Calibration moved the range mid-session (race ${session.races}): ${beforeWpm.min}-${beforeWpm.max} -> ${CONFIG.wpm.min}-${CONFIG.wpm.max} WPM, ${beforeAcc.min}-${beforeAcc.max} -> ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}% accuracy. ${targetNote}`);
    }
    disk.set(KEYS.calibrationAt, String(Date.now()));
    calibrationNeedsAccountRead = false;
    calibrationRaceMark = session ? session.races : 0;
    rememberCalibrationAccount();
    paintCalibration();
    updatePanel();
    return { wpm: calibratedRange, accuracy: calibratedAccuracy };
  }

  let calibrating = false;
  let calibrationProbeAt = 0;

  let calibrationQueued = false;

  async function maybeCalibrate(force = false) {
    // A race can end while a read is in flight. Do not drop that read: queue
    // it and start it as soon as the current one frees the reader.
    if (calibrating) {
      if (force) calibrationQueued = true;
      return;
    }
    // Do not compete with a live race: the fetch waits for the typist to stop.
    if (session && session.typing) return;

    // The heartbeat calls here every 500 ms; reading `calibrationAt` twice a
    // second just to learn 5 min are still missing is wasted work. This
    // in-memory probe allows at most one check per minute.
    const now = Date.now();
    if (!force && now - calibrationProbeAt < 60000) return;
    calibrationProbeAt = now;

    // On a version change it reads again even if the previous snapshot is
    // recent: that way a new release does not keep using an old range for half
    // an hour. After a failure, the short retry fires before the normal
    // refresh; the 5 min window is only waited when the read succeeded.
    // Closing a race passes `force`, but the backoff wins for everyone: with the
    // API down there cannot be one fetch per race. Only the manual refresh
    // skips it, and it clears the wait first.
    const versionChanged = disk.get(KEYS.calibrationVersion, '') !== VERSION;
    const retryDue = calibrationRetryAt > 0 && now >= calibrationRetryAt;
    const last = calibrationStamp();
    if (!force && !versionChanged && !retryDue && now - last < CONFIG.calibration.refreshMs) return;
    if (!versionChanged && calibrationRetryAt > now) return;
    if (retryDue) calibrationRetryAt = 0;

    calibrating = true;
    const accountId = readAccountIdentity();
    paintCalibration();
    try {
      const result = await fetchAccountStats(accountId);
      if (readAccountIdentity() !== accountId) return;
      if (result.rejected) {
        // One line, the rejected values, and no change to the pace the race
        // actually uses.
        log(`Account read rejected: ${result.rejected.average} WPM average is below 70% of the known ${result.rejected.known} for this account; keeping ${CONFIG.wpm.min}-${CONFIG.wpm.max} WPM / ${CONFIG.accuracy.min}-${CONFIG.accuracy.max}%.`);
        paintCalibration();
        updatePanel();
        return;
      }
      if (result.rejectedMidSession) {
        // fetchAccountStats already logged the reason. The session target and
        // the account numbers stay as they were.
        paintCalibration();
        updatePanel();
        return;
      }
      if (result.wpm || result.accuracy) {
        applyCalibration(result);
        return;
      }
      // A failure also marks the time: otherwise the heartbeat would retry
      // every 500 ms against an API that is not answering. The backoff is short
      // the first two times and relaxes if the API stays down.
      const reason = result.reason || 'no data';
      calibrationError = reason;
      calibrationFailures += 1;
      const retryMs = calibrationFailures >= 3 ? 15 * 60 * 1000 : 2 * 60 * 1000;
      calibrationRetryAt = Date.now() + retryMs;
      disk.set(KEYS.calibrationAt, String(Date.now()));
      // One notice per failure, not per race: the first time and when the
      // backoff relaxes to 15 min. The manual refresh already logs its own line.
      if (calibrationFailures === 1) {
        const last = lastAccountAttempts[lastAccountAttempts.length - 1];
        const detail = last
          ? `${last.error || (last.status ? `HTTP ${last.status}` : 'no answer')} ${last.url || ''}`.trim()
          : 'no attempt recorded';
        log(`Account not read: ${reason} (${detail}). No target and no band. Retrying in ${Math.round(retryMs / 60000)} min.`);
      }
    } finally {
      if (readAccountIdentity() === accountId) disk.set(KEYS.calibrationVersion, VERSION);
      calibrating = false;
      paintCalibration();
      if (calibrationQueued) {
        calibrationQueued = false;
        setTimeout(() => maybeCalibrate(true), 0);
      }
    }
  }

  // Calibration is always automatic; this small gesture only brings the read
  // forward. There is no "off" state that could freeze the pace.
  function refreshCalibration() {
    clearPersistRaw();
    // The owner's gesture is the only one that skips a failure backoff: if they
    // ask for the refresh, it is tried now instead of waiting 2 or 15 minutes.
    calibrationRetryAt = 0;
    calibrationFailures = 0;
    log('Pace auto-calibration: refreshing from the account stats.');
    maybeCalibrate(true);
    paintCalibration();
  }

  function paintCalibration() {
    if (!panel.refs || !panel.refs.cal) return;

    if (accountStats && rejectedRead
      && Math.round(Number(accountStats.wpm) || 0) === Math.round(Number(rejectedRead.average) || 0)) {
      // The saved profile is the read that was rejected, not a summary: the card
      // names the rejection and the known average instead of showing 27 WPM.
      accountStats = null;
    }
    // When the recovery floor pushes the target above the short average, the
    // row says so with all three figures together. It used to show "38.0 WPM"
    // next to a 110 target and it looked like the bot was still calibrated to
    // 38.
    const accountAvg = Number(accountStats && accountStats.wpm) || 0;
    const accountTarget = Number(accountStats && accountStats.targetWpm) || 0;
    const accountTop = Number(accountStats && accountStats.bestWpm) || 0;
    const accountRaised = accountTarget > 0 && accountAvg > 0
      && Math.abs(accountTarget - accountAvg) >= 0.5;
    const rejected = (accountStats && accountStats.rejected) || rejectedRead || readRejected();
    const accountText = accountStats && (accountAvg || accountStats.accuracy)
      ? [
        accountAvg ? `${wpmInt(accountAvg)} ${accountRaised ? 'avg' : 'WPM'}` : '',
        accountRaised ? `${Math.round(accountTarget)} target` : '',
        accountRaised && accountTop > 0 ? `${Math.round(accountTop)} top` : '',
        accountStats.accuracy ? `${accInt(accountStats.accuracy)}%` : '',
        accountStats.source ? accountStats.source : '',
        accountTop > 0 ? '' : 'no top',
        rejected ? `${rejected.average} read rejected` : '',
      ].filter(Boolean).join(' · ')
      : rejected
        ? `${rejected.average} read rejected · known ${rejected.known}`
        : hasAccountRead() ? '—' : accountReadShort();

    const wpmText = calibratedRange ? `${calibratedRange.min}-${calibratedRange.max}` : '—';
    const accText = calibratedAccuracy ? `${calibratedAccuracy.min}-${calibratedAccuracy.max}%` : '—';
    const at = calibrationStamp();
    const accountId = disk.get(KEYS.calibrationAccount, '') || readAccountIdentity() || '';
    const lifetimeInfo = accountStats && accountStats.lifetime;
    const retryMinutes = calibrationRetryAt > Date.now()
      ? Math.max(1, Math.ceil((calibrationRetryAt - Date.now()) / 60000)) : 0;
    const acctState = calibrating ? 'reading'
      : calibrationError ? 'warn'
        : accountStats ? 'ready' : 'idle';
    const acctLabel = calibrating ? 'reading…'
      : calibrationError ? (retryMinutes ? `retry ${retryMinutes}m` : 'retry soon')
        : !accountStats ? 'waiting'
          : lifetimeInfo && lifetimeInfo.stale ? 'cached fallback'
            : lifetimeInfo && lifetimeInfo.cached ? 'cached 24h'
              : lifetimeInfo && lifetimeInfo.rows ? 'synced'
                : 'profile only';
    const acctHistory = lifetimeInfo && lifetimeInfo.rows
      ? `${lifetimeInfo.rows} mo · ${lifetimeInfo.pages} pg${lifetimeInfo.stale ? ' · stale' : lifetimeInfo.cached ? ' · cached' : ''}`
      : accountStats ? 'profile only' : '—';
    const acctRead = at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'never';
    // Calendar: the plan is painted on the account card and changes with the
    // hour (day curve), so it is part of the signature.
    const planWin = activeWindow();
    const planCurve = dayCurveAt(at || Date.now());
    const planHours = !planWin.on || planWin.allDay
      ? 'all day'
      : `${planWin.startText}–${planWin.endText}`;
    const calSig = [wpmText, accText, accountText, at, accountId, acctState, acctLabel,
      planHours, planCurve, localDayKey(at || Date.now()),
      raceWpm(), raceAccuracyGoal(),
      acctHistory, acctRead, calibrating, calibrationError, calibrationRetryAt,
      Number(accountStats && accountStats.targetWpm) || 0,
      Number(accountStats && accountStats.bestWpm) || 0,
      Number(accountStats && accountStats.races) || 0,
      String((accountStats && accountStats.source) || '')].join('|');
    if (panel.calSig === calSig) {
      paintAccuracyDelta();
      return;
    }
    panel.calSig = calSig;

    setText(panel.refs.cal, 'on');
    setText(panel.refs.calWpm, wpmText);
    setText(panel.refs.calAcc, accText);
    setText(panel.refs.calAccount, accountText);
    setTitle(panel.refs.calAccount, accountReadTitle());

    // Live view account card: it says where the target and history come from,
    // not just the final number. The button forces a new read without opening
    // TUNE.
    setText(panel.refs.acctId, accountId ? `#${accountId}` : 'not signed in');
    setText(panel.refs.acctAvg, accountStats && Number(accountStats.wpm) > 0
      ? String(wpmInt(accountStats.wpm)) : '—');
    setText(panel.refs.acctTarget, accountStats && Number(accountStats.targetWpm) > 0
      ? String(Math.round(Number(accountStats.targetWpm))) : '--');
    setText(panel.refs.acctTop, accountStats && Number(accountStats.bestWpm) > 0
      ? String(Math.round(Number(accountStats.bestWpm))) : '—');
    setText(panel.refs.acctAcc, accountStats && Number(accountStats.accuracy) > 0
      ? `${Math.round(Number(accountStats.accuracy))}%` : '—');
    setText(panel.refs.acctSource, accountStats && accountStats.source
      ? String(accountStats.source) : '—');
    setText(panel.refs.acctHistory, acctHistory);
    setText(panel.refs.acctRange, wpmText === '—' ? '—' : `${wpmText} wpm`);
    setText(panel.refs.acctHours, planHours);
    // The curve is shown as a deviation and as the already corrected target: the
    // session center does not move, what moves is what is typed at this hour.
    // Rounded to percent: the curve changes by tenths and `−0%` is noise.
    const curvePct = Math.round((1 - planCurve) * 100);
    setText(panel.refs.acctCurve, curvePct <= 0
      ? `none · ${raceWpm()} wpm`
      : `−${curvePct}% · ${raceWpm()} wpm`);
    setText(panel.refs.acctRead, acctRead);
    if (panel.refs.acctState) {
      setText(panel.refs.acctState, acctLabel);
      if (panel.refs.acctState.dataset.state !== acctState) {
        panel.refs.acctState.dataset.state = acctState;
      }
    }
    if (panel.refs.acctHistory) {
      panel.refs.acctHistory.title = lifetimeInfo && lifetimeInfo.rows
        ? `${lifetimeInfo.rows} monthly rows across ${lifetimeInfo.pages} API pages${lifetimeInfo.cached ? '; cached' : ''}${lifetimeInfo.stale ? '; using the last complete fallback' : ''}.`
        : 'The short profile has average and top; the monthly history adds the lifetime average.';
    }
    if (panel.refs.acctRead) {
      panel.refs.acctRead.title = at
        ? `Last full account read: ${new Date(at).toLocaleString()}.`
        : 'The account has not been read yet.';
    }
    if (panel.refs.acctRefresh) {
      const busy = Boolean(calibrating);
      if (panel.refs.acctRefresh.disabled !== busy) panel.refs.acctRefresh.disabled = busy;
      if (panel.refs.acctRefresh.getAttribute('aria-busy') !== String(busy)) {
        panel.refs.acctRefresh.setAttribute('aria-busy', String(busy));
      }
      panel.refs.acctRefresh.title = busy
        ? 'Reading the signed-in account now…'
        : 'Read the account again now: profile and full monthly history.';
    }

    // The Live view badge: the user sees where the target comes from without
    // opening TUNE. It shows the target, not the short average that may be sunk;
    // the tooltip explains both numbers and the recovery floor.
    if (panel.refs.paceSource) {
      const manualWpm = customWpm();
      const average = !manualWpm && accountStats && Number(accountStats.targetWpm) > 0
        ? Math.round(Number(accountStats.targetWpm)) : null;
      const top = accountStats && Number(accountStats.bestWpm) > 0
        ? Math.round(Number(accountStats.bestWpm)) : null;
      const label = manualWpm
        ? `manual · ${manualWpm} wpm${customAccuracy() ? ` · ${customAccuracy()}% acc` : ''}`
        : average
          ? `auto · ${average} target${top ? ` · ${top} top` : ''}`
          : calibratedRange
            ? `auto · ${calibratedRange.min}–${calibratedRange.max} wpm`
            : 'auto · reading account';
      setText(panel.refs.paceSource, label);
      const recent = accountStats && Number(accountStats.currentWpm) > 0
        ? Math.round(Number(accountStats.currentWpm)) : null;
      const lifetime = accountStats && Number(accountStats.lifetimeWpm) > 0
        ? Math.round(Number(accountStats.lifetimeWpm)) : null;
      const profileAverage = accountStats && Number(accountStats.wpm) > 0
        ? Math.round(Number(accountStats.wpm)) : null;
      const lifetimeInfo = accountStats && accountStats.lifetime;
      const provenance = lifetimeInfo && lifetimeInfo.rows
        ? ` ${lifetimeInfo.rows} month${lifetimeInfo.rows === 1 ? '' : 's'} across ${lifetimeInfo.pages} page${lifetimeInfo.pages === 1 ? '' : 's'}${lifetimeInfo.stale ? ' (cached fallback)' : ''}.`
        : '';
      const recovery = accountStats && accountStats.recovery;
      const source = manualWpm
        ? ' Custom WPM is active; clear it to return to automatic calibration.'
        : recovery && recovery.floor && average && profileAverage && average > profileAverage
          ? ` The short profile average is ${profileAverage} WPM, but the ${top} WPM top sets a ${average} WPM recovery floor.${provenance}`
          : lifetime && recent && lifetime > recent
            ? ` The target is anchored to the lifetime monthly average${recent ? ` (${lifetime} WPM); the short profile window is ${recent} WPM` : ''}.${provenance}`
            : provenance;
      panel.refs.paceSource.title = `Pace target ${wpmText} WPM${top ? `; account top ${top} WPM` : ''}. Automatic calibration only raises the target; a short average cannot lower it. Use custom WPM or custom accuracy in TUNE to override it.${source}`;
    }

    // The LOG view card: when it was read and what range it left. It is painted
    // here because this is the only place that runs on calibration and on panel
    // creation; it does not depend on the tab being open.
    setText(panel.refs.calLogWhen, at ? new Date(at).toLocaleString() : 'never');
    setText(panel.refs.calLogWpm, calibratedRange ? `${wpmText} WPM` : '—');
    setText(panel.refs.calLogAcc, calibratedAccuracy ? accText : '—');

    if (panel.refs.calRow) {
      panel.refs.calRow.title = `Always automatic from the account average${at ? ` (read ${new Date(at).toLocaleString()})` : ' (not read yet)'}: ${wpmText} WPM / ${accText} accuracy. The lifetime monthly average is used when it is higher than the short profile window. Click: refresh the stats now.`;
    }

    paintAccuracyDelta();
  }

  /* --------------------------------------------------------------------------
   * Daily Challenge popup
   * ------------------------------------------------------------------------ */
  let challengeSelectorWarned = false;
  let challengeScanAt = 0;
  let challengeClosedAt = 0;

  // The popup has no stable public HTML: it is found by what it says (the word
  // "challenge" and the completed notice) and the usual button is clicked. A
  // selector set in TUNE wins and avoids the scan.
  // The top window does not share `session.typing` with the iframe: the
  // `__ntaFrame` contract says whether typing is live. It avoids scanning the
  // expensive DOM from both windows at once.
  function typerIsTyping() {
    if (session.typing) return true;
    try {
      const frame = window.__ntaFrame
        || (window.top !== window ? window.top.__ntaFrame : null);
      return Boolean(frame && Date.now() - frame.at < 5000
        && !frame.stopped && (frame.typing || frame.chars > 0));
    } catch {
      return false;
    }
  }

  function closeChallengePopup() {
    if (CONFIG.challenges.enabled === false) return false;
    if (!document.body) return false;
    // The popup appears when the race closes; during typing there is nothing to
    // close and scanning broad selectors only competes with the game.
    if (typerIsTyping()) return false;
    if (Date.now() - challengeClosedAt < CONFIG.challenges.cooldownMs) return false;
    // Without typing, one scan every 1.2 s is enough: the popup stays visible
    // for several seconds and does not change from one tick to the next.
    if (Date.now() - challengeScanAt < 1200) return false;
    challengeScanAt = Date.now();
    perfCounters.challengeScans += 1;

    const selector = String(CONFIG.challenges.selector || '').trim();
    let roots = [];
    if (selector) {
      try {
        roots = Array.from(document.querySelectorAll(selector));
      } catch {
        if (!challengeSelectorWarned) {
          challengeSelectorWarned = true;
          log(`Challenge selector "${selector}" is not valid CSS; using text detection instead.`);
        }
      }
    }
    if (!roots.length) {
      roots = Array.from(document.querySelectorAll(
        '[class*="challenge" i], [id*="challenge" i], [role="dialog"], .modal, .popup, .race-results'
      ));
    }

    for (const root of roots) {
      if (!root || !root.getBoundingClientRect) continue;
      if (root.closest && root.closest('.events--rewards, .takeoverTemp')) continue;
      const box = root.getBoundingClientRect();
      if (box.width < 40 || box.height < 20) continue;

      const text = (root.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!/challenge/i.test(text)) continue;
      if (!/(complete|completed|claim|collect|reward|earned|finished)/i.test(text)) continue;
      // A DQ or session modal can contain "challenge" in secondary text;
      // closing it before clearDqModal sees it would be worse than leaving the
      // popup open one more beat.
      if (/(disqualif|logout warning|session will expire|currently in a race)/i.test(text)) continue;

      // The site's Daily Challenge Progress card draws its button as a
      // `div.btn` (`.daily-challenge-completed-notification--cta`), not a
      // `<button>`, so the shared helper scans `.btn` and the CTA class too.
      const pick = challengePopupButton(root);
      if (!pick) continue;

      challengeClosedAt = Date.now();
      log(pick.claim
        ? `Daily Challenge popup: claiming the reward (${pick.label}).`
        : `Daily Challenge popup: closing it (${pick.label}).`);
      const delay = randInt(CONFIG.challenges.clickDelayMs[0], CONFIG.challenges.clickDelayMs[1]);
      // With the tab hidden setTimeout is clamped; the background clock follows
      // the real human delay.
      preciseSleep(delay).then(() => {
        try { pick.candidate.click(); } catch { /* popup repaints */ }
      });
      return true;
    }
    return false;
  }

  let siteNoticeScanAt = 0;
  let siteNoticeClosedAt = 0;

  // The queue writes `ntQueue:armedAt` while it is armed. The Friends Race
  // card is opened by hand from the garage, so it is closed only while the
  // queue is armed; a stopped bot leaves it for the user.
  function queueArmedNow() {
    try {
      const raw = sessionStorage.getItem('ntQueue:armedAt');
      const at = raw === null ? 0 : JSON.parse(raw);
      return Number(at) > 0 && Date.now() - Number(at) < CONFIG.queue.armedTtlMs;
    } catch {
      return false;
    }
  }

  window.__ntaDebug = window.__ntaDebug || {};
  window.__ntaDebug.siteNotice = () => closeSiteNotice();

  // Site notice cards: league update, season and event announcements, season
  // ending, feature unlocked, Daily Challenges, Friends Race and sale cards.
  // They cover the page; the script presses their own close control and never
  // a button that goes to the shop, the event, the leagues page or a friends
  // race.
  function closeSiteNotice() {
    const cfg = CONFIG.sitePopups || {};
    if (cfg.close === false) return false;
    if (!document.body) return false;
    if (typerIsTyping()) return false;
    const now = Date.now();
    if (now - siteNoticeClosedAt < (Number(cfg.cooldownMs) || 1200)) return false;
    if (now - siteNoticeScanAt < (Number(cfg.scanMs) || 700)) return false;
    siteNoticeScanAt = now;
    for (const root of Array.from(document.querySelectorAll('.modal.is-active'))) {
      if (!root || !isVisible(root)) continue;
      if (root.classList && root.classList.contains('is-preload')) continue;
      if (root.closest && root.closest('.events--rewards, .takeoverTemp')) continue;
      const pick = siteNoticePick(root);
      if (!pick) continue;
      if (pick.kind === 'friends-race' && !queueArmedNow()) continue;
      const delayRange = Array.isArray(cfg.delayMs) ? cfg.delayMs : [350, 900];
      const delay = randInt(Number(delayRange[0]) || 350, Number(delayRange[1]) || 900);
      siteNoticeClosedAt = now;
      log(`Site card: closing it (${pick.label}).`);
      preciseSleep(delay).then(() => {
        try { pick.button.click(); } catch { /* card repaints */ }
      });
      return true;
    }
    return false;
  }

  let rewardScanAt = 0;
  let rewardClosedAt = 0;

  // Season, event, achievement and perk reward popup: the site opens a
  // fullscreen card after a race with a "Next Reward" button for each reward
  // and a "Close" button on the last one. The script presses that primary
  // button so the popup does not block the next race. A legacy takeover popup
  // is closed with its own close control.
  function closeRewardPopup() {
    const cfg = CONFIG.rewards || {};
    if (cfg.popup === false) return false;
    if (!document.body) return false;
    if (typerIsTyping()) return false;
    const now = Date.now();
    if (now - rewardClosedAt < (Number(cfg.popupCooldownMs) || 1200)) return false;
    if (now - rewardScanAt < (Number(cfg.popupScanMs) || 1000)) return false;
    rewardScanAt = now;
    perfCounters.rewardScans += 1;
    const delayRange = Array.isArray(cfg.popupDelayMs) ? cfg.popupDelayMs : [500, 1300];
    const delay = randInt(Number(delayRange[0]) || 500, Number(delayRange[1]) || 1300);

    for (const node of Array.from(document.querySelectorAll('.events--rewards.is-visible'))) {
      if (!isVisible(node)) continue;
      const pick = rewardPopupButton(node);
      if (!pick) continue;
      rewardClosedAt = now;
      log(pick.kind === 'close'
        ? `Reward popup: closing it (${pick.label}).`
        : `Reward popup: pressing "${pick.label}".`);
      preciseSleep(delay).then(() => {
        try { pick.button.click(); } catch { /* popup repaints */ }
      });
      return true;
    }

    for (const node of Array.from(document.querySelectorAll('.takeoverTemp'))) {
      if (!isVisible(node)) continue;
      const button = takeoverCloseButton(node);
      if (!button) continue;
      rewardClosedAt = now;
      log('Reward popup: closing the takeover card.');
      preciseSleep(delay).then(() => {
        try { button.click(); } catch { /* popup repaints */ }
      });
      return true;
    }
    return false;
  }

  let achRewardScanAt = 0;
  let achRewardClosedAt = 0;

  // Achievement claim reward card: after a Claim Prize Now! the site opens a
  // transparent modal with a Close button and, for a car, title, sticker or
  // trail reward, an Equip button or link. The modal has no X, so the script
  // presses Close with a human pause and never Equip; the card returns to the
  // achievements list so the next reward can be claimed or the bot can go back
  // to racing.
  function closeAchievementReward() {
    if (CONFIG.achievements && CONFIG.achievements.enabled === false) return false;
    if (!document.body) return false;
    if (typerIsTyping()) return false;
    const now = Date.now();
    if (now - achRewardClosedAt < 1200) return false;
    if (now - achRewardScanAt < 700) return false;
    achRewardScanAt = now;
    for (const root of Array.from(document.querySelectorAll('.modal.is-active'))) {
      if (!root || !isVisible(root)) continue;
      if (root.classList && root.classList.contains('is-preload')) continue;
      if (root.closest && root.closest('.events--rewards, .takeoverTemp')) continue;
      const pick = achievementRewardPick(root);
      if (!pick) continue;
      const delay = randInt(350, 900);
      achRewardClosedAt = now;
      log(`Achievement reward: closing it (${pick.label}).`);
      preciseSleep(delay).then(() => {
        try { pick.button.click(); } catch { /* modal repaints */ }
      });
      return true;
    }
    return false;
  }

  function paintChallenges() {
    if (!panel.refs || !panel.refs.ch) return;

    const on = CONFIG.challenges.enabled !== false;
    setText(panel.refs.ch, on ? (CONFIG.challenges.selector ? 'on · sel' : 'on') : 'off');

    if (panel.refs.chRow) {
      const title = on
        ? `Daily Challenge popups are claimed/closed automatically${CONFIG.challenges.selector ? ` (selector: ${CONFIG.challenges.selector})` : ' (detected by text)'}. Click: turn off. Shift+click: set a CSS selector`
        : 'Daily Challenge popups are left alone. Click: claim and close them automatically. Shift+click: set a CSS selector';
      if (panel.refs.chRow.title !== title) panel.refs.chRow.title = title;
    }
  }

  // The header chip: it still says LEGIT (there is no other pace) and now
  // carries the active profile behind it. It is also painted when the panel is
  // created.
  function paintPace() {
    if (!panel.refs || !panel.refs.pace) return;

    const tier = calibratedRange;
    setText(panel.refs.pace, `LEGIT · ${paceProfile}`);
    const paceTitle = tier
      ? `Pace profile: ${paceProfile} (target ${tier.min}-${tier.max} WPM, hard ceiling ${CONFIG.wpm.hardCap}). Click to change; all three keep the human cadence.`
      : `Pace profile: ${paceProfile} (no band: the account is not read; hard ceiling ${CONFIG.wpm.hardCap}). Click to change; all three keep the human cadence.`;
    if (panel.refs.pace.title !== paceTitle) panel.refs.pace.title = paceTitle;
    if (panel.root && panel.root.dataset.paceProfile !== paceProfile) panel.root.dataset.paceProfile = paceProfile;

    paintCalibration();
    paintChallenges();
  }

