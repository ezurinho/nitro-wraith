
  /* ==========================================================================
   * 1. CONFIGURATION
   * ========================================================================== */
  const CONFIG = {
    // No account read means no range and no target. The script waits for the
    // signed-in account instead of starting from a fixed 104-117 band that
    // would expose a 30 WPM account.
    //
    // hardCap is a safety stop, not a target: the planner never plans above it,
    // the live governor slows a race down if its running average reaches it,
    // and the guard aborts if the game's own HUD goes past it. An account read
    // replaces it with a ceiling derived from that account's top.
    wpm: { min: 0, max: 0, hardCap: 120 },
    // Reward floor is 96%: the game pays no accuracy bonus from 0 to 95%. The
    // band itself is derived from the account average and its last races.
    accuracy: { min: 93, max: 100 },
    sessions: 10,

    // Auto-calibration of the balanced profile against the account's real
    // average (GET /api/v2/stats/summary + persist:nt from the first boot). It
    // is not a new mode: it moves the range center and width so a 30 WPM
    // account does not start at 104. The target comes from the account's best
    // WPM (85%); its average only acts as a floor.
    calibration: {
      auto: true,
      refreshMs: 300000,     // 5 min: fallback for a session without races
      everyRaces: 1,         // plus a new read when each race closes
      halfWidth: 6,          // maximum range width; at 43 WPM it gives 37-49
      minWpm: 15,            // beginner accounts are valid too
      timeoutMs: 8000,
      // A manual override wins over the average. 0 = automatic.
      customWpm: 0,
      customAccuracy: 0,
      // The target is a point between the account average and top, not the
      // average itself. `topShare` is the fast-account anchor and `gapShare`
      // keeps low-headroom accounts from being aimed too close to their own
      // average. 130/230 -> 196; 45/62 -> 57.
      topShare: 0.85,          // 85% of the account's best WPM
      gapShare: 0.65,          // or 65% of the gap from average to top, whichever is higher
      // The top only wins when the account itself shows headroom: if its best
      // race is within 15% of its average, it already types there and there is
      // nothing to recover. It compares the account with itself, not a fixed
      // number: it works the same for a 30 and a 200 account. A top below
      // 30 WPM is discarded: that is a three-word race, not a capability.
      topHeadroomRatio: 1.15,
      topFloorWpm: 30,
      // Hard ceiling: 97% of the top, never above the account's own mark. Not
      // below the historical ceiling (120) and not above the maximum.
      ceilingMin: 120,          // safety floor for the ceiling, never a target
      ceilingMax: 300,
      // One calibration cannot more than double the saved center: a 25% step
      // per read (race close or the 5-minute fallback) took an account from 104
      // to 196 in three reads instead of one 230 WPM race. The race ramp below
      // is what keeps the actual typing smooth while the target is established.
      maxStepRatio: 1.25,
      // The first races of a session climb from the account average to the
      // target. Five races is long enough to avoid a step and short enough that
      // a normal session spends most of its races at the target.
      rampRaces: 5,
      // If the average sank but the top is still high, the target does not stay
      // at the sunk average: a recovery floor proportional to the top is used.
      // It can never jump more than 25% above the current average: a 50 WPM
      // account does not start at 110 just because its top is high. The ratchet
      // still stops a short streak from lowering the target.
      recoveryTopRatio: 0.48,
      recoveryTopMin: 80,
      recoveryTopCap: 110,
      recoveryTopJumpRatio: 1.25,
    },

    // Daily Challenge completed popup: if nobody closes it, it stays over the
    // garage and blocks the next race. It is found by text because the game's
    // classes change; a custom selector wins when one is set.
    challenges: {
      enabled: true,
      selector: '',          // popup CSS; empty = text detection
      cooldownMs: 6000,
      clickDelayMs: [250, 900],
      // A pending challenge that asks for races or wins without nitro turns
      // auto nitro off until it completes. A pending "use nitro" challenge
      // goes first, because only nitro moves it forward.
      nitroRest: true,
      // A pending challenge that asks for races with 96%+ or 98%+ accuracy
      // raises the race accuracy goal to that floor until it completes.
      accuracyAssist: true,
      // A pending challenge that asks for wins or top-3 finishes moves the
      // race target to the account ceiling until it completes.
      winAssist: true,
      // A pending session-races challenge raises the session race limit to
      // its goal so the session does not close before the challenge is done.
      sessionAssist: true,
    },

    // Season, event and achievement reward popup: after a race the site can
    // open a fullscreen card with a "Next Reward" button for each reward and a
    // "Close" button on the last one. The script presses that primary button
    // so the popup does not block the next race. A legacy takeover popup is
    // closed with its own close control.
    rewards: {
      popup: true,
      popupDelayMs: [500, 1300],   // human pause before pressing the button
      popupCooldownMs: 1200,       // gap between two presses (Next Reward -> Close)
      popupScanMs: 1000,           // scan throttle
    },

    // Cash gifts from friends: the garage or profile shows a "You've Got Cash"
    // card with a "Claim Your Gift" button. The script presses that button so
    // the card does not cover the garage. While racing there is no card, so the
    // same endpoint the site calls on the profile is used instead. Turn the
    // card claim off with claim: false, and the racing API with apiFallback: false.
    gifts: {
      claim: true,
      apiFallback: true,
      apiCheckMs: 300000,       // no gift: look again in 5 min
      apiRetryMs: 120000,       // failed request: try again in 2 min
      apiTimeoutMs: 10000,
    },

    // Site notice cards: league update, season and event announcements,
    // season ending, feature unlocked and sale cards. They cover the garage
    // and some have a button that goes to the shop, the event or the leagues
    // page. The script presses the card's own close control and never one of
    // those buttons. Turn it off with close: false.
    sitePopups: {
      close: true,
      cooldownMs: 1200,
      scanMs: 700,
      delayMs: [350, 900],
    },

    // Weekly league tracker: reads the league activity from the site API and
    // keeps a small snapshot for the panel and the garage. The read is
    // throttled; a failed read keeps the last snapshot and retries later.
    league: {
      refreshMs: 300000,
      retryMs: 120000,
      timeoutMs: 8000,
    },
    historySize: 50,           // races kept; panel shows last 10, CSV/JSON export all
    historyDayGoal: 20,        // races per day shown as a progress bar in the Last 7 days card (1-200)
    tandaLogSize: 12,          // closed sessions kept in the log (Alt+H)

    // Estimate of what is left in the session (panel `limit` row): it relies on
    // the measured cycles - from one race start to the next - and the break
    // cadence. It is an estimate, not a promise, which is why it is marked
    // with "≈".
    eta: {
      maxCycleMs: 300000,      // a longer cycle (with a break inside) does not enter the average
      fallbackCycleMs: 48000,  // no measured cycles: average race at this pace + the breather
    },
    sessionResumeMs: 1800000,  // if the iframe reloads, the session stays alive for 30 min
    // Daily race goal (0 = off): the day's measured races against the target.
    // A DQ does not count and the day resets at midnight.
    goals: {
      racesPerDay: 0,
    },
    raceLimit: 0,              // race cap per session (0 = free; changed from the panel)
    timeLimit: 0,              // minute cap per session (0 = free; 15/30/60/120 from the panel)
    xpLimit: 0,                // XP cap per session (0 = free; 5k/10k/25k/50k from the panel)

    // Auto nitro: once per race, Enter skips a word that fits and leaves enough
    // lesson to pay back the gifted time. The strategy decides which one.
    useNitro: true,
    nitroStrategy: 'longest',   // longest | first | last; changed in TUNE

    // System notifications (Notification API). Off by default: permission is
    // requested from TUNE and used for DQ, blocks, the AFK interlock, limit
    // stops, completed challenges and the moments that need a person (CAPTCHA,
    // sign-in, banned account, stalled queue).
    notifications: { enabled: false },

    // Breaks: nobody chains two hundred races without leaving the keyboard. Every
    // N races the bot waits before pressing "Race Again", and now and then the
    // break is long. This only works because the queue in the top window keeps its
    // hands off "Race Again" while the typer is alive.
    breaks: {
      enabled: true,
      // More races and shorter breaks: the queue chains long sessions and the
      // human gap stays a breather, not a pause of minutes. The delay between
      // races (CONFIG.queue.continueDelayMs) is untouched: it is what keeps the
      // pace human.
      afterRaces: [18, 30],       // how many races between breaks (drawn)
      shortMs: [8000, 24000],    // normal break: 8-24 s
      longMs: [45000, 120000],   // long break: 45-120 s
      longChance: 0.05,
      // Active micro breaks from the 2026 IJERPH crossover trial: two 1 min
      // breaks at 20 and 41 min of the run. They only need breaks.enabled.
      microAtMin: [20, 41],
      microMs: 60000,
    },

    // Queue and navigation. This lives in the TOP window, not in the race frame.
    queue: {
      enabled: true,
      // By default it only runs with the tab visible: Chrome can freeze a hidden
      // tab and a frozen race ends in a DQ. It can be enabled in TUNE if you
      // accept that risk.
      backgroundFarm: false,
      // AFK turns this on in the same click: a nearly inaudible audio signal
      // keeps the document awake and the click is the gesture the browser
      // requires for audio. It does not replace the Worker clock or guarantee
      // the browser will not freeze the tab.
      keepAlive: false,
      // On by default: AFK only opens hidden races when the keep-alive is
      // really running. It is the seatbelt that avoids opening races blind when
      // audio was suspended or blocked; without hidden races there is no freeze
      // DQ. It can be turned off in TUNE if you prefer to risk the account.
      afkRequireKeepAlive: true,
      // A DQ right after a freeze is usually a race that lost its keys. With
      // this on, that correlation turns AFK off instead of repeating the same
      // experiment with the account.
      afkFreezeGuard: true,
      tickMs: 1000,
      continueDelayMs: [2400, 5200],  // breather before pressing Continue/Race Again (drawn)
      continueLongChance: 0.12,       // and now and then a longer pause
      continueLongMs: [6000, 12000],
      raceNowDelayMs: [2600, 7000],   // garage -> "Race Now": human delay
      raceNowCancelHoldMs: 30000,     // cancelled from the panel: how long before offering it again
      stopHoldMs: 600000,             // after a deliberate stop (cap/Esc) the garage does not start by itself
      raceNowCooldownMs: 12000,       // do not repeat "Race Now" if the view does not change
      raceNowBounceMax: 3,            // "Race Now" returned to the garage with no race: stop pressing
      raceNowBounceResetMs: 600000,   // an old bounce (10 min) no longer counts: it may have been the server
      // The game's own notice when its files fail to load ("Problem Loading
      // Game Files / A required game file failed to load"): it brings its "Go To
      // Your Garage" button. That exit is used, but with a cap: if the CDN is
      // down, garage -> Race Now -> error is a loop and fixes nothing.
      assetErrorMax: 4,
      assetErrorResetMs: 1800000,   // 30 min
      // Race server connection notice: it is treated as current while the
      // watcher still sees it (it refreshes every second).
      connectionFreshMs: 30000,
      sessionKickDelayMs: [700, 2200],// session notice: breather before pressing it
      sessionKickCooldownMs: 15000,   // shared cooldown for the notice click
      autoRelogin: true,              // session down: sign in alone with the remembered SSO
      sso: 'classlink',               // one-click provider: google, classlink or clever
      reloginDelayMs: [3500, 11000],  // human breather before pressing the SSO
      loginHumanHoldMs: 90000,        // after touching login, you get time to finish without rush
      loginNoButtonMs: 15000,         // no SSO button: reload to unstick it
      loginReloadDelayMs: [1500, 3500], // breather before reloading a stuck login
      loginReloadMax: 3,              // login reloads per window
      loginReloadWindowMs: 1800000,   // 30 min: after the window, try again
      sessionRefreshBeforeMs: 150000, // renew the token before it expires (never with a live race)
      reloginCooldownMs: 20000,       // gap between re-login attempts
      reloginMaxAttempts: 3,          // after N attempts, leave it to the human
      reloginWindowMs: 600000,        // window in which a pending re-login counts
      reloginResumeMs: 86400000,      // a late manual login still rearms the queue (24 h)
      loginRetryMs: 1800000,          // no SSO after spending reloads: unattended retry (30 min)
      actionCooldownMs: 3000,   // minimum gap between identical presses
      captchaCooldownMs: 30000,
    // A CAPTCHA attempt counter older than this no longer describes anything:
    // it may have stayed maxed because validation navigated before the queue
    // saw it, and then the next CAPTCHA never took you to /race.
    captchaAttemptsResetMs: 1800000,   // 30 min // anti-loop if the CAPTCHA is still unsolved
      captchaMaxRedirects: 5,   // after N attempts the CAPTCHA is left to the human
      navWatchdogMs: 8000,      // if navigation does not happen, the loop resumes
      idleToGarageMs: 180000,   // /race with no live race: return to the garage
      armedTtlMs: 600000,       // no live typer seen: do not open races
      // Site-side block ("too many disqualifications"): the queue backs off for a
      // long while and then checks by itself instead of waiting for a keypress.
      blockedRetryMs: 900000,
      // DQ modal: a person reads the message before clicking. Randomised, so the
      // same instant press never repeats.
      dqModalDelayMs: [3200, 9000],
      // Anti-stuck watchdog: armed, no live race, no break pending and nothing
      // pressed for this long means something the script does not understand is
      // on screen (an unknown modal, a dead frame, a spinner). A person would
      // reload the page; the bot does the same, at most reloadMax times inside
      // reloadWindowMs so it can never turn into a reload loop.
      stuckMs: 240000,
      reloadMax: 3,
      reloadWindowMs: 900000,
    },

    // Daily Mystery Box (the free reward in the garage). The site hands out one
    // box roughly every 21 hours and it is claimed with its own button; if the
    // box is ready while the bot is busy racing, the same API the site calls is
    // used instead (GET /api/v2/rewards/daily, with the session token when the
    // site has stored one and the session cookie otherwise).
    mysteryBox: {
      enabled: true,
      delayMs: [900, 2600],        // pause before pressing "Claim Now!"
      closeDelayMs: [2400, 4600],  // pause before closing the reward modal
      readyCheckMs: 600000,        // box not ready yet: look again in 10 min
      retryAfterMs: 75600000,      // 21 h, the site's own cooldown between boxes
      retryAfterErrorMs: 1800000,  // a failed claim: try again in 30 min
      minGapMs: 45000,             // never attempt twice within 45 s
      claimSettleMs: 300000,       // a card that outlives a claim is not a new box
      apiFallback: true,           // claim through the API while racing
      requireArmed: false,         // true = only claim with the queue armed
    },

    // Achievements rewards (round 76): the /achievements page lists the earned
    // achievements with a Claim button while their reward is still unclaimed.
    // The script claims them one at a time with a human pause between two
    // claims, through the site's own button first and the claim API
    // (GET /api/achievements/claim/id/<id>, v2 path first) when the page shows
    // no list. A 429 stops the run with a backoff; a CAPTCHA stops everything.
    achievements: {
      enabled: true,
      gapMs: [2500, 6500],         // pause before a claim (a human does not press twice in a row)
      minGapMs: 2000,              // floor: a configured 0 cannot turn the loop into a burst
      maxPerRun: 5,                // claims per visit before the next look
      maxPerRunPauseMs: 120000,    // pause after maxPerRun claims in one visit
      lookAgainMs: 600000,         // nothing to claim: look again in 10 min
      retryAfterMs: 1800000,       // a failed claim: try again in 30 min
      rateLimitMs: 900000,         // 429: back off 15 min before the next claim
      scanPath: '/achievements',   // where the achieving page lives; the header link is followed too
      autoVisit: true,             // full auto: between races the bot opens /achievements itself when a look is due
      autoEveryMs: 600000,         // full auto look interval while nothing was ready (10 min)
      autoReturnDelayMs: 1800,     // pause on /achievements before going back to racing
      autoSweep: true,             // full auto: after one category has nothing left, walk the other category tabs too
      autoSweepMax: 12,            // most category pages one visit may open
    },

    // Safety guard: the two failures that once pushed the game's counter to 6696
    // WPM. Two copies of the script were injected into the same tab, both were
    // sending keys at the same time and the account ended up banned for 24 h for
    // "Botting". Now the bot aborts the race and stops in both cases instead of
    // chaining races with statistics that scream.
    guard: {
      enabled: true,
      // Tripwire: the hard ceiling itself. It follows CONFIG.wpm.hardCap, which
      // is derived from the account's own top speed (see ceilingFor), so a
      // 230 WPM account is not treated as a runaway. The planner stops at
      // paceCap(), the governor keeps the running average under hardCap, so this
      // number only gets reached when something is genuinely broken (a race the
      // script is not driving, a duplicate copy, a runaway counter). If the game's
      // own HUD reports more than this for a few samples, the bot aborts and
      // stops. paceCap() plans at hardCap - 2 on purpose: the 2 WPM margin keeps
      // the game's own rounding from ever touching this tripwire.
      maxWpmLegit: 120,
      // A value 1.5x above the tripwire stops the race dead, no samples needed.
      absurdFactor: 1.5,
      // 1 s samples that must all sit above the tripwire to stop: the game's HUD
      // rounds and lags, so a single reading is not enough.
      samples: 3,
      // Instance heartbeat: a copy that has not refreshed within this window is
      // considered dead (reloading the race frame does not count as a duplicate).
      instanceStaleMs: 8000,
      // Cross-tab lease: the tab that owns this key is the only one allowed to
      // type, send stickers or start/claim things. It is refreshed every panel
      // beat; without a beat for this long, another tab may take over.
      tabLeaseStaleMs: 15000,
      // Publisher alternations (A, B, A, B... with no reload in between) before
      // assuming two typers are alive in the same tab. A reload never alternates.
      typerFlips: 5,
      // Duplicates are no longer a stop: the window elects one instance and the
      // rest stay silent (they type nothing and click nothing) until the elected
      // one is gone. A stand-down order expires by itself after standbyHoldMs.
      standbyHoldMs: 4000,
    // If a live race has not advanced for this long and this copy is on
    // standby, the turn is recovered: waiting for a copy that does not write is
    // a DQ for inactivity.
    standbyRescueMs: 4000,
      // Impossible reading: finish the race in progress (abandoning it would be a
      // DQ) and then step away for a long, human break. The bot always comes back
      // on its own - it never parks itself waiting for a key.
      cooldownMs: [60000, 180000],
    },

    // A sticker in every race. The user asked for it explicitly; one send per
    // race is kept, with a retry if the chat is not mounted yet. The
    // racesWithSticker challenge no longer needs a boost.
    stickers: {
      enabled: true,
      autoSticker: false, // send one before GO, never during the race
      autoStickerChoice: 1, // key 1..8 in the sticker bar
      chance: 100,       // % of races in which one is sent
      challengeBoost: true, // racesWithSticker challenge pending: 100%
      choice: 0,         // 0 = random; 1..n = that sticker from the list
      delayMs: [3200, 4600],  // wait until the chat is ready
    },

    // LEGIT pace: every value here describes a person typing.
    humanize: {
      // Shape of the log-logistic (beta > 2): larger beta = tighter spread.
      // beta 8.6 leaves a CV of ~0.215, the same tail sigma 0.22 gave under
      // log-normal, with the fit the literature reports as better for free typing
      // intervals (Gonzalez et al. 2021).
      shape: 8.6,
      // Per-word and per-punctuation model: this is what keeps the cadence from
      // being uniform. Length: +2.9-3.1% interval per extra letter in Pinet et al.
      // 2022 (the effect shrinks for proficient typists; here it lands at ~1.5%).
      // Position: a word's first key costs more (word-initiation latency, Baus et
      // al. 2013) and intervals shorten as the word advances: Pinet 2022 measures
      // a slope of ~-0.043 per position in log-IKI, which is ~9% between the first
      // letter and the fourth. Same hand: +17-19% over alternating hands (Pinet
      // 2022); common bigrams a little faster.
      wordLengthPerLetter: 0.015,
      wordLengthClamp: [0.94, 1.08],
      wordStartFactors: [1.06, 1.02, 0.97],
      sameHandFactor: 1.12,
      alternateHandFactor: 0.97,
      commonBigramFactor: 0.97,
      // Letter repetition (the same key twice, 'll', 'ee') is faster than a
      // hand change: Dhakal et al. 2018 (CHI, 136 million keystrokes) measures
      // 176 ms mean IKI for repetition against 198 ms for hand alternation, a
      // ratio of ~0.89. Applied instead of the hand factors, not on top.
      repetitionFactor: 0.89,
      // Pauses at punctuation boundaries: in real writing word, comma and
      // sentence gaps scale ~330 / 721 / 1262 ms geometric means (Fuchs &
      // Krivokapic 2016). Here they are applied to the gap after the sign,
      // scaled down for copy typing.
      sentencePauseMs: [180, 420],
      commaPauseMs: [120, 300],
      wordPauseChance: 0.05,     // short pause at the start of a word
      wordPauseMs: [90, 260],
      hesitationChance: 0.01,    // 1% per word: a "thinking" pause (>500 ms) every ~550 characters
      hesitationMs: [520, 1200],
      correctionMs: [150, 240],  // mistake -> retry (measured: 164-182 ms)
      // Word, hesitation and punctuation pauses. Off gives a flat cadence with
      // the same target: the pacer subtracts their average from the typing
      // budget either way, so only the texture of the rhythm changes.
      pauses: true,
      // Pace after a disqualification or a guard gap: 6% slower for a couple of
      // races. Inside normal human variation and leaves more margin under the
      // ceiling.
      carefulFactor: 1.06,
      // Fatigue: intervals grow slowly with time on task (+2% per hour, +6% cap).
      // In real office typing the interval rises ~11.6 ms over two hours (~4% on
      // ~300 ms), more so in the afternoon (de Jong et al. 2020). Here it is a
      // gentle drift that resets whenever a new session starts.
      fatiguePerHour: 0.02,
      fatigueMax: 1.06,
    },

    pollMs: 300,
    probeMs: 280,
    maxWaitStartMs: 180000,
    startLagMaxMs: 800,    // cap on the start-line correction when the clock opens
    idleLimit: 40,
    stallLimit: 15,        // correct keys in a row without progress => possible lock
    keyUpdateGraceMs: 120,
    stallGraceMs: 6000,    // how long to keep trying without progress
    stallGiveUpMs: 30000,  // no progress and no DQ: stop the bot, do not abandon a live race

    // Inactivity disqualification: the server kicks you out if you stop sending
    // keys inside a race (~12 s). Pausing mid-race is therefore a guaranteed loss,
    // so the pause cuts itself at dqGuardMs. Two DQ in a row stop the bot: at five
    // Nitro Type blocks the account for a while.
    dqGuardMs: 6000,
    // Safety net if the loop stops sending keys with a live race (another tab's
    // lock, a pause or an unexpected wait). The server disqualifies after ~12 s
    // without characters; at 7 s a correct key is sent and it looks again. It
    // does not replace the loop: it only wakes it up.
    inactivityRescueMs: 7000,
    inactivityNudgeMs: 7000,
    // A CAPTCHA mid-race blocks the keys and is what the loop confused with
    // "the race stopped accepting input". It is not abandoned: it waits for you
    // to solve it, with a cap so it does not just sit there.
    captchaHoldMs: 150000,
    dqStreakLimit: 2,      // from here, a long gap (a short breather is not enough)
    dqStopStreak: 4,       // the fourth stops it: the fifth is the site block
    // Streak of DQ: five in a row make the site block the account, so the pause
    // grows with the streak and the fourth stops the bot instead of gambling the
    // fifth. Only a clean race resets the streak.
    dqBreakMs: [180000, 360000],    // 3-6 min
    dqBreak3Ms: [600000, 900000],   // 10-15 min
    dqFreshMs: 2500,       // how long a modal sighting counts (the watcher looks every 1 s)
    remountGraceMs: 2500,  // margin for React to remount the component
    // Delay before pressing "Race Again". It used to be a fixed 2.2 s on every
    // race: ten races with the exact same pause is as odd a signature as typing
    // with no pauses at all. It is drawn now, and once in a while a long pause
    // lands (looking at the result, getting a drink...).
    nextRaceDelayMs: [1700, 4200],
    nextRaceLongChance: 0.12,
    nextRaceLongMs: [5000, 9500],
    nextRaceTimeoutMs: 3000,
    nextRaceRetryMs: 5000,   // second try before reloading (the results screen is sometimes slow)
    idleNudgeMs: 25000,    // no race on screen: nudge "Race Now"

  };

  const VERSION = '8.72.0';

  // Release channel: the stable build installs and updates from the
  // repository's latest release (assets attached by the workflow); the Gist is
  // kept as a mirror. The canary is generated separately with tools/canary.js
  // and only that artifact changes CHANNEL, its version and its URLs.
  const CHANNEL = 'stable';
  const UPDATE_CANARY_URL = 'https://github.com/ezurinho/nitro-wraith/releases/download/canary/nitro-wraith.user.js';
  const UPDATE_STABLE_URL = 'https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js';

  // Version notice: the latest release meta is the normal path. If its CDN
  // fails, the Gist meta is still public (even if the Gist is secret) and works
  // as a fallback. It is checked every 5 min and when the tab returns; a
  // network failure does not erase a previous notice or block the race.
  const UPDATE_META_URL = 'https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.meta.js';
  // The release API answers with Access-Control-Allow-Origin: *, so a page on
  // nitrotype.com can read it. GitHub release-asset URLs and the Gist mirror
  // do not send that header (the Gist is also stale), which is why the old
  // check never saw a newer release from the browser.
  const UPDATE_API_URL = 'https://api.github.com/repos/ezurinho/nitro-wraith/releases/latest';
  // raw.githubusercontent.com sends CORS * and main carries the latest meta.
  const UPDATE_RAW_META_URL = 'https://raw.githubusercontent.com/ezurinho/nitro-wraith/main/nitro-wraith.meta.js';
  const UPDATE_RAW_DOWNLOAD_URL = 'https://raw.githubusercontent.com/ezurinho/nitro-wraith/main/nitro-wraith.user.js';
  const UPDATE_GIST_META_URL = 'https://gist.githubusercontent.com/ezurinho/88f8b25546f8bb0ea588291bab8ffa58/raw/nitro-wraith.meta.js';
  const UPDATE_DOWNLOAD_URL = 'https://github.com/ezurinho/nitro-wraith/releases/latest/download/nitro-wraith.user.js';
  const UPDATE_GIST_DOWNLOAD_URL = 'https://gist.githubusercontent.com/ezurinho/88f8b25546f8bb0ea588291bab8ffa58/raw/nitro-wraith.user.js';
  const UPDATE_PAGE_URL = 'https://github.com/ezurinho/nitro-wraith/releases/latest';
  const UPDATE_RELEASES_URL = 'https://github.com/ezurinho/nitro-wraith/releases';
  const UPDATE_KEY = 'nta:update';
  const UPDATE_RECHECK_MS = 5 * 60000;
  const UPDATE_RETRY_MS = 5 * 60000;
  const UPDATE_FETCH_TIMEOUT_MS = 8000;
  const UPDATE_VERIFY_TIMEOUT_MS = 20000;
  const UPDATE_MAX_BYTES = 5 * 1024 * 1024;
  const UPDATE_RAW_TAG_BASE = 'https://raw.githubusercontent.com/ezurinho/nitro-wraith';
  const UPDATE_RELEASE_TAG_BASE = 'https://github.com/ezurinho/nitro-wraith/releases/download';
  let updateChecking = false;
  // The garage panel lives in another lexical block; the button is saved here
  // so a check started from the race also updates it.
  let garageUpdateNode = null;
  let garageCompactUpdateNode = null;

  function versionNewer(candidate, current) {
    const a = String(candidate || '').split('.').map((part) => Number(part) || 0);
    const b = String(current || '').split('.').map((part) => Number(part) || 0);
    const size = Math.max(a.length, b.length);
    for (let i = 0; i < size; i += 1) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }

  // A SHA-256 digest from the GitHub release API looks like "sha256:<hex>".
  // A plain 64 hex string is accepted too. Anything else is not a digest.
  function parseAssetDigest(value) {
    const text = String(value || '').trim().toLowerCase();
    const match = text.match(/^(?:sha256:)?([0-9a-f]{64})$/);
    return match ? match[1] : '';
  }

  // One SHA256SUMS line for a file name: "<64 hex>  name" or "<64 hex> *name".
  function parseShaSums(text, name) {
    const wanted = String(name || '').trim();
    if (!wanted) return '';
    for (const raw of String(text || '').split(/\r?\n/)) {
      const match = raw.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
      if (!match) continue;
      const file = match[2].trim().replace(/^\*/, '');
      if (file === wanted) return match[1].toLowerCase();
    }
    return '';
  }

  // The version in a userscript file. The header and the constant must agree.
  function userscriptVersion(text) {
    const source = String(text || '');
    const header = (source.match(/^\/\/ @version\s+(\S+)/m) || [])[1] || '';
    const constant = (source.match(/const VERSION = '([^']+)';/) || [])[1] || '';
    if (!header) return '';
    if (constant && constant !== header) return '';
    return header;
  }

  // Read the release JSON: tag, body, asset digest, size and asset URLs.
  function releaseAssetMeta(release) {
    if (!release || typeof release !== 'object') return null;
    const version = String(release.tag_name || '').replace(/^v/, '');
    if (!/^\d+(?:\.\d+)+$/.test(version)) return null;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const find = (name) => assets.find((asset) => asset && asset.name === name) || null;
    const userAsset = find('nitro-wraith.user.js');
    const sumsAsset = find('SHA256SUMS.txt');
    return {
      version,
      body: typeof release.body === 'string' ? release.body : '',
      digest: parseAssetDigest(userAsset && userAsset.digest),
      size: Number(userAsset && userAsset.size) > 0 ? Number(userAsset.size) : 0,
      assetUrl: userAsset && typeof userAsset.browser_download_url === 'string' ? userAsset.browser_download_url : '',
      sumsDigest: parseAssetDigest(sumsAsset && sumsAsset.digest),
      sumsUrl: sumsAsset && typeof sumsAsset.browser_download_url === 'string' ? sumsAsset.browser_download_url : '',
    };
  }

  // The files to read for one update. The tag pins the bytes to the release.
  function updateVerifyPlan(info) {
    if (!info || !info.latest) return null;
    const target = String(info.latest);
    if (!versionNewer(target, VERSION)) return null;
    if (!/^\d+\.\d+\.\d+$/.test(target)) return null;
    return {
      target,
      rawUrl: `${UPDATE_RAW_TAG_BASE}/v${target}/nitro-wraith.user.js`,
      sumsUrl: `${UPDATE_RAW_TAG_BASE}/v${target}/SHA256SUMS.txt`,
      installUrl: `${UPDATE_RELEASE_TAG_BASE}/v${target}/nitro-wraith.user.js`,
      digest: parseAssetDigest(info.digest),
    };
  }

  function updateVerifyErrorText(reason) {
    switch (String(reason || '')) {
      case 'downgrade': return 'not newer';
      case 'unsupported': return 'not supported';
      case 'download-failed': return 'download failed';
      case 'checksum-missing': return 'checksum missing';
      case 'checksum-mismatch': return 'checksum mismatch';
      case 'version-mismatch': return 'version mismatch';
      case 'not-userscript': return 'bad file';
      case 'hash-failed': return 'sha256 unavailable';
      case 'no-update': return 'no update';
      default: return 'check failed';
    }
  }

  async function sha256Hex(text) {
    try {
      const subtle = typeof crypto !== 'undefined' && crypto ? crypto.subtle : null;
      if (!subtle || typeof subtle.digest !== 'function') return '';
      const bytes = new TextEncoder().encode(String(text || ''));
      const digest = await subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return '';
    }
  }

  // Small text GET with a timeout and a size cap. It never throws.
  async function fetchTextWithTimeout(url, timeoutMs, maxBytes) {
    if (typeof fetch !== 'function') return { ok: false, error: 'no fetch' };
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = 0;
    if (controller) timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller ? controller.signal : undefined,
      });
      if (!response || !response.ok) {
        return { ok: false, error: `HTTP ${Number(response && response.status) || 0}` };
      }
      const header = response.headers && typeof response.headers.get === 'function'
        ? Number(response.headers.get('content-length')) : 0;
      if (Number.isFinite(header) && header > maxBytes) return { ok: false, error: 'too large' };
      const text = await response.text();
      if (typeof text !== 'string') return { ok: false, error: 'bad body' };
      if (text.length > maxBytes) return { ok: false, error: 'too large' };
      return { ok: true, text };
    } catch (error) {
      const aborted = error && error.name === 'AbortError';
      return {
        ok: false,
        error: aborted ? 'timeout' : String(error && error.message ? error.message : error || 'network error').slice(0, 80),
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Pure check of one downloaded userscript. It fails closed on every bad case.
  function verifyUpdateText(input) {
    const target = String(input && input.target || '');
    const current = String(input && input.current || '');
    if (!versionNewer(target, current)) return { ok: false, reason: 'downgrade' };
    const text = String(input && input.userText || '');
    if (!text.startsWith('// ==UserScript==')) return { ok: false, reason: 'not-userscript' };
    const version = userscriptVersion(text);
    if (!version) return { ok: false, reason: 'version-mismatch' };
    if (version !== target) return { ok: false, reason: 'version-mismatch' };
    const expected = parseAssetDigest(input && input.expectedDigest);
    if (!expected) return { ok: false, reason: 'checksum-missing' };
    const actual = parseAssetDigest(input && input.actualDigest);
    if (!actual) return { ok: false, reason: 'hash-failed' };
    if (actual !== expected) return { ok: false, reason: 'checksum-mismatch' };
    return { ok: true, sha256: actual };
  }

  // Download the tag-pinned userscript, check its SHA-256 and its version, and
  // return the exact release asset URL to hand to the installer. Any missing
  // file, missing checksum or mismatch stops the update.
  async function verifyUpdateDownload(info, options = {}) {
    if (!info || !info.latest) return { ok: false, reason: 'no-update' };
    const target = String(info.latest);
    if (!versionNewer(target, VERSION)) return { ok: false, reason: 'downgrade' };
    const plan = updateVerifyPlan(info);
    if (!plan) return { ok: false, reason: 'unsupported' };
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : UPDATE_VERIFY_TIMEOUT_MS;
    const maxBytes = Number(options.maxBytes) > 0 ? Number(options.maxBytes) : UPDATE_MAX_BYTES;
    const user = await fetchTextWithTimeout(plan.rawUrl, timeoutMs, maxBytes);
    if (!user.ok) return { ok: false, reason: 'download-failed', detail: user.error };
    let expected = plan.digest;
    if (!expected) {
      const sums = await fetchTextWithTimeout(plan.sumsUrl, timeoutMs, maxBytes);
      if (!sums.ok) return { ok: false, reason: 'checksum-missing', detail: sums.error };
      expected = parseShaSums(sums.text, 'nitro-wraith.user.js');
    }
    if (!expected) return { ok: false, reason: 'checksum-missing' };
    const actual = await sha256Hex(user.text);
    const checked = verifyUpdateText({
      target,
      current: VERSION,
      expectedDigest: expected,
      actualDigest: actual,
      userText: user.text,
    });
    if (!checked.ok) return checked;
    return { ok: true, sha256: checked.sha256, url: plan.installUrl, version: target };
  }

  // What the next boot says about an install that was handed to the installer.
  function updateBootNote(saved, current, now) {
    const install = saved && saved.install;
    if (!install || !install.version) return { state: 'none' };
    const version = String(install.version);
    const at = Number(install.at) || 0;
    if (version === String(current)) return { state: 'installed', version };
    if (versionNewer(version, current) && at > 0 && Number(now) - at < 24 * 3600000) {
      return { state: 'pending', version };
    }
    return { state: 'stale', version };
  }

  // A successful check is the truth about the published version. The old code
  // kept any higher saved version, so a release rollback or a corrected meta
  // left the panel advertising a version that no longer exists. Only a lagging
  // fallback mirror may keep a higher notice from the primary release.
  function nextLatestVersion(previousLatest, resultVersion, via, current) {
    const result = String(resultVersion || '');
    if (!versionNewer(result, current)) return result;
    const previous = String(previousLatest || '');
    if (via !== 'github' && versionNewer(previous, result)) return previous;
    return result;
  }

  // Which mirror produced the notice decides where the download goes. Only the
  // Gist and raw mirrors are alternatives; anything else uses the release.
  function updateDownloadFor(info) {
    if (info && info.via === 'gist') return UPDATE_GIST_DOWNLOAD_URL;
    if (info && info.via === 'raw') return UPDATE_RAW_DOWNLOAD_URL;
    return UPDATE_DOWNLOAD_URL;
  }
  function updateViaName(via) {
    return via === 'gist' ? 'the Gist mirror' : via === 'raw' ? 'the raw mirror' : 'GitHub';
  }

  // Age of the last check, for the badge tooltip: a notice copied from a check
  // made hours ago is not the same as one made a minute ago.
  // A kept notice belongs to the source that produced it. When the fallback
  // mirror keeps a higher notice, the download button must still open the
  // primary release; the mirror may not have that version yet.
  function mergedUpdateVia(previous, keep, resultVia) {
    const via = resultVia === 'github' ? 'github' : resultVia === 'raw' ? 'raw' : 'gist';
    if (!previous || !previous.latest) return via;
    // Keep the old source only while the kept notice is higher than what this
    // check read: that is the lagging mirror case, and the download must open
    // the release that really has that version. A working fallback after the
    // primary failed is the gist, even when both read the same version.
    if (!versionNewer(keep, previous.latest)) {
      return previous.via === 'github' ? 'github' : previous.via === 'raw' ? 'raw' : 'gist';
    }
    return via;
  }

  function updateSeenText(ageMs) {
    const ms = Number(ageMs);
    if (!Number.isFinite(ms) || ms < 0) return 'just now';
    const mins = Math.round(ms / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    return `${Math.round(mins / 60)} h ago`;
  }

  // A wall clock can move backwards (manual change, NTP step, a copied profile),
  // which leaves the saved stamp ahead of `Date.now()`. The remaining wait then
  // grows instead of shrinking and the check can never run again. A stamp more
  // than a minute ahead is treated as due now.
  const UPDATE_FUTURE_SLACK_MS = 60000;

  function updateDue(lastAt, now, waitMs) {
    const at = Number(lastAt);
    if (!Number.isFinite(at) || at <= 0) return true;
    const age = Number(now) - at;
    if (age < -UPDATE_FUTURE_SLACK_MS) return true;
    return age >= Math.max(0, Number(waitMs) || 0);
  }

  // The saved state tells a good check apart from a 404, an invalid meta or a
  // network failure. Before, all three left the same empty object and a failure
  // was indistinguishable from "no new version".
  function updateState() {
    try {
      const saved = JSON.parse(localStorage.getItem(UPDATE_KEY) || 'null');
      const at = Number(saved && saved.at) || 0;
      if (!at) return null;
      const now = Date.now();
      const future = at > now + UPDATE_FUTURE_SLACK_MS;
      return {
        at,
        status: Number(saved.status) || 0,
        error: saved.error ? String(saved.error) : null,
        latest: saved.latest ? String(saved.latest) : null,
        via: saved.via === 'github' ? 'github' : saved.via === 'raw' ? 'raw' : 'gist',
        // The source of the last read, which can differ from `via` when a
        // higher notice from the primary release is kept over a fallback read.
        readVia: saved.readVia === 'gist' ? 'gist' : saved.readVia === 'raw' ? 'raw' : 'github',
        // A stamp from the future has no honest age; say it is due, not older.
        ageMs: future ? UPDATE_RECHECK_MS : Math.max(0, now - at),
        future,
        retryMs: saved.error ? UPDATE_RETRY_MS : UPDATE_RECHECK_MS,
        digest: parseAssetDigest(saved.digest),
        size: Number(saved.size) > 0 ? Number(saved.size) : 0,
        assetUrl: typeof saved.assetUrl === 'string' ? saved.assetUrl : '',
        sumsDigest: parseAssetDigest(saved.sumsDigest),
        sumsUrl: typeof saved.sumsUrl === 'string' ? saved.sumsUrl : '',
        verifyError: saved.verifyError ? String(saved.verifyError) : null,
      };
    } catch {
      return null;
    }
  }

  function saveUpdateState(next) {
    try { localStorage.setItem(UPDATE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  }

  function rawUpdateState() {
    try {
      const saved = JSON.parse(localStorage.getItem(UPDATE_KEY) || 'null');
      return saved && typeof saved === 'object' ? saved : {};
    } catch {
      return {};
    }
  }

  function patchUpdateState(patch) {
    const next = { ...rawUpdateState(), ...(patch || {}) };
    saveUpdateState(next);
    return next;
  }

  // The panel asks for the new version on every tick. The value only changes
  // when a check finishes or `nta:update` is edited, so the same JSON (and the
  // same storage) is not parsed again every second.
  let updateInfoCache = { raw: null, info: null, at: 0 };
  // One short line from a release body: markdown headings, bullets and links
  // become plain words so the panel can show what changed without a wall.
  function releaseNoteLine(body) {
    const lines = String(body || '').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.replace(/^#+\s*/, '').replace(/^[-*]\s*/, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim();
      if (line) return line.slice(0, 120);
    }
    return '';
  }

  async function fetchReleaseNotes(version) {
    if (typeof fetch !== 'function') return;
    try {
      const response = await fetch('https://api.github.com/repos/ezurinho/nitro-wraith/releases/latest', {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      if (!response || !response.ok) return;
      const release = await response.json();
      const notes = releaseNoteLine(release && release.body);
      if (!notes || !release || String(release.tag_name || '').replace(/^v/, '') !== version) return;
      const saved = updateState();
      if (!saved || saved.latest !== version) return;
      patchUpdateState({ notes, notesVersion: version });
      paintUpdateHealth(true);
    } catch { /* notes are optional; the check already succeeded */ }
  }

  function updateInfo() {
    try {
      const raw = localStorage.getItem(UPDATE_KEY) || 'null';
      if (raw === updateInfoCache.raw) return updateInfoCache.info;
      const saved = JSON.parse(raw);
      const info = saved && saved.latest && versionNewer(saved.latest, VERSION) ? saved : null;
      updateInfoCache = { raw, info, at: Number(saved && saved.at) || 0 };
      return info;
    } catch {
      return null;
    }
  }

  // The row already says when the last check ran; this says when the next one
  // is due, so the operator does not have to open the tooltip to wait.
  function nextCheckText(ageMs, retryMs) {
    const age = Number(ageMs);
    const retry = Number(retryMs);
    if (!Number.isFinite(age) || !Number.isFinite(retry) || age < 0 || retry <= 0) {
      return 'next soon';
    }
    const left = retry - age;
    if (left <= 0) return 'due now';
    const mins = Math.round(left / 60000);
    return mins < 1 ? 'next <1 min' : `next ${mins} min`;
  }

  // Short text for TUNE: the detail (state, error and retry) goes in the
  // tooltip. A failure is visible without opening the console and without
  // waiting for the next script version.
  function updateHealth() {
    const state = updateState();
    if (!state) {
      return {
        text: 'not checked',
        good: null,
        title: 'Update check: not run yet. It runs when the panel opens, every 5 minutes and when the page comes back online.',
      };
    }

    const mins = Math.max(0, Math.round(state.ageMs / 60000));
    const age = state.future ? 'now' : mins < 1 ? 'now' : mins < 60 ? `${mins}m ago` : `${Math.round(mins / 60)}h ago`;
    const hasGood = Boolean(state.latest);
    const source = updateViaName(state.via);
    const clock = state.future
      ? ' The saved check is ahead of this clock, so it is due now.' : '';
    const summary = hasGood && versionNewer(state.latest, VERSION)
      ? `v${state.latest} is available.`
      : hasGood
        ? 'this copy is current.'
        : 'there is no good result yet.';
    const verifyNote = state.verifyError
      ? ` Last install check failed: ${state.verifyError}.` : '';

    if (state.error) {
      const retry = Math.max(0, Math.round((state.retryMs - state.ageMs) / 60000));
      const kept = hasGood ? ' The last good result is kept;' : '';
      const next = retry < 1 ? 'under a minute' : `${retry} min`;
      return {
        text: `failed · ${state.error} · ${nextCheckText(state.ageMs, state.retryMs)}`,
        good: false,
        title: `Update check failed ${age}: ${state.error}. ${summary}`
          + `${kept} Next try in ${next}.${clock}${verifyNote}`,
      };
    }

    return {
      text: state.future
        ? 'clock changed · due now'
        : `ok · ${age} · ${nextCheckText(state.ageMs, UPDATE_RECHECK_MS)}`,
      good: true,
      title: `Update check ok ${age}; the latest meta says ${summary}`
        + ` Last good result from ${source}. It runs again in 5 minutes.${clock}${verifyNote}`,
    };
  }

  function paintUpdateHealth(force = false) {
    const nodes = panel.refs ? [panel.refs.up, panel.refs.upInfo].filter(Boolean) : [];
    if (!nodes.length) return;
    const now = Date.now();
    // The check's age changes at most once a minute: there is no reason to
    // read `nta:update` or touch the DOM twice a second. A real check passes
    // `force` so the change is visible at once.
    if (!force && panel.updateHealthAt && now - panel.updateHealthAt < 30000) return;
    panel.updateHealthAt = now;
    const health = updateHealth();
    for (const node of nodes) {
      setText(node, health.text);
      setGood(node, health.good);
      if (node.title !== health.title) node.title = health.title;
    }
    const notes = panel.refs && panel.refs.upNotes;
    if (notes) {
      const info = updateInfo();
      setText(notes, info && info.notes ? info.notes : '—');
      if (info && info.notes && notes.title !== info.notes) notes.title = info.notes;
    }
  }

  function paintUpdateBadge(node, withVersion = false, iconOnly = false) {
    if (!node) return;
    const info = updateInfo();
    if (node.hidden !== !info) node.hidden = !info;
    if (!info) return;
    const textNode = iconOnly ? null : (node.querySelector('span') || node);
    const badgeText = withVersion ? `update v${info.latest}` : 'update';
    if (textNode && textNode.textContent !== badgeText) textNode.textContent = badgeText;
    const seen = updateInfoCache.at ? ` Checked ${updateSeenText(Date.now() - updateInfoCache.at)}.` : '';
    const title = `v${info.latest} is available; this copy is v${VERSION}.${seen} Click to check the SHA-256 and download the new userscript.`;
    if (node.title !== title) node.title = title;
    const label = `Update available: v${info.latest}. Check the SHA-256 and download the new userscript.`;
    if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label);
  }

  async function checkForUpdate(force = false) {
    if (updateChecking || typeof fetch !== 'function') return false;
    let previous = null;
    try { previous = JSON.parse(localStorage.getItem(UPDATE_KEY) || 'null'); } catch { previous = null; }
    const last = Number(previous && previous.at) || 0;
    const wait = previous && previous.error ? UPDATE_RETRY_MS : UPDATE_RECHECK_MS;
    if (!force && !updateDue(last, Date.now(), wait)) return false;
    updateChecking = true;

    let timeout = 0;
    const fail = (status, error) => {
      const keep = previous && previous.latest ? previous.latest : '';
      const via = previous && previous.via === 'github' ? 'github' : previous && previous.via === 'raw' ? 'raw' : 'gist';
      saveUpdateState({ ...(previous || {}), at: Date.now(), latest: keep, status, error, via });
      paintUpdateHealth(true);
      paintUpdateBadge(panel.refs && panel.refs.update);
      paintUpdateBadge(garageUpdateNode, true);
      paintUpdateBadge(garageCompactUpdateNode, false, true);
      if (!previous || previous.error !== error) {
        log(`Update check failed: ${error} (retrying in 5 min).`);
      }
      noteFlight('update-error', error);
      return false;
    };

    try {
      // A network that does not answer cannot leave the check "in flight"
      // forever: the next attempt would stay blocked by updateChecking.
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      if (controller) timeout = setTimeout(() => controller.abort(), UPDATE_FETCH_TIMEOUT_MS);

      const readMeta = async (url, via) => {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller ? controller.signal : undefined,
        });
        if (!response || !response.ok) {
          const status = Number(response && response.status) || 0;
          const error = new Error(`HTTP ${status}`);
          error.updateStatus = status;
          throw error;
        }
        const text = await response.text();
        const match = String(text || '').match(/@version\s+([\d.]+)/);
        if (!match) {
          const error = new Error('meta has no @version');
          error.updateStatus = response.status || 200;
          throw error;
        }
        return { version: match[1], status: response.status || 200, via };
      };

      // The release API is the primary source: it is CORS-safe. raw main is
      // CORS-safe and updated on every release too. The release asset and the
      // Gist stay as last resorts (asset URLs lack CORS headers in a browser).
      const readRelease = async (url, via) => {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller ? controller.signal : undefined,
        });
        if (!response || !response.ok) {
          const status = Number(response && response.status) || 0;
          const error = new Error(`HTTP ${status}`);
          error.updateStatus = status;
          throw error;
        }
        const text = await response.text();
        let release;
        try { release = JSON.parse(String(text || '')); } catch { release = null; }
        const meta = releaseAssetMeta(release);
        if (!meta) {
          const error = new Error('release API has no tag');
          error.updateStatus = response.status || 200;
          throw error;
        }
        return { ...meta, status: response.status || 200, via };
      };
      const sources = [
        () => readRelease(UPDATE_API_URL, 'github'),
        () => readMeta(UPDATE_RAW_META_URL, 'raw'),
        () => readMeta(UPDATE_META_URL, 'github'),
        () => readMeta(UPDATE_GIST_META_URL, 'gist'),
      ];
      let result = null;
      let lastError = null;
      for (const read of sources) {
        try {
          result = await read();
          break;
        } catch (sourceError) {
          if (sourceError && sourceError.name === 'AbortError') throw sourceError;
          lastError = sourceError;
        }
      }
      if (!result) throw lastError || new Error('no update source answered');

      const keep = nextLatestVersion(
        previous && previous.latest,
        result.version,
        result.via,
        VERSION,
      );
      // A working fallback is the source of this answer when it produced the
      // kept version. A higher notice kept from the primary release stays on
      // the primary source, because the mirror may not have that version yet.
      const via = mergedUpdateVia(previous, keep, result.via);
      const sameVersion = Boolean(previous && previous.latest === keep);
      const digest = parseAssetDigest(result.digest)
        || (sameVersion ? parseAssetDigest(previous.digest) : '');
      const size = Number(result.size) > 0
        ? Number(result.size) : (sameVersion ? Number(previous.size) || 0 : 0);
      const assetUrl = result.assetUrl || (sameVersion && previous.assetUrl ? previous.assetUrl : '');
      const sumsDigest = parseAssetDigest(result.sumsDigest)
        || (sameVersion ? parseAssetDigest(previous.sumsDigest) : '');
      const sumsUrl = result.sumsUrl || (sameVersion && previous.sumsUrl ? previous.sumsUrl : '');
      const nextState = {
        at: Date.now(), latest: keep, status: result.status, error: null, via,
        readVia: result.via,
      };
      if (digest) nextState.digest = digest;
      if (size > 0) nextState.size = size;
      if (assetUrl) nextState.assetUrl = assetUrl;
      if (sumsDigest) nextState.sumsDigest = sumsDigest;
      if (sumsUrl) nextState.sumsUrl = sumsUrl;
      if (previous && previous.install) nextState.install = previous.install;
      if (sameVersion && previous.notes && previous.notesVersion === keep) {
        nextState.notes = previous.notes;
        nextState.notesVersion = keep;
      }
      // The release API body already carries the short changelog: keep it and
      // skip the second API call (which could hit the rate limit on its own).
      const bodyNote = result.via === 'github' ? releaseNoteLine(result.body) : '';
      if (versionNewer(keep, VERSION) && bodyNote) {
        nextState.notes = bodyNote;
        nextState.notesVersion = keep;
      }
      saveUpdateState(nextState);
      if (versionNewer(keep, VERSION) && !nextState.notes
        && (!previous || previous.notesVersion !== keep)) {
        void fetchReleaseNotes(keep);
      }
      noteFlight('update', `v${result.version} via ${result.via}${versionNewer(keep, VERSION) ? ' (newer)' : ''}`);
      if (versionNewer(keep, VERSION)
        && (!previous || !previous.latest || versionNewer(keep, previous.latest))
        && typeof notifyUser === 'function') {
        notifyUser(
          'Nitro Wraith: update available',
          autoUpdateEnabled()
            ? `v${keep} is available; it checks the SHA-256 and installs after a 12 s countdown that only runs while no race is typing. Cancel from the Updates card.`
            : `v${keep} is available; this copy is v${VERSION}. Open the update badge to download it.`,
          'update',
        );
      }
      paintUpdateHealth(true);
      paintUpdateBadge(panel.refs && panel.refs.update);
      paintUpdateBadge(garageUpdateNode, true);
      paintUpdateBadge(garageCompactUpdateNode, false, true);
      if (previous && previous.error) {
        log(`Update check recovered: latest meta v${result.version}${result.via === 'gist' || result.via === 'raw' ? ' (fallback mirror)' : ''}.`);
      }
      maybeArmAutoUpdate();
      paintAutoUpdate(true);
      return true;
    } catch (error) {
      const message = error && error.name === 'AbortError'
        ? 'timeout'
        : String(error && error.message ? error.message : error || 'network error').slice(0, 120);
      const status = Number(error && error.updateStatus);
      return fail(Number.isFinite(status) && status >= 0 ? status : 0, message);
    } finally {
      if (timeout) clearTimeout(timeout);
      updateChecking = false;
    }
  }

  let updateVerifying = null;

  async function verifyUpdateForInstall(info) {
    if (updateVerifying) return updateVerifying;
    updateVerifying = (async () => {
      await Promise.resolve();
      paintAutoUpdate(true);
      const result = await verifyUpdateDownload(info);
      if (result && result.ok) {
        patchUpdateState({
          verifyError: null,
          verified: { version: result.version, sha256: result.sha256, at: Date.now() },
        });
      } else {
        const reason = updateVerifyErrorText(result && result.reason);
        patchUpdateState({ verifyError: reason, verifyAt: Date.now() });
        if (typeof log === 'function') log(`Update stopped: ${reason}. The current copy stays.`);
        if (typeof noteFlight === 'function') noteFlight('update-verify', reason);
      }
      paintUpdateHealth(true);
      paintAutoUpdate(true);
      return result;
    })();
    try {
      return await updateVerifying;
    } finally {
      updateVerifying = null;
      paintAutoUpdate(true);
    }
  }

  async function openUpdateDownload() {
    const info = updateInfo();
    if (!info) return null;
    const result = await verifyUpdateForInstall(info);
    if (!result || !result.ok) {
      try { window.open(UPDATE_PAGE_URL, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ }
      return null;
    }
    try { window.open(result.url, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ }
    return result.url;
  }

  /* --------------------------------------------------------------------------
   * Auto-install
   * ------------------------------------------------------------------------ */
  // Detecting a new version does not change the installed copy: Tampermonkey
  // decides that. What the panel can do is chain the notice to the installer:
  // it counts 12 s, and only when no race is typing and the tab is not hidden
  // does it check the SHA-256 and open the release asset. The installer still
  // asks for confirmation; if the user cancels or the race starts during the
  // count, nothing navigates. It only runs in the top window (the real panel
  // does not live in an iframe) and is off with the Updates switch.
  const UPDATE_AUTO_KEY = 'nta:autoUpdate';
  const UPDATE_AUTO_DELAY_MS = 12000;
  const UPDATE_AUTO_RETRY_MS = 20000;
  const UPDATE_AUTO_COOLDOWN_MS = 1800000;
  let autoUpdateArm = null;
  let autoUpdateBlockedUntil = 0;
  let autoUpdateTickTimer = null;

  function autoUpdateEnabled() {
    try { return localStorage.getItem(UPDATE_AUTO_KEY) !== '0'; } catch { return true; }
  }

  function autoUpdateSafe() {
    // `session` is declared by another fragment; at this point it always exists.
    const typing = typeof session !== 'undefined' && session ? Boolean(session.typing) : false;
    const hidden = typeof document !== 'undefined' && document.hidden === true;
    return !typing && !hidden;
  }

  function autoUpdateState() {
    const info = updateInfo();
    const enabled = autoUpdateEnabled();
    const verifyError = info && info.verifyError ? String(info.verifyError) : '';
    if (!info) {
      return { phase: 'idle', enabled, version: null, leftMs: 0, safe: autoUpdateSafe(), verifyError: '' };
    }
    const version = info.latest;
    if (updateVerifying) {
      return { phase: 'verifying', enabled, version, leftMs: 0, safe: autoUpdateSafe(), verifyError };
    }
    if (!enabled) {
      return { phase: 'off', enabled, version, leftMs: 0, safe: autoUpdateSafe(), verifyError };
    }
    if (!autoUpdateArm) {
      const waiting = autoUpdateBlockedUntil > Date.now();
      return {
        phase: waiting ? 'waiting' : 'ready',
        enabled,
        version,
        leftMs: 0,
        safe: autoUpdateSafe(),
        verifyError,
      };
    }
    return {
      phase: 'armed',
      enabled,
      version,
      leftMs: Math.max(0, autoUpdateArm.at - Date.now()),
      target: autoUpdateArm.url,
      safe: autoUpdateSafe(),
      verifyError,
    };
  }

  function cancelAutoUpdate(reason = '') {
    if (autoUpdateTickTimer) clearInterval(autoUpdateTickTimer);
    autoUpdateTickTimer = null;
    const hadArm = Boolean(autoUpdateArm);
    autoUpdateArm = null;
    if (reason === 'user') autoUpdateBlockedUntil = Date.now() + UPDATE_AUTO_COOLDOWN_MS;
    if (hadArm && typeof log === 'function') {
      log(reason === 'user'
        ? 'Auto-update cancelled. The update badge stays available.'
        : 'Auto-update paused: a race is typing.');
    }
    paintAutoUpdate(true);
    return autoUpdateState();
  }

  // The browser does not really navigate in the bench or the dry-run: the
  // destination is saved so the test can check it without leaving the page.
  async function installUpdate() {
    const info = updateInfo();
    if (!info) return null;
    const result = await verifyUpdateForInstall(info);
    if (!result || !result.ok) {
      autoUpdateBlockedUntil = Date.now() + UPDATE_RETRY_MS;
      paintAutoUpdate(true);
      return null;
    }
    if (Date.now() < autoUpdateBlockedUntil) {
      paintAutoUpdate(true);
      return null;
    }
    if (!autoUpdateSafe()) return cancelAutoUpdate('race');
    const url = result.url;
    try {
      window.__ntaAutoUpdateLast = { url, version: info.latest, at: Date.now(), sha256: result.sha256 };
    } catch { /* no access */ }
    if (typeof noteFlight === 'function') {
      noteFlight('update-install', `v${info.latest} sha256 ${result.sha256.slice(0, 12)}`);
    }
    autoUpdateBlockedUntil = Date.now() + UPDATE_AUTO_COOLDOWN_MS;
    patchUpdateState({ install: { version: info.latest, sha256: result.sha256, at: Date.now() } });
    try {
      if (window.__ntaAutoUpdateDryRun) return url;
      // The update is the only navigation. Inside a frame it is refused: the
      // race tab must stay where it is.
      if (typeof refusedTopNavigation === 'function' && refusedTopNavigation('update install')) {
        return null;
      }
      location.assign(url);
      return url;
    } catch {
      try { window.open(url, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ }
      return url;
    }
  }

  async function autoUpdateTick(advanceMs = 0) {
    if (!autoUpdateArm) return autoUpdateState();
    if (advanceMs > 0) autoUpdateArm.at -= advanceMs;
    if (!autoUpdateSafe()) return cancelAutoUpdate('race');
    if (Date.now() >= autoUpdateArm.at) {
      if (autoUpdateTickTimer) clearInterval(autoUpdateTickTimer);
      autoUpdateTickTimer = null;
      autoUpdateArm = null;
      const url = await installUpdate();
      paintAutoUpdate(true);
      const state = autoUpdateState();
      state.installed = url;
      return state;
    }
    paintAutoUpdate(true);
    return autoUpdateState();
  }

  // The notice shortcut: the player does not wait the 12 s. It cancels the
  // count and hands the release to the installer now, with the same guards as
  // always.
  async function installAutoUpdateNow() {
    if (!updateInfo()) return null;
    if (!autoUpdateSafe()) return cancelAutoUpdate('race');
    if (autoUpdateTickTimer) clearInterval(autoUpdateTickTimer);
    autoUpdateTickTimer = null;
    autoUpdateArm = null;
    const url = await installUpdate();
    if (url && typeof log === 'function') {
      log(`Auto-update: installing v${updateInfo().latest} now.`);
    }
    paintAutoUpdate(true);
    return url;
  }

  function armAutoUpdate() {
    const info = updateInfo();
    if (!info || !autoUpdateEnabled() || autoUpdateArm || updateVerifying) return autoUpdateState();
    if (Date.now() < autoUpdateBlockedUntil) return autoUpdateState();
    if (!autoUpdateSafe()) {
      autoUpdateBlockedUntil = Date.now() + UPDATE_AUTO_RETRY_MS;
      paintAutoUpdate(true);
      return autoUpdateState();
    }
    const url = updateDownloadFor(info);
    autoUpdateArm = { at: Date.now() + UPDATE_AUTO_DELAY_MS, url };
    if (!autoUpdateTickTimer) {
      autoUpdateTickTimer = setInterval(() => { void autoUpdateTick(); }, 1000);
    }
    if (typeof log === 'function') {
      log(`Auto-update: v${info.latest} installs in 12 s unless a race starts. Click the countdown row to install now; Escape cancels.`);
    }
    paintAutoUpdate(true);
    return autoUpdateState();
  }

  // Only the top window arms by itself. The real panel lives on the race page;
  // an iframe (like the bench) does not navigate to the install on its own.
  function maybeArmAutoUpdate() {
    if (typeof panel === 'undefined' || !panel || !panel.root) return null;
    try { if (window.top !== window) return null; } catch { return null; }
    if (!updateInfo() || !autoUpdateEnabled() || autoUpdateArm || updateVerifying) return null;
    if (Date.now() < autoUpdateBlockedUntil) return null;
    return armAutoUpdate();
  }

  function paintAutoUpdate(force = false) {
    const state = autoUpdateState();
    const refs = typeof panel !== 'undefined' && panel ? panel.refs : null;
    if (typeof panel !== 'undefined' && panel && panel.root) {
      const flag = state.phase === 'armed' ? 'armed'
        : state.phase === 'verifying' ? 'armed'
          : state.phase === 'waiting' ? 'waiting'
            : state.version ? 'new' : '';
      if (panel.root.dataset.update !== flag) panel.root.dataset.update = flag;
    }
    if (!refs) return;
    if (refs.updateAuto) {
      const value = state.enabled ? '1' : '0';
      if (refs.updateAuto.dataset.on !== value) refs.updateAuto.dataset.on = value;
      const checked = state.enabled ? 'true' : 'false';
      if (refs.updateAuto.getAttribute('aria-checked') !== checked) {
        refs.updateAuto.setAttribute('aria-checked', checked);
      }
    }
    if (refs.upAuto) {
      const seconds = Math.max(0, Math.ceil(state.leftMs / 1000));
      const text = state.phase === 'armed'
        ? `v${state.version} · install in ${seconds}s`
        : state.phase === 'verifying'
          ? `v${state.version} · checking sha256…`
          : state.verifyError
            ? `v${state.version} · ${state.verifyError}`
            : state.phase === 'waiting'
              ? `v${state.version} · paused`
              : '';
      if (refs.upAuto.textContent !== text) refs.upAuto.textContent = text;
      const now = Date.now();
      if (!force && panel.autoUpdateAt && now - panel.autoUpdateAt < 5000
        && state.phase !== 'armed' && state.phase !== 'verifying') return;
      panel.autoUpdateAt = now;
    }
  }

  function setAutoUpdate(on) {
    try { localStorage.setItem(UPDATE_AUTO_KEY, on ? '1' : '0'); } catch { /* private mode */ }
    autoUpdateBlockedUntil = 0;
    if (!on) cancelAutoUpdate('off');
    paintAutoUpdate(true);
    if (typeof log === 'function') log(`Auto-update: ${on ? 'on' : 'off'}.`);
    return autoUpdateEnabled();
  }

  // Called at boot: say what happened to the last install handoff and keep the
  // old copy if the installer did not finish.
  function noteUpdateBoot() {
    const saved = rawUpdateState();
    const note = updateBootNote(saved, VERSION, Date.now());
    if (note.state === 'installed') {
      patchUpdateState({ install: null, verifyError: null });
      if (typeof log === 'function') log(`Update installed: v${note.version}.`);
    } else if (note.state === 'pending') {
      autoUpdateBlockedUntil = Date.now() + UPDATE_AUTO_COOLDOWN_MS;
      if (typeof log === 'function') log(`Update to v${note.version} did not finish; keeping v${VERSION}.`);
    } else if (note.state === 'stale') {
      patchUpdateState({ install: null });
    }
    return note;
  }


  // Handshake for the dry-run and the bench: the version is published on the
  // window even when this window only runs the queue and paints no panel.
  try { window.__ntaVersion = VERSION; } catch { /* no access */ }

  // 7.14.0: MANUAL is gone. Only AUTO exists: there is no key, chip or saved
  // value to change mode. "Off" is a STATE (waiting), not a mode, and the
  // garage queue rearms itself. The old key corrector left with MANUAL: the
  // script does not hook anyone's keyboard.
  const MODE = 'auto';

  // One pace only. The old BLATANT mode was removed completely in 5.0.0: the
  // cadence is always human and there is no way left (key, panel chip or saved
  // state) to activate anything else.
  const PACE_LEGIT = 'legit';

  const KEYS = {
    wpmCount: 'typingWpmSessionCount',
    accCount: 'typingAccuracySessionCount',
    wpmSeries: 'dynamicWpmValues',
    accSeries: 'dynamicAccuracies',
    panelCollapsed: 'autoTyperPanelCollapsed',
    uiMode: 'autoTyperUiMode',
    panelPosition: 'autoTyperPanelPosition',
    panelSize: 'autoTyperPanelSize',
    panelTab: 'autoTyperPanelTab',
    panelTheme: 'autoTyperPanelTheme',
    visuals: 'autoTyperVisuals',
    season: 'autoTyperSeason',
    league: 'autoTyperLeague',
    leagueTeam: 'autoTyperLeagueTeam',
    ntUser: 'persist:nt',
    footMode: 'autoTyperFootMode',
    garageFolded: 'autoTyperGarageFolded',
    paused: 'autoTyperPaused',
    history: 'autoTyperRaceHistory',
    compareWindow: 'autoTyperCompareWindow',
    raceGoal: 'autoTyperRaceGoal',
    scoreGoal: 'autoTyperScoreGoal',
    scoreWpm: 'autoTyperScoreWpm',
    scoreAcc: 'autoTyperScoreAcc',
    historyFilter: 'autoTyperHistoryFilter',
    historySort: 'autoTyperHistorySort',
    session: 'autoTyperSessionCounters',
    tandaLog: 'autoTyperTandaLog',
    raceLimit: 'autoTyperRaceLimit',
    timeLimit: 'autoTyperTimeLimit',
    xpLimit: 'autoTyperXpLimit',
    dailyRaceLimit: 'autoTyperDailyRaceLimit',
    dailyXpLimit: 'autoTyperDailyXpLimit',
    dailyMinuteLimit: 'autoTyperDailyMinuteLimit',
    activeOn: 'autoTyperActiveOn',
    activeStart: 'autoTyperActiveStart',
    activeEnd: 'autoTyperActiveEnd',
    activeDays: 'autoTyperActiveDays',
    dayOff: 'autoTyperDayOff',
    calibratedRange: 'autoTyperCalibratedRange',
    calibratedAccuracy: 'autoTyperCalibratedAccuracy',
    wpmCeiling: 'autoTyperWpmCeiling',
    calibrationAt: 'autoTyperCalibrationAt',
    calibrationVersion: 'autoTyperCalibrationVersion',
    calibrationAccount: 'autoTyperCalibrationAccount',
    lifetimeWpm: 'autoTyperLifetimeWpm',
    knownPace: 'autoTyperKnownPace',
    paceRejected: 'autoTyperPaceRejected',
    dailyRaces: 'autoTyperDailyRaces',
    themePaperOnce: 'autoTyperThemePaper',
    themeDarkOnce: 'autoTyperThemeDark',
    themeCarbonOnce: 'autoTyperThemeCarbon',
    rgbFullOnce: 'autoTyperRgbFull',
    challengeSelector: 'autoTyperChallengeSelector',
    trim: 'autoTyperTrim',
    sfx: 'autoTyperSfx',
    paceProfile: 'autoTyperPaceProfile',
    preset: 'autoTyperPreset',
    prefs: 'autoTyperPrefs',
  };

  // Keys the queue writes for the daily Mystery Box. They are plain localStorage
  // (not the queue's sessionStorage) so the panel inside the race frame can read
  // them: the claim happens in the top window, the badge is painted in here.
  const BOX_STATE_NEXT = 'ntQueue:boxNextAt';
  const BOX_STATE_LAST = 'ntQueue:boxLastAt';
  // The Claim Now! card seen in the garage. The top panel writes it and the
  // race panel reads it: without this, an old boxNextAt kept painting a wait
  // the site had already expired.
  const BOX_STATE_READY = 'ntQueue:boxReadyAt';
  const BOX_STATE_READY_MS = 5 * 60000;
  // Box history: date and reward of the last claims. The queue writes it and
  // the panel reads it (same localStorage, different windows).
  const BOX_STATE_LOG = 'ntQueue:boxLog';
  // Last attempt (path, HTTP, reward, raw next and scheduled time): the queue
  // writes it and the typist's diagnostic report reads it.
  const BOX_STATE_DIAG = 'ntQueue:boxDiag';

  // Queue watchdog stall mark: saved here so the panel (another window) can
  // show it. It exists only while the bot is stuck and out of reload budget;
  // any progress clears it.
  const STUCK_STATE = 'ntQueue:stuckAt';

  // Day summary: races, average WPM, boxes and DQ. It lives in localStorage
  // because both halves of the script write it (the queue adds boxes, the
  // typist adds races) and the panel paints it. It resets only when the date
  // changes.
  const DAY_STATE = 'ntQueue:today';

  // Each window adds to its own key and todayRead merges them. DAY_STATE was
  // written with read-modify-write from both the queue and the typist, and the
  // last save erased what the other had just added (a claimed Mystery Box, a
  // counted race). DAY_STATE is still read - it is what the previous version
  // left - but it is no longer rewritten.
  // A real race reward does not reach thousands of dollars or hundreds of XP.
  // Until 7.6.9 the history and day summary saved the account balance in
  // `cash`/`xp` (the reward bug); anything above these caps is that old data and
  // is discarded on read. The race and its WPM stay.
  const MAX_RACE_CASH = 1000000;
  const MAX_RACE_XP = 100000;
  const MAX_DAY_CASH = 10000000;

  const DAY_PART_PREFIX = 'ntQueue:todayPart:';
  // The <id> is generated on every load (it is not stable per tab), so
  // todayRead prunes parts from another day or more than 24 h without updates.
  const DAY_WINDOW_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const DAY_PART_KEY = `${DAY_PART_PREFIX}${DAY_WINDOW_ID}`;

  // 7-day history for the LOG view. Same idea as the day parts - one key per
  // window, nobody rewrites what the other added - but with the date INSIDE the
  // key: when the day changes the day part is overwritten and the history is
  // not. It is pruned after 8 days.
  const DAY_HIST_PREFIX = 'ntQueue:dayHist:';
  const DAY_HIST_DAYS = 7;
  const DAY_HIST_KEEP_MS = 8 * 24 * 3600000;
  const DAY_HIST_KEY = (date = todayKey()) => `${DAY_HIST_PREFIX}${date}:${DAY_WINDOW_ID}`;

  function todayKey(at = Date.now()) {
    const d = new Date(at);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function todayEmpty() {
    return {
      date: todayKey(), races: 0, sumWpm: 0, sumTarget: 0, boxes: 0, dq: 0,
      xp: 0, raceMs: 0, chKeys: [],
      best: 0, bestAcc: 0, clean: 0, firstAt: 0, lastAt: 0, dqAt: 0, cash: 0,
      updatedAt: 0,
    };
  }

  // Merge of two summaries for the same day: countable fields add up, the WPM
  // record keeps the higher value (and ITS precision) and timestamps keep the
  // first and the last.
  function mergeDay(into, part) {
    into.races += part.races;
    into.sumWpm += part.sumWpm;
    into.sumTarget += part.sumTarget;
    into.boxes += part.boxes;
    into.dq += part.dq;
    into.clean += part.clean;
    into.cash += part.cash;
    into.xp += Math.max(0, Number(part.xp) || 0);
    into.raceMs += Math.max(0, Number(part.raceMs) || 0);
    for (const key of part.chKeys || []) {
      if (!into.chKeys.includes(key)) into.chKeys.push(key);
    }

    if (part.best > into.best) {
      into.best = part.best;
      into.bestAcc = part.bestAcc;
    }
    if (part.firstAt > 0 && (!into.firstAt || part.firstAt < into.firstAt)) into.firstAt = part.firstAt;
    into.lastAt = Math.max(into.lastAt, part.lastAt);
    into.dqAt = Math.max(into.dqAt, part.dqAt);
    return into;
  }

  // Saved object -> summary of ITS date (null if unreadable). The history reads
  // past days, so this does not filter by date; todayParse does that on top,
  // which is where it matters.
  function dayParseAny(raw) {
    let saved = null;
    try {
      saved = JSON.parse(raw || 'null');
    } catch {
      return null;
    }
    if (!saved || !/^\d{4}-\d{2}-\d{2}$/.test(String(saved.date || ''))) return null;

    const day = todayEmpty();
    day.date = String(saved.date);
    for (const field of ['races', 'sumWpm', 'sumTarget', 'boxes', 'dq', 'xp', 'raceMs', 'best', 'bestAcc', 'clean', 'firstAt', 'lastAt', 'dqAt', 'cash']) {
      // `Number('Infinity') || 0` keeps Infinity, and the garage then painted
      // "Infinity · NaN wpm". A figure that is not finite is not a figure.
      const value = Number(saved[field]);
      day[field] = Number.isFinite(value) ? Math.max(0, value) : 0;
    }
    day.chKeys = Array.isArray(saved.chKeys)
      ? [...new Set(saved.chKeys.filter((key) => typeof key === 'string' && key).slice(-50))]
      : [];
    day.updatedAt = Math.max(0, Number(saved.updatedAt) || 0);
    return day;
  }

  // Saved object -> day summary (null if it is from another date or unreadable).
  function todayParse(raw) {
    const day = dayParseAny(raw);
    return day && day.date === todayKey() ? day : null;
  }

  function todayPartKeys() {
    const keys = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(DAY_PART_PREFIX)) keys.push(key);
      }
    } catch { /* blocked storage */ }
    return keys;
  }

  let todayCache = null;
  let todayCacheAt = 0;

  // A storage event says another window changed the day or a cap. The normal
  // beat can wait 1.5 s, but an event must see the new data at once.
  function invalidateTodayCache() {
    todayCacheAt = 0;
  }

  function todayRead() {
    const now = Date.now();
    // It is painted many times per race; the summary does not change that fast.
    if (todayCache && now - todayCacheAt < 1500) return todayCache;

    const day = todayEmpty();
    try {
      const base = todayParse(localStorage.getItem(DAY_STATE));
      if (base) mergeDay(day, base);
      for (const key of todayPartKeys()) {
        const part = todayParse(localStorage.getItem(key));
        const stamp = part ? Number(part.updatedAt) || 0 : 0;
        // Prune: parts from another day or untouched for 24 h. The id is
        // generated on every load, so without this every reload would leave a
        // key forever.
        if (!part || (stamp > 0 && now - stamp > 24 * 3600000)) {
          try { localStorage.removeItem(key); } catch { /* blocked storage */ }
          continue;
        }
        mergeDay(day, part);
      }
    } catch { /* blocked storage */ }

    // Account balance saved as a reward by previous versions: it does not fit
    // in a day of races, so the summary is left without that figure.
    if (day.cash > MAX_DAY_CASH) day.cash = 0;

    todayCache = day;
    todayCacheAt = now;
    return day;
  }

  let dayHistCache = null;
  let dayHistCacheRaw = '';
  let dayHistCacheAt = 0;
  // The 7-day card is painted twice a second and does not change that fast.
  // The fingerprint used to be recalculated by reading ALL localStorage keys on
  // every tick (and every window has its beat); now the scan runs once per
  // second and the other ticks reuse the list.
  const DAY_HIST_TTL_MS = 1500;

  // Real work, not calls: the performance bench checks that the panel does not
  // repeat DOM or storage work on every tick.
  const perfCounters = {
    hudReads: 0, dayScans: 0, panelPaints: 0, userParses: 0,
    warningScans: 0, challengeScans: 0, rewardScans: 0, captchaScans: 0, captchaUiScans: 0,
    resultsWatches: 0, storageReads: 0, storageKeys: 0, panelNodes: 0,
    panelCssBuilds: 0, panelHtmlBuilds: 0,
  };

  // The call counter depends on the clock (500 ms caches expire if the machine
  // starts slow); the DISTINCT key counter does not. Boot publishes both, and
  // the snapshot uses the second so two runs do not differ by runner speed.
  const storageReadKeys = new Set();
  function noteStorageRead(key) {
    perfCounters.storageReads += 1;
    const name = key ? String(key) : '';
    if (!name || storageReadKeys.has(name)) return;
    storageReadKeys.add(name);
    perfCounters.storageKeys += 1;
  }

  function resetStorageReads() {
    storageReadKeys.clear();
    perfCounters.storageReads = 0;
    perfCounters.storageKeys = 0;
  }
  window.__ntaResetStorage = resetStorageReads;

  // Boot asks for the same keys several times (profile, calibration,
  // challenges). A one-second cache, invalidated on every write, avoids
  // repeating getItem without leaving stale values when something changes.
  let persistRawAt = 0;
  let persistRawValue = null;
  const countReadCache = new Map();
  let calibrationReadAt = 0;
  let calibrationReadValue = 0;

  function clearPersistRaw() {
    persistRawAt = 0;
    persistRawValue = null;
  }

  function persistRaw() {
    const now = Date.now();
    if (persistRawAt && now - persistRawAt < 1000) return persistRawValue;
    persistRawAt = now;
    persistRawValue = disk.get('persist:nt', 'null');
    return persistRawValue;
  }

  function calibrationStamp() {
    const now = Date.now();
    if (calibrationReadAt && now - calibrationReadAt < 500) return calibrationReadValue;
    calibrationReadAt = now;
    calibrationReadValue = Number(disk.get(KEYS.calibrationAt, 0)) || 0;
    return calibrationReadValue;
  }

  // Its own accessor for functions that live before `disk`: `dayHistoryRead`,
  // `todayBump` and the Mystery Box marks cannot depend on a constant declared
  // below (TDZ) or on the object already existing if one day it is called
  // during initialization.
  const dayStore = {
    get(key) {
      noteStorageRead(key);
      try { return localStorage.getItem(key); } catch { return null; }
    },
    set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } },
    remove(key) { try { localStorage.removeItem(key); return true; } catch { return false; } },
  };

  // Last 7 days, oldest to newest, merging the parts for each date. It prunes
  // itself: nobody looks at a part untouched for 8 days.
  function dayHistoryRead() {
    const now = Date.now();
    if (dayHistCache && now - dayHistCacheAt < DAY_HIST_TTL_MS) return dayHistCache;
    perfCounters.dayScans += 1;

    const byDate = new Map();
    const keys = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(DAY_HIST_PREFIX)) keys.push(key);
      }
    } catch { /* blocked storage */ }

    // The signature is the raw text of the parts, not a clock: the panel calls
    // it twice a second and it only needs to parse again when a part changes
    // (this window or another tab). Pruning invalidates the signature.
    const fingerprint = keys.map((key) => `${key}\u0000${dayStore.get(key) || ''}`).join('\u0001');
    if (dayHistCache && fingerprint === dayHistCacheRaw) {
      dayHistCacheAt = now;
      return dayHistCache;
    }

    let pruned = false;
    for (const key of keys) {
      const day = dayParseAny(dayStore.get(key));
      const stamp = day ? Number(day.updatedAt) || 0 : 0;
      if (!day || (stamp > 0 && now - stamp > DAY_HIST_KEEP_MS)) {
        dayStore.remove(key);
        pruned = true;
        continue;
      }

      const into = byDate.get(day.date) || todayEmpty();
      into.date = day.date;
      mergeDay(into, day);
      byDate.set(day.date, into);
    }

    const list = [...byDate.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-DAY_HIST_DAYS);

    dayHistCache = list;
    dayHistCacheRaw = pruned ? '' : fingerprint;
    dayHistCacheAt = now;
    return list;
  }

  // "14:03" short form, for the day summary tooltip.
  function clockText(at) {
    if (!Number.isFinite(at) || at <= 0) return '';
    const d = new Date(at);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  // Mystery Box wait in short but exact form: minutes below an hour and
  // hours+minutes above, without rounding 20h 59m to "21 h".
  function boxWaitText(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return 'less than a minute';
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  // Adds an increment to this window's part. It takes increments, not absolute
  // values: absolutes were calculated from a shared read and the last tab to
  // save erased what the other had just added.
  // Adds an increment to a summary (day or history): the same math for both, in
  // one place, so they do not drift apart over time.
  function applyDayBump(part, delta, at) {
    if (!Array.isArray(part.chKeys)) part.chKeys = [];
    for (const field of ['races', 'sumWpm', 'sumTarget', 'boxes', 'dq', 'clean', 'cash', 'xp', 'raceMs']) {
      part[field] += Math.max(0, Number(delta[field]) || 0);
    }
    if (typeof delta.chKey === 'string' && delta.chKey && !part.chKeys.includes(delta.chKey)) {
      part.chKeys.push(delta.chKey);
    }

    if (at > 0) {
      if (!part.firstAt || at < part.firstAt) part.firstAt = at;
      part.lastAt = Math.max(part.lastAt, at);
    }
    if (Number(delta.best) > part.best) {
      part.best = Number(delta.best);
      part.bestAcc = Math.max(0, Number(delta.bestAcc) || 0);
    }
    part.dqAt = Math.max(part.dqAt, Math.max(0, Number(delta.dqAt) || 0));
    if (delta.resetClean) part.clean = 0;
    return part;
  }

  function todayBump(delta) {
    let part = null;
    try { part = todayParse(localStorage.getItem(DAY_PART_KEY)); } catch { part = null; }
    if (!part) part = todayEmpty();

    const at = Math.max(0, Number(delta.at) || 0);
    applyDayBump(part, delta, at);

    // A DQ cuts the clean streak in ALL day parts: if only this window's part
    // were cleared, merging the parts would resurrect the streak.
    if (delta.resetClean) {
      part.clean = 0;
      for (const key of todayPartKeys()) {
        if (key === DAY_PART_KEY) continue;
        const other = todayParse(dayStore.get(key));
        if (!other || !other.clean) continue;
        other.clean = 0;
        other.updatedAt = Date.now();
        dayStore.set(key, JSON.stringify(other));
      }

      // The history also has one part per window. If only this one is cleared,
      // the merged read resurrects the streak the DQ just cut; all of today's
      // parts are cleared, not just this one.
      const histPrefix = `${DAY_HIST_PREFIX}${todayKey()}:`;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key || !key.startsWith(histPrefix)) continue;
          const other = dayParseAny(localStorage.getItem(key));
          if (!other || !other.clean) continue;
          other.clean = 0;
          other.updatedAt = Date.now();
          localStorage.setItem(key, JSON.stringify(other));
        }
      } catch { /* blocked storage */ }
    }

    disk.set(DAY_PART_KEY, JSON.stringify({ ...part, date: todayKey(), updatedAt: Date.now() }));

    // The 7-day history gets the same sum, in its key per window and date. The
    // other windows' parts are not touched here: each writes its own and the
    // read merges them. It is the rule that kept the day summary from being
    // overwritten across tabs.
    const stampDate = todayKey();
    let hist = null;
    try { hist = dayParseAny(dayStore.get(DAY_HIST_KEY(stampDate))); } catch { hist = null; }
    if (!hist) hist = todayEmpty();
    applyDayBump(hist, delta, at);
    dayStore.set(DAY_HIST_KEY(stampDate), JSON.stringify({ ...hist, date: stampDate, updatedAt: Date.now() }));

    // Prune on write: another day or more than 24 h without updates.
    for (const key of todayPartKeys()) {
      const saved = todayParse(disk.get(key));
      const stamp = saved ? Number(saved.updatedAt) || 0 : 0;
      if (!saved || (stamp > 0 && Date.now() - stamp > 24 * 3600000)) dayStore.remove(key);
    }

    todayCache = null;
    dayHistCache = null;
    return todayRead();
  }

  // `next` (and `rewardCountdown`) can come as a timestamp (epoch seconds, what
  // the site uses) or as a duration (old versions). The wait is returned in ms,
  // sanitized: outside (0, 48 h] it is not credible and falls back to the
  // reserve value. It lives here so the queue and panel read it the same way.
  function boxWaitFromNext(value, fallbackMs, { pastMeansReady = false, epochOnly = false } = {}) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return { wait: fallbackMs, raw: value, bad: 'missing' };
    // `rewardCountdown` is a site time, not a duration: a small value would be
    // read as "N seconds from now" on every beat and block the box forever.
    if (epochOnly && n <= 1e9) return { wait: fallbackMs, raw: value, bad: 'not-epoch' };

    // Epoch seconds (about 1.8e9 in 2026) and epoch milliseconds (about
    // 1.8e12) are both accepted. A millisecond value was multiplied by 1000
    // before, read as "too far" and left the box blocked for a day.
    const wait = n > 1e12
      ? n - Date.now()
      : n > 1e9 ? n * 1000 - Date.now() : n * 1000;
    if (wait > 48 * 3600000) return { wait: fallbackMs, raw: value, bad: 'too-far' };
    if (wait <= 0) {
      return pastMeansReady
        ? { wait: 0, raw: value, bad: null }
        : { wait: fallbackMs, raw: value, bad: 'past' };
    }
    return { wait, raw: value, bad: null };
  }

  // Elapsed time: long for the box tooltip ("1.5 h ago") and compact for the
  // season note ("1h ago"), with a single scale.
  function elapsedText(at, compact = false) {
    const raw = Date.now() - Number(at);
    if (!Number.isFinite(raw) || raw < 0) return 'just now';
    if (compact) {
      const minutes = Math.floor(raw / 60000);
      if (minutes < 1) return 'just now';
      if (minutes < 60) return `${minutes}m ago`;
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `${hours}h ago`;
      return `${Math.floor(hours / 24)}d ago`;
    }
    const minutes = Math.round(raw / 60000);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = minutes / 60;
    if (hours < 24) return `${Math.round(hours)} h ago`;
    return `${Math.round(hours / 24)} d ago`;
  }

  // The box is claimed with the site button, in the garage. When it is ready
  // mid-race, the queue leaves this mark so the typist holds "Race Again" for a
  // few seconds while navigation to the garage arrives. It expires by itself.
  const BOX_VISIT = 'ntQueue:boxVisitAt';
  function boxVisitPending() {
    const at = Number(dayStore.get(BOX_VISIT)) || 0;
    return at > 0 && Date.now() - at < 900000;   // 15 min
  }
  function setBoxVisit(on) {
    if (on) dayStore.set(BOX_VISIT, String(Date.now()));
    else dayStore.remove(BOX_VISIT);
  }

  // Requested claim (panel button) that could not be pressed yet. While it
  // lasts, the box counts as ready even if the local estimate says no: a failed
  // attempt left a 30 min wait with the box right there.
  // Time of the last press attempt, saved so the panel can say "claiming"
  // while the site answers. It is also the key the queue uses for its gap.
  const BOX_STATE_TRY = 'ntQueue:boxTriedAt';
  const BOX_STATE_FAIL = 'ntQueue:boxFailAt';
  // A failed attempt on the current page used to block every later attempt
  // until a reload. It now blocks only for the retry window, so a box that
  // becomes ready while the page stays open gets its next try. Pure, tested.
  function boxFailHolds(lastFail, now = Date.now(), retryMs = 0) {
    const at = Number(lastFail) || 0;
    const wait = Math.max(0, Number(retryMs) || 0);
    return at > 0 && now - at < wait;
  }

  const BOX_FORCE = 'ntQueue:boxForceAt';
  function boxForcePending() {
    const at = Number(dayStore.get(BOX_FORCE)) || 0;
    return at > 0 && Date.now() - at < 600000;   // 10 min
  }
  function setBoxForce(on) {
    if (on) dayStore.set(BOX_FORCE, String(Date.now()));
    else dayStore.remove(BOX_FORCE);
  }

  // When this page started: an earlier failed attempt does not block the new
  // visit, but one from this same page does (no insisting while hot).
  const PAGE_AT = Date.now();

