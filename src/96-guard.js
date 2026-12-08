
  /* ==========================================================================
   * 12.B GUARD: IMPOSSIBLE WPM AND DUPLICATE INSTANCES
   * ========================================================================== */
  // The two failures with no safety net, both from the same test: with two
  // copies of the script injected into the same tab, both sent keys at once and
  // the game counter jumped to 6696 WPM. That number is exactly what an
  // anti-cheat looks at.
  //
  //  - Impossible WPM: watch the game HUD (.dash-metrics, the number the
  //    anti-cheat reads), the race's real progress and what this copy typed. If
  //    the HUD spikes while this copy's own measure is normal, the warning points
  //    at another copy typing. If the own measure spikes, the race is released and
  //    a long gap opens (CONFIG.guard).
  //  - Duplicate copies: every instance leaves a heartbeat in the document
  //    window and the election decides which one writes (electInstance). The
  //    others wait silently and take over if the first disappears. There is no
  //    stop: two copies used to turn each other off and a mid-race stop left the
  //    lesson without keys (inactivity DQ).
  //
  // The turn between live typers in different frames is requested by the queue
  // through window.top.__ntaStandby: a loan with an expiry, not a shutdown.

  const INSTANCE_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const GUARD_REGISTRY = '__ntaInstances';
  const GUARD_STANDBY = '__ntaStandby';
  const TAB_LEASE = 'nta:tabLease';
  const TAB_LEASE_LOCK = 'nta:tab-lease';
  // A freshly claimed lease is not a garage lease: give it one heartbeat to be
  // marked as 'typing' before another live race takes it.
  const TAB_TAKEOVER_GRACE_MS = 2500;
  const TAB_NAME_PREFIX = 'nta-tab:';
  const TYPING_LOCK = 'nta:typing';
  const TAB_ACTION_LOCK = 'nta:tab-action';
  // A heartbeat can hold the short action lock for a moment. The action waits
  // up to this budget, in retry steps, instead of dropping a queue action.
  const TAB_ACTION_LOCK_WAIT_MS = 2000;
  const TAB_ACTION_LOCK_RETRY_MS = 20;
  const TAB_ACTION_LOCK_PASSES = Math.ceil(TAB_ACTION_LOCK_WAIT_MS / TAB_ACTION_LOCK_RETRY_MS);
  let tabId = null;            // identity of THIS document/tab
  let typingLockHeld = false;  // this tab holds the typing Web Lock
  let typingLockRelease = null;
  let typingLockPending = null;
  let typingLockEpoch = 0;
  let tabPrimary = false;      // false = the lease is not claimed yet or belongs to another tab
  let typingRescueUntil = 0;   // window in which a live race recovers the keyboard
  let typingRescueAt = 0;      // last rescue, to avoid repeating the notice every tick
  let tabRoleNoted = false;
  let tabLeaseNoted = false;   // this tab was waiting for the lease
  let guardId = null;          // this copy's id in the document registry
  let guardSince = 0;          // when it registered (election tiebreak)
  let guardReleased = false;   // released command on stop; on return it joins as new
  let guardLeader = null;      // entry holding the turn right now (id, since, penSince)
  let penSince = 0;            // when this copy took the turn (0 = it does not have it)
  let primaryRole = true;      // false = another copy of the same page leads
  let peerCount = 1;           // live script copies in this page
  let roleCheckedAt = 0;       // last election check (every 250 ms)
  let hudWarnedAt = 0;         // last warning that "the HUD does not match mine"
  let abandonRace = false;     // the guard commands: release this race
  let guardLastCheckAt = 0;    // the guard checks at most every 500 ms
  let guardPaceAtStart = null; // pace the current race started at
  const guardSamples = [];     // latest WPM readings (sustained ceiling)

  // Tab identity. sessionStorage is NOT used as the source: Chrome copies its
  // contents when a tab is duplicated, so two tabs could share the same id and
  // both believe they owned the lease. `window.name` survives navigation inside
  // the tab but is not copied on duplicate; the race iframe shares the id through
  // window.top.
  function newTabId() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch { /* context without crypto */ }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function tabIdentity() {
    if (tabId) return tabId;

    let id = '';
    try {
      if (window.top && window.top.__ntaTabId) id = String(window.top.__ntaTabId);
    } catch { /* cross-origin top */ }

    if (!id && window.top === window) {
      try {
        const name = String(window.name || '');
        if (name.startsWith(TAB_NAME_PREFIX)) id = name.slice(TAB_NAME_PREFIX.length);
      } catch { /* window.name blocked */ }
    }
    if (!id) id = newTabId();

    tabId = id;
    try { if (window.top) window.top.__ntaTabId = id; } catch { /* cross-origin top */ }
    try {
      if (window.top === window) window.name = TAB_NAME_PREFIX + id;
    } catch { /* window.name blocked */ }
    return tabId;
  }

  // The token is proof the lease still belongs to this tab. Without it, two tabs
  // can read the same gap and both believe they own it; with it, the loser of the
  // atomic race sees a different token and steps aside.
  function newLeaseToken() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch { /* context without crypto */ }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  // Both halves of a tab (queue and iframe) share the token through the top,
  // just as they share tabId. Two different tabs do not share it.
  function tabLeaseTokenForTab() {
    if (tabLeaseToken) return tabLeaseToken;
    try {
      if (window.top && window.top.__ntaLeaseToken) {
        tabLeaseToken = String(window.top.__ntaLeaseToken);
      }
    } catch { /* cross-origin top */ }
    if (!tabLeaseToken) tabLeaseToken = newLeaseToken();
    try {
      if (window.top) window.top.__ntaLeaseToken = tabLeaseToken;
    } catch { /* cross-origin top */ }
    return tabLeaseToken;
  }

  // Web Locks is the real cross-tab exclusion: localStorage only serves as
  // visible state and can lose a read-check-write race. The lock is held while
  // this promise stays pending and is released only if the tab closes. Tabs that
  // do not get it send no keys.
  function typingLocksAvailable() {
    return Boolean(typeof navigator !== 'undefined' && navigator.locks
      && typeof navigator.locks.request === 'function');
  }

  function acquireTypingLock(options = {}) {
    const steal = options && options.steal === true;
    if (!typingLocksAvailable()) return Promise.resolve(false);
    if (typingLockHeld) return Promise.resolve(true);
    if (typingLockPending) {
      if (!steal) return typingLockPending;
      // A normal attempt that has not returned cannot block the rescue: it is
      // invalidated and the lock is requested with steal. The old callback, if it
      // wakes, releases itself because its epoch no longer matches.
      typingLockEpoch++;
      typingLockPending = null;
    }

    const epoch = ++typingLockEpoch;
    typingLockPending = new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (!typingLockHeld) typingLockPending = null;
        resolve(ok);
      };

      try {
        navigator.locks.request(TYPING_LOCK, steal ? { steal: true } : { ifAvailable: true }, async (lock) => {
          // A release() during the request invalidates this acquisition: on
          // return from the callback the lock is released and state is untouched.
          // The pending promise must resolve; otherwise raceOnce would wait
          // forever after a panic/freeze in the middle of the request.
          if (epoch !== typingLockEpoch) {
            finish(false);
            return;
          }
          if (!lock) {
            finish(false);
            return;
          }

          typingLockHeld = true;
          finish(true);
          await new Promise((release) => { typingLockRelease = release; });
          if (epoch === typingLockEpoch) {
            typingLockHeld = false;
            typingLockRelease = null;
          }
        }).catch(() => finish(false));
      } catch {
        finish(false);
      }
    });
    return typingLockPending;
  }

  function releaseTypingLock() {
    typingLockEpoch++;
    const release = typingLockRelease;
    typingLockRelease = null;
    typingLockHeld = false;
    typingLockPending = null;
    try { if (release) release(); } catch { /* already released */ }
  }

  // The lease lives in localStorage because it is all the profile's tabs can
  // see. It does not replace the window election: it complements it. A typer in
  // tab A cannot send keys while tab B holds it.
  let tabLeaseStorageError = false;
  let tabLeaseToken = '';
  function readTabLease() {
    tabLeaseStorageError = false;
    try {
      const raw = localStorage.getItem(TAB_LEASE);
      if (!raw) return null;
      const lease = JSON.parse(raw);
      const at = Number(lease && lease.at);
      if (!lease || !lease.tab || !Number.isFinite(at)) return null;
      if (Date.now() - at > CONFIG.guard.tabLeaseStaleMs) return null;
      return lease;
    } catch {
      tabLeaseStorageError = true;
      return null;
    }
  }

  function tabLeaseHeldByOther() {
    const lease = readTabLease();
    if (tabLeaseStorageError) return true;
    return Boolean(lease && String(lease.tab) !== tabIdentity());
  }

  // A lease is valid only while its token still belongs to this tab. The read
  // can be old; the token is what stops a copy that lost the race from acting on
  // the other's lease.
  function tabLeaseOwned() {
    const lease = readTabLease();
    if (tabLeaseStorageError || !lease) return false;
    return String(lease.tab) === tabIdentity()
      && Boolean(tabLeaseToken)
      && String(lease.token || '') === tabLeaseToken;
  }

  // true = this tab may act. The Web Lock is the decision point, not
  // localStorage: two tabs can read the same empty key, but only one can be
  // inside this callback. `ifAvailable` is deliberate: an action that does not
  // get the turn now is skipped and the queue retries it, instead of waiting
  // behind a tab that may be busy.
  function claimTabLeaseAtomic(reason = '', force = false) {
    if (!typingLocksAvailable()) return Promise.resolve(false);
    let request;
    try {
      request = navigator.locks.request(TAB_LEASE_LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) return false;
        try {
          const now = Date.now();
          const tab = tabIdentity();
          const lease = readTabLease();
          if (tabLeaseStorageError) return false;
          // A live race can recover the turn from a garage tab that held it
          // without typing. Do not override another tab that is already typing
          // (reason 'typing') unless force is set, the explicit rescue of a race
          // left without keys.
          if (lease && String(lease.tab) !== tab && !force) return false;

          // Both halves of this tab share the token. A forced takeover from
          // another tab gets a new one to invalidate the previous owner.
          let token = tabLeaseTokenForTab();
          if (lease && String(lease.tab) === tab && lease.token && !force) {
            token = String(lease.token);
            tabLeaseToken = token;
            try { if (window.top) window.top.__ntaLeaseToken = token; } catch { /* top blocked */ }
          } else if (force) {
            token = newLeaseToken();
            tabLeaseToken = token;
            try { if (window.top) window.top.__ntaLeaseToken = token; } catch { /* top blocked */ }
          }

          // A queue click does not erase the mark that this tab is the one
          // typing: if it did, another tab with a live race could take the lease
          // as if it were a garage tab.
          const nextReason = lease && String(lease.tab) === tab
            && String(lease.reason || '') === 'typing'
            ? 'typing'
            : String(reason || '');
          localStorage.setItem(TAB_LEASE, JSON.stringify({
            tab, id: INSTANCE_ID, token, at: now, reason: nextReason,
          }));
          return true;
        } catch {
          // Without localStorage there is no coordination: do not act or write.
          return false;
        }
      });
    } catch {
      return Promise.resolve(false);
    }
    return request.catch(() => false);
  }

  // Synchronous view for diagnostics and the fail-closed check. It grants
  // nothing: only claimTabLeaseAtomic() writes a new lease.
  function claimTabLease() {
    return tabLeaseOwned();
  }

  async function runTabAction(reason, action) {
    if (!typingLocksAvailable() || typeof action !== 'function') return false;
    // Another tab can hold the short action lock for a moment while it closes
    // its own callback. Retry the lock, not just the lease: dropping both
    // contenders on that overlap leaves the queue with no action at all. The
    // window covers a heartbeat that already owned the lock when both tabs
    // arrived; the normal path still returns on the first attempt.
    for (let pass = 0; pass < TAB_ACTION_LOCK_PASSES; pass += 1) {
      let result;
      try {
        result = await navigator.locks.request(TAB_ACTION_LOCK, { ifAvailable: true }, async (lock) => {
          if (!lock) return null;
          // The lease heartbeat can hold the short lease lock for a moment. The
          // action lock is already ours, so retry the claim instead of dropping
          // a real queue action on that transient contention.
          for (let attempt = 0; attempt < 3; attempt += 1) {
            if (await claimTabLeaseAtomic(String(reason || ''), false)) {
              try {
                return action() === true;
              } catch {
                return false;
              }
            }
            if (attempt < 2) await sleep(TAB_ACTION_LOCK_RETRY_MS);
          }
          return false;
        });
      } catch {
        return false;
      }
      if (result !== null) return result;
      if (pass < TAB_ACTION_LOCK_PASSES - 1) await sleep(TAB_ACTION_LOCK_RETRY_MS);
    }
    return false;
  }

  // The lease names a TAB, not a half: the top queue and the frame typer share
  // tabId, and either can release it on stop or when the tab closes. It used to
  // be deleted only by the half that wrote it; if the other half held it, the tab
  // left with the lease set and the next one waited out the 15 s expiry. `force`
  // still exists for debug: without it, one tab can never delete another's lease.
  function releaseTabLease(force = false) {
    try {
      const raw = localStorage.getItem(TAB_LEASE);
      if (!raw) return false;
      const lease = JSON.parse(raw);
      if (!lease) return false;
      // The other half of the same tab can release the lease without a token (an
      // old install or the harness) or with the shared token. A stopped copy that
      // already cleared its token cannot delete the lease the live copy of the
      // same tab has just claimed.
      if (!force) {
        if (String(lease.tab) !== tabIdentity()) return false;
        if (lease.token && String(lease.token) !== tabLeaseToken) return false;
      }
      localStorage.removeItem(TAB_LEASE);
      tabLeaseToken = '';
      try { if (window.top) delete window.top.__ntaLeaseToken; } catch { /* top blocked */ }
      return true;
    } catch {
      return false;
    }
  }

  // Renew the expiry without changing holders: keep the `id` of the half that
  // claimed the turn and move only `at`. It creates no new lease, so a stopped
  // tab does not keep the turn, and it never touches another tab's.
  function renewTabLease() {
    try {
      if (!tabLeaseOwned()) return false;
      const raw = localStorage.getItem(TAB_LEASE);
      if (!raw) return false;
      const lease = JSON.parse(raw);
      if (!lease) return false;
      localStorage.setItem(TAB_LEASE, JSON.stringify({ ...lease, token: tabLeaseToken, at: Date.now() }));
      return true;
    } catch {
      return false;
    }
  }

  function tabLeaseInfo() {
    const lease = readTabLease();
    const tab = tabIdentity();
    return {
      tab,
      owner: lease ? String(lease.tab) : null,
      holder: lease ? String(lease.id || '') : '',
      token: lease ? String(lease.token || '') : '',
      mine: Boolean(lease && String(lease.tab) === tab),
      owned: tabLeaseOwned(),
      at: lease ? Number(lease.at) : 0,
      // Time left for the holder before another tab can take over. Negative or
      // 0 = already expired (readTabLease ignores it).
      expiresInMs: lease
        ? Math.max(0, CONFIG.guard.tabLeaseStaleMs - (Date.now() - Number(lease.at)))
        : 0,
    };
  }

  // Lease heartbeat on the Worker clock. The panel `setInterval` slows to 1/min
  // once the tab has been hidden for a while and the lease expires after 15 s:
  // AFK farming lost the turn to another open tab even while it kept running.
  // This beat is not throttled; it renews only the lease this tab already owns
  // (see `renewTabLease`), so a stopped tab cannot revive it.
  let leaseBeatQueued = false;
  function leaseBeat() {
    if (leaseBeatQueued) return;
    leaseBeatQueued = true;
    preciseSleep(4000).then(() => {
      leaseBeatQueued = false;
      // A stopped copy does not claim the turn: its refreshRole already released
      // it and the beat must not revive it while the live copy keeps typing.
      if (!session.stopped) {
        if (tabLeaseOwned()) renewTabLease();
        else claimTabLeaseAtomic('lease beat', false);
      }
      leaseBeat();
    });
  }

  // Election among copies of the same page: one writes, the rest wait.
  function refreshRole() {
    // A stopped copy does not keep command: it is removed from the registry and
    // the live one takes over on its next heartbeat. On return it joins as the
    // newest, so it does not take the turn from the one already typing.
    if (session.stopped) {
      guardReleased = true;
      try {
        const list = Array.isArray(window[GUARD_REGISTRY]) ? window[GUARD_REGISTRY] : [];
        const rest = list.filter((item) => item && item.id !== (guardId || INSTANCE_ID));
        if (rest.length !== list.length) window[GUARD_REGISTRY] = rest;
        peerCount = Math.max(1, rest.length);
      } catch {
        peerCount = 1;
      }
      primaryRole = false;
      tabPrimary = false;
      releaseTabLease();
      penSince = 0;
      return false;
    }

    // Returning from a stop does not restore command by seniority: this copy
    // joins as the newest and the one already typing keeps it. It only retakes it
    // when the other disappears or ages out.
    if (guardReleased) {
      guardReleased = false;
      guardSince = Date.now();
    }

    const previousLeader = guardLeader;
    const { count, primary, leader } = electInstance(
      GUARD_REGISTRY,
      guardId || INSTANCE_ID,
      guardSince || (guardSince = Date.now()),
      CONFIG.guard.instanceStaleMs,
    );
    peerCount = count;

    // Turn between tabs: the local election decides WHICH copy of this tab
    // writes; the lease decides WHETHER this tab may write. Both halves of one tab
    // share tabIdentity, so they do not compete here.
    const wasTabPrimary = tabPrimary;
    const lease = readTabLease();
    const ownLease = tabLeaseOwned();
    // A tab with a live race outranks a garage tab that holds the lease only
    // because it pressed Resume/Race Now. If the other tab is already typing, it
    // is not touched: there is only one keyboard.
    const leaseAge = lease ? Date.now() - Number(lease.at) : Infinity;
    const liveTakeover = Boolean(primary && !ownLease && raceIsLive()
      && String((lease && lease.reason) || '') !== 'typing'
      && leaseAge >= TAB_TAKEOVER_GRACE_MS);
    let tabTurn = false;
    if (primary) {
      tabTurn = ownLease;
      // The claim is atomic and asynchronous; the next heartbeat sees the token.
      // Until then this copy types and clicks nothing. If the lease is ours but a
      // queue click changed its reason, mark it as 'typing' again so another tab
      // does not take it for a garage lease.
      if (!tabTurn || String((lease && lease.reason) || '') !== 'typing') {
        requestTabLeaseClaim('typing', liveTakeover);
      }
    } else {
      tabTurn = ownLease;
    }
    tabPrimary = tabTurn;
    if (primary && !tabTurn) tabLeaseNoted = true;
    if (tabTurn && !wasTabPrimary && tabLeaseNoted) {
      tabLeaseNoted = false;
      log(`Pen: this copy #${shortId(guardId || INSTANCE_ID)} takes the turn.`);
    }
    // The typing lock belongs to the role this function just decided. If the turn
    // went to another copy/tab, release it here: waiting for the loop's next await
    // left a window where the standby tab held the lock and the new owner could
    // not type.
    if ((!primary || !tabTurn) && typingLockHeld) releaseTypingLock();
    if (liveTakeover && tabTurn) {
      log('A live race takes the typing turn from the other tab.');
    }

    if (primary && tabTurn !== wasTabPrimary) {
      if (!tabTurn) {
        log('Another tab has the turn; this tab stands by.');
      } else if (tabRoleNoted) {
        log('This tab has the turn again.');
      }
      tabRoleNoted = !tabTurn;
    }

    if (primary !== primaryRole) {
      primaryRole = primary;

      if (!primary) {
        const holder = leader ? `#${shortId(leader.id)}` : 'another copy';
        log(`Pen: ${holder} has the turn; this copy #${shortId(guardId || INSTANCE_ID)} stands by.`);
        beep('standby');
      } else {
        const from = previousLeader && previousLeader.id !== (guardId || INSTANCE_ID)
          ? ` from #${shortId(previousLeader.id)}`
          : '';
        log(`Pen: this copy #${shortId(guardId || INSTANCE_ID)} takes the turn${from}.`);
      }

    }

    // The turn counts from when this copy took it, not from when it started: an
    // old copy that returns cannot claim it has been leading for half an hour.
    if (primary && tabTurn) {
      if (!penSince) penSince = Date.now();
    } else {
      penSince = 0;
    }
    guardLeader = leader || null;

    // Published in this copy's own entry so the other copy can say "since when"
    // without guessing.
    try {
      const list = Array.isArray(window[GUARD_REGISTRY]) ? window[GUARD_REGISTRY] : [];
      const mine = list.find((item) => item && item.id === (guardId || INSTANCE_ID));
      if (mine) mine.penSince = penSince;
    } catch { /* no registry */ }

    return primary;
  }

  // The end of the id identifies the copy without filling the row with a UUID.
  function shortId(id) {
    return String(id || '').slice(-4) || '????';
  }

  // "this #a1b2 · 5s": which copy holds the turn and since when. The short id is
  // the end of INSTANCE_ID; `this` is the copy painting the panel.
  function penLabel() {
    if (!guardLeader) return '';

    const short = shortId(guardLeader.id);
    if (!short) return '';

    const since = Number(guardLeader.penSince) || Number(guardLeader.since) || 0;
    const age = since > 0 ? clockSpan(Date.now() - since) : '';
    const who = guardLeader.id === (guardId || INSTANCE_ID) ? 'this' : 'other';
    return `${who} #${short}${age ? ` · ${age}` : ''}`;
  }

  // Turn requested by the queue when it sees two publishers alternating in the
  // same tab (two live typers = keys sent twice). It is a notice with an expiry,
  // not a stop: the one still publishing leads, the other waits, and as soon as
  // the notice stops refreshing the waiting copy returns on its own.
  function standbyOrder() {
    try {
      const flag = window[GUARD_STANDBY];
      if (flag && Date.now() - flag.at < CONFIG.guard.standbyHoldMs) return flag;
    } catch { /* no access */ }

    try {
      if (window.top !== window) {
        const flag = window.top[GUARD_STANDBY];
        if (flag && Date.now() - flag.at < CONFIG.guard.standbyHoldMs) return flag;
      }
    } catch { /* inaccessible frame */ }

    return null;
  }

  function requestStandby(keepId, reason) {
    const flag = { keep: keepId || null, reason: reason || '', at: Date.now() };
    try { window[GUARD_STANDBY] = flag; } catch { /* no access */ }
    try { if (window.top !== window) window.top[GUARD_STANDBY] = flag; } catch { /* no access */ }
  }

  // A live race cannot wait for a copy that does not type. Claim the lease and
  // request the turn for this copy for a few seconds; if the other copy were
  // still typing, the index would advance and this path would not be reached.
  function takeTypingTurn(reason) {
    const now = Date.now();
    if (now - typingRescueAt < 1000) return false;
    typingRescueAt = now;
    requestTabLeaseClaim('typing', true).then((ok) => {
      if (!ok) return;
      typingRescueUntil = Date.now() + 6000;
      try {
        const flag = { keep: INSTANCE_ID, reason: reason || 'live race rescue', at: Date.now() };
        window[GUARD_STANDBY] = flag;
        if (window.top !== window) window.top[GUARD_STANDBY] = flag;
      } catch { /* no access */ }
      // tabPrimary is not advanced: the rescue already unblocks standbySnapshot
      // and refreshRole must see the transition to announce the takeover in the log.
      log('The live race had no keys for a few seconds; taking the typing turn back.');
    });
    return true;
  }

  // Claim the lease without blocking the heartbeat. If another claim from this
  // tab is already in flight, it is shared; if the lock is busy, the next
  // heartbeat retries.
  function requestTabLeaseClaim(reason, force) {
    // Do not paint the role from here: refreshRole must see the false -> true
    // transition on its next heartbeat to announce the takeover. Advancing
    // tabPrimary erased the "takes the turn" notice and left the panel mute.
    return claimTabLeaseAtomic(reason, force);
  }

  // This copy sends no keys: either this window's election gave command to
  // another copy, or the queue requested the turn for the publisher still alive.
  // It is checked at most every 250 ms: just enough that two freshly injected
  // copies never send keys together for even an instant.
  // Pure read of standby state, without refreshRole/claimTabLease. Used by the
  // panel and diagnostics: observing must not change the tab's role.
  function standbySnapshot() {
    const now = Date.now();

    // A recent rescue overrides the lease and the queue notice: the race is
    // already running and losing its keys is a guaranteed DQ.
    if (typingRescueUntil > now && raceIsLive()) return false;

    if (!primaryRole || !tabPrimary) return true;

    const flag = standbyOrder();
    return Boolean(flag && flag.keep && flag.keep !== INSTANCE_ID);
  }

  function standbyActive() {
    const now = Date.now();

    if (now - roleCheckedAt > 250) {
      roleCheckedAt = now;
      refreshRole();
    }

    return standbySnapshot();
  }

  // WPM the game itself paints in the race HUD: the number the anti-cheat reads,
  // so it is the one that rules. The HUD is .dash-metrics, with one list-item per
  // metric (label in a span and value in a span.h4); the label is "WPM" (or
  // "PPM" in NITROMATH).
  //
  // There is more than one .dash-metrics on the page: the .race-results overlay
  // from the previous race stays in the DOM (hidden) with its final WPM. Taking
  // the first one read that old number while the live HUD showed another. Look
  // for the visible one, outside results and, if it exists, inside the race
  // tree. The game HUD refreshes once per second and this function forces layout
  // (querySelectorAll + getBoundingClientRect + getComputedStyle). It used to be
  // called up to four times per second between the panel and the guard: now the
  // first read of the tick serves all. The key includes race start and end, so a
  // race change invalidates the memo without touching `resetRaceState` (which
  // lives earlier in the file). The game HUD refreshes once per second. Reading
  // it more often only forces layout in the race without bringing a new number.
  const HUD_TTL_MS = 1000;
  let hudCacheAt = 0;
  let hudCacheKey = '';
  let hudCacheValue = { wpm: null, accuracy: null };

  // The HUD is the site's own scoreboard: WPM and ACC live in the same
  // `.dash-metrics` box. Both are read together because the panel must show
  // the game's numbers, not the engine's estimate, whenever the game prints
  // them. A hidden results overlay from the previous race is ignored.
  function hudMetrics(force = false) {
    const now = Date.now();
    const key = `${session.startedAt}:${session.endedAt}`;
    if (!force && key === hudCacheKey && now - hudCacheAt < HUD_TTL_MS) return hudCacheValue;

    hudCacheAt = now;
    hudCacheKey = key;
    hudCacheValue = { wpm: null, accuracy: null };
    perfCounters.hudReads += 1;

    const usable = [...document.querySelectorAll('.dash-metrics')].filter((box) => {
      if (box.closest('.race-results') || box.closest('[class*="raceResults"]')) return false;
      const rect = box.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return false;
      const style = getComputedStyle(box);
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.05;
    });
    const scoped = usable.filter((box) => box.closest('#raceContainer'));

    for (const box of (scoped.length ? scoped : usable)) {
      for (const item of box.querySelectorAll('.list-item')) {
        const label = item.querySelector('.tsxs');
        const value = item.querySelector('.h4');
        if (!label || !value) continue;

        const name = normalize(label.textContent);
        const number = parseFloat(String(value.textContent).replace(/[^0-9.]/g, ''));
        if (!Number.isFinite(number)) continue;
        if (name === 'wpm' || name === 'ppm') hudCacheValue.wpm = number;
        else if (name === 'acc' || name === 'accuracy') hudCacheValue.accuracy = number;
      }
    }
    return hudCacheValue;
  }

  function hudWpm(force = false) {
    return hudMetrics(force).wpm;
  }

  function hudAccuracy(force = false) {
    return hudMetrics(force).accuracy;
  }

  // Clock calibration needs (hud, typed) pairs from the same instant: with the
  // 600 ms memo and the guard every 500 ms, half the samples would arrive with a
  // half-second-old HUD and a fresh `typed`, skewing the estimated start. While
  // samples remain, read the DOM for real; once `clockDone` is set, the memo
  // comes back as in the panel.
  function hudForGuard(typed) {
    return hudWpm(!session.clockDone && Number(typed) >= 50 && !session.endedAt);
  }

  // The game clock starts at the lights; ours at the first accepted key. When the
  // bot starts late, the panel reads 5-8% high. Several HUD readings estimate the
  // real start and correct it once per race. The median is used so a lagging HUD
  // does not dominate.
  function calibrateRaceClock(now, hud, typed) {
    if (session.clockDone || !session.startedAt || session.endedAt) return;
    if (!Number.isFinite(hud) || hud < 40 || hud > 220) return;
    if (!Number.isFinite(typed) || typed < 50) return;

    const minutes = (typed / 5) / hud;
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    const delta = (now - minutes * 60000) - session.startedAt;
    if (!Number.isFinite(delta) || Math.abs(delta) > 6000) return;

    if (!Array.isArray(session.clockSamples)) session.clockSamples = [];
    session.clockSamples.push(delta);
    if (session.clockSamples.length < 8) return;

    const sorted = session.clockSamples.slice().sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    session.clockDone = true;
    if (Math.abs(median) < 150) return;

    session.startedAt += median;
    // Mark so the governor knows the start changed while it may have been
    // waiting: the key loop recalculates its trim when it wakes.
    session.clockShiftAt = Date.now();
    log(`Race clock aligned to the game: ${median > 0 ? '+' : ''}${Math.round(median)} ms (game ${Math.round(hud)} WPM).`);
  }

  // WPM ceiling: a hard human mark. With 5.0.0 no pace can exceed it by design,
  // so this number is only a safety net (broken race, duplicate copy, runaway
  // counter).
  function wpmCeiling() {
    return CONFIG.guard.maxWpmLegit;
  }

  // The guard cannot leave a live race without keys: that is a guaranteed DQ.
  // It marks the gap and the race finishes at normal pace (slower through
  // carefulRaces); then the loop waits out the break. It used to set
  // abandonRace=true and return without typing, exactly the failure being hunted.
  function guardStop(reason) {
    if (session.breakUntil > Date.now()) return;   // a gap is already open

    guardCooldown(reason);
    log('Race flagged by the guard: finishing it at a careful pace, then the break starts.');
  }

  // Guard cooldown: finish the current race (leaving it without keys would be a
  // DQ) and lengthen the gap between races. It never stops the bot.
  function guardCooldown(reason) {
    if (session.breakUntil > Date.now()) return;

    const ms = humanDelay(CONFIG.guard.cooldownMs);
    session.breakUntil = Date.now() + ms;
    session.stopAfterRace = true;
    session.carefulRaces = Math.max(session.carefulRaces, 1);
    saveCounters();

    log(`GUARD: ${reason}. Race finished, then a ${Math.round(ms / 1000)} s break; the bot continues on its own.`);
    beep('break');
    updatePanel();
  }

  function guardCheck() {
    if (!CONFIG.guard.enabled) return;

    // The guard needs no more than two reads per second: the game HUD refreshes
    // once per second.
    const now = Date.now();
    if (now - guardLastCheckAt < 500) return;
    guardLastCheckAt = now;

    // The queue's standby order (two publishers alternating) is applied in the
    // loop: nothing is cut here, the race is just not counted while the HUD comes
    // from another copy.
    if (standbyActive()) {
      guardSamples.length = 0;
      return;
    }

    // A stopped script does not write: there is nothing to watch.
    if (session.stopped) {
      guardSamples.length = 0;
      guardPaceAtStart = null;
      return;
    }

    // Two copies on the same page: the election decides (one writes, the other
    // waits silently). Nothing is stopped here; refreshRole() gives the notice.
    if (!refreshRole()) {
      guardSamples.length = 0;
      guardPaceAtStart = null;
      return;
    }

    // The guard judges what THIS copy TYPED. Nitro gives away characters that did
    // not come from here: counting them pushed the average far above the ceiling
    // and aborted a good race right after using it.
    const typed = Math.max(0, session.chars - session.nitroChars);

    if (!session.startedAt || typed <= 0) {
      guardSamples.length = 0;
      guardPaceAtStart = null;
      return;
    }

    // Nothing is judged in the first instants of a race. Any WPM reading over a
    // window of a few milliseconds is meaningless (one key in half a millisecond
    // divides out to a five figure number), and the game's own HUD can print a
    // wild value until it refreshes. A genuine runaway is still there three
    // seconds later, so the guard loses nothing by waiting that long.
    const earlyMinutes = (now - session.startedAt) / 60000;
    if (earlyMinutes < 0.05 || typed < 8) {
      guardSamples.length = 0;
      return;
    }

    // Pace changed mid-race: the game average carries the previous pace and the
    // HUD stays sky-high for a while, so the guard does not judge that race. With
    // a single pace it no longer changes, but the protection stays: if there is
    // ever more than one again, this avoids a false positive.
    if (guardPaceAtStart === null) guardPaceAtStart = session.pace;
    if (guardPaceAtStart !== session.pace) {
      guardSamples.length = 0;
      return;
    }

    const minutes = (now - session.startedAt) / 60000;

    // What THIS copy has typed since the clock started. The lesson index is no
    // good: after a mid-race reload it starts in the middle and dividing that
    // index by a two-second time gave a five-figure WPM (what set the guard off
    // right at the start). It is also capped to the keys this copy actually sent:
    // another copy may be moving the lesson and that is not our WPM.
    const elapsedIdx = clamp(session.pos - (session.startIndex | 0), 0, typed);
    const posWpm = minutes > 0.02 && elapsedIdx > 0 ? (elapsedIdx / 5) / minutes : 0;
    const typedWpm = minutes > 0.02 ? ((session.correct - session.nitroChars) / 5) / minutes : 0;
    // What the HUD can show above ours without another copy: nitro characters
    // belong to the game and also enter its average.
    const nitroWpm = minutes > 0.02 ? (session.nitroChars / 5) / minutes : 0;

    const own = Math.max(typedWpm, posWpm);
    const hud = hudForGuard(typed);
    if (hud !== null && session.typing && !session.endedAt) {
      session.lastHudWpm = hud;
      const stats = hudMetrics(false);
      if (Number.isFinite(Number(stats.accuracy))) session.lastHudAccuracy = Number(stats.accuracy);
      if (hud > (Number(session.peakSiteWpm) || 0)) session.peakSiteWpm = hud;
    }
    calibrateRaceClock(now, hud, typed);
    const ceiling = wpmCeiling();

    const readings = [own];
    if (hud !== null) readings.push(hud);
    const values = readings.filter((value) => Number.isFinite(value));
    if (!values.length) return;

    const wpm = Math.max(...values);

    // Testing hook: inert unless a page sets window.__ntaDebug before the script
    // loads. It exposes the last reading (and which metrics produced it) so a bench
    // can tell a real runaway from a bad sample.
    if (window.__ntaDebug) {
      window.__ntaDebug.guard = {
        wpm, ceiling, hud, own, readings: values, samples: guardSamples.slice(),
        minutes, chars: session.chars, correct: session.correct, pos: session.pos, at: Date.now(),
      };
    }

    // The game HUD far above the ceiling while our own measure is inside: the
    // rising number is not this copy's keys. The margin is wide on purpose: the
    // HUD rounds and starts its clock at the lights, so 121 against a real 112 is
    // normal and warning about it would only scare. Warn (once every half minute)
    // and continue: the keys here are legal and capped, and cutting the race would
    // only leave the lesson half done. Real duplicate copies are resolved by the
    // election and the queue notice.
    if (hud !== null && hud > Math.max(ceiling, own + nitroWpm) * 1.15 && own <= ceiling) {
      if (now - hudWarnedAt > 30000) {
        hudWarnedAt = now;
        log(`The game shows ${Math.round(hud)} WPM (ceiling ${Math.round(ceiling)}) while this copy measures ${Math.round(own)}: those keys are not this copy's. Check for a second copy of the script.`);
      }
      guardSamples.length = 0;
      return;
    }

    // What is judged is THIS copy's numbers. The game HUD rounds and starts its
    // clock at the lights, so it reads 1-3 WPM above the real work: using it here
    // stopped good races (121 on screen with 118 measured and the ceiling at 120).
    // The HUD stays for the warning above, where it truly helps.
    guardSamples.push(own);
    if (guardSamples.length > CONFIG.guard.samples) guardSamples.shift();

    // A wild value from our own clock stops at once; one above the ceiling must
    // repeat across the latest samples.
    if (own >= ceiling * CONFIG.guard.absurdFactor) {
      guardStop(`${own.toFixed(0)} WPM during the race (ceiling ${Math.round(ceiling)} · pace ${session.pace.toUpperCase()})`);
      return;
    }

    if (guardSamples.length >= CONFIG.guard.samples && Math.min(...guardSamples) > ceiling) {
      guardStop(`sustained WPM of ${Math.round(Math.min(...guardSamples))}-${Math.round(own)} (ceiling ${Math.round(ceiling)} · pace ${session.pace.toUpperCase()})`);
    }
  }

