
  /* ==========================================================================
   * 80b3. WEEKLY LEAGUE TRACKER
   * ========================================================================== */
  // Nitro Type runs weekly leagues: 30 racers in a tier, ranked by the XP they
  // earn that week. The top places move up and the bottom places drop. The
  // rules come from the site bootstrap (LEAGUES); the table below is the
  // fallback for a page without it and matches the live bootstrap.
  const LEAGUE_TIERS_DEFAULT = [
    { tier: 1, name: 'Learner', promotionPlace: 20, demotionPlace: 31 },
    { tier: 2, name: 'Novice', promotionPlace: 15, demotionPlace: 24 },
    { tier: 3, name: 'Rookie', promotionPlace: 10, demotionPlace: 24 },
    { tier: 4, name: 'Pro', promotionPlace: 7, demotionPlace: 24 },
    { tier: 5, name: 'Ace', promotionPlace: 7, demotionPlace: 24 },
    { tier: 6, name: 'Expert', promotionPlace: 7, demotionPlace: 24 },
    { tier: 7, name: 'Champion', promotionPlace: 7, demotionPlace: 24 },
    { tier: 8, name: 'Master', promotionPlace: 7, demotionPlace: 24 },
    { tier: 9, name: 'Epic', promotionPlace: 5, demotionPlace: 24 },
    { tier: 10, name: 'Legend', promotionPlace: 10, demotionPlace: 24 },
    { tier: 11, name: 'Legend', tournamentName: 'Tournament', promotionPlace: 10, demotionPlace: 11 },
    { tier: 12, name: 'Legend', tournamentName: 'Semifinals', promotionPlace: 10, demotionPlace: 11 },
    { tier: 13, name: 'Legend', tournamentName: 'Finals', promotionPlace: 15, demotionPlace: 16, final: true },
  ];

  let leagueTiersCache = null;
  let leagueTiersCacheAt = 0;

  function leagueTierList() {
    if (leagueTiersCache && Date.now() - leagueTiersCacheAt < 60000) return leagueTiersCache;
    try {
      if (typeof window !== 'undefined' && typeof window.NTBOOTSTRAP === 'function') {
        const data = window.NTBOOTSTRAP();
        const list = data && Array.isArray(data.LEAGUES) ? data.LEAGUES : null;
        if (list && list.length) {
          leagueTiersCache = list;
          leagueTiersCacheAt = Date.now();
          return list;
        }
      }
    } catch { /* bootstrap is not on this page */ }
    return leagueTiersCache || LEAGUE_TIERS_DEFAULT;
  }

  function leagueRules(tier, tiers = LEAGUE_TIERS_DEFAULT) {
    const value = Math.floor(Number(tier) || 0);
    const list = Array.isArray(tiers) && tiers.length ? tiers : LEAGUE_TIERS_DEFAULT;
    const row = list.find((item) => item && Math.floor(Number(item.tier) || 0) === value);
    if (!row) return null;
    const name = String(row.name || 'League');
    const tournament = row.tournamentName ? String(row.tournamentName) : '';
    const promotionPlace = Math.max(1, Math.floor(Number(row.promotionPlace) || 2));
    const demotionPlace = Math.max(1, Math.floor(Number(row.demotionPlace) || 999));
    return {
      tier: value,
      name,
      tournament,
      label: tournament ? `${name} ${tournament}` : name,
      leagueName: tournament ? `${name} League · ${tournament}` : `${name} League`,
      promotionPlace,
      demotionPlace,
      final: row.final === true,
    };
  }

  function leagueXpText(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return Math.max(0, Math.round(n)).toLocaleString('en-US');
  }

  function leagueRacesText(count) {
    const n = Math.floor(Number(count) || 0);
    if (n <= 0) return '';
    return `≈${n} race${n === 1 ? '' : 's'}`;
  }

  function leagueRacesFor(gapXp, perRace) {
    const gap = Number(gapXp);
    const pace = Number(perRace);
    if (!Number.isFinite(gap) || gap < 0) return null;
    if (!Number.isFinite(pace) || pace <= 0) return null;
    return Math.max(1, Math.ceil(Math.max(gap, 1) / pace));
  }

  // Turns the league activity payload into the small snapshot the panel and
  // the garage read. The site sorts by XP and then by speed (score / seconds);
  // this does the same, so the place matches the page.
  function leagueSnapshotFromActivity(activity, options = {}) {
    if (!activity || typeof activity !== 'object') return null;
    const at = Number(options.at) > 0 ? Math.round(Number(options.at)) : Date.now();
    const tierValue = Math.max(0, Math.floor(Number(activity.tier) || 0));
    const rawEnd = Number(activity.endStamp);
    let endsAt = null;
    if (Number.isFinite(rawEnd) && rawEnd > 0) {
      endsAt = rawEnd > 1e12 ? Math.round(rawEnd) : Math.round(rawEnd * 1000);
    } else if (Number(options.endsAt) > 0) {
      endsAt = Math.round(Number(options.endsAt));
    }
    const list = Array.isArray(activity.standings) ? activity.standings : [];
    const team = options.team === true;
    const selfTagRaw = options.selfTag == null ? '' : String(options.selfTag).trim();
    if (!tierValue || !list.length) {
      const empty = { v: 1, at, joined: false, tier: tierValue, endsAt };
      if (team) {
        empty.team = true;
        empty.tag = selfTagRaw;
      }
      return empty;
    }
    const tiers = Array.isArray(options.tiers) && options.tiers.length ? options.tiers : leagueTierList();
    const rules = leagueRules(tierValue, tiers) || {
      tier: tierValue,
      name: `League ${tierValue}`,
      tournament: '',
      label: `League ${tierValue}`,
      leagueName: `League ${tierValue}`,
      promotionPlace: 10,
      demotionPlace: 24,
      final: false,
    };
    const selfId = options.selfId == null ? '' : String(options.selfId);
    const selfName = options.username ? String(options.username).toLowerCase() : '';
    const selfTag = selfTagRaw.toLowerCase();
    const rows = list.map((row, index) => {
      const item = row && typeof row === 'object' ? row : {};
      const xp = Math.max(0, Math.round(Number(item.experience) || 0));
      const played = Math.max(0, Math.floor(Number(item.played) || 0));
      const score = Number(item.score) || 0;
      const seconds = Number(item.seconds) || 0;
      const speedGiven = Number(item.speed);
      const speed = Number.isFinite(speedGiven) && speedGiven > 0
        ? speedGiven
        : (seconds > 0 ? score / seconds : 0);
      const userId = item.userID != null ? item.userID : item.userId;
      const tag = item.tag != null ? String(item.tag).trim() : '';
      const name = item.name != null ? String(item.name) : '';
      const members = Math.max(0, Math.floor(Number(item.members) || 0));
      const isSelf = item.self === true || item.isSelf === true
        || (selfTag && tag && tag.toLowerCase() === selfTag)
        || (selfId && userId != null && String(userId) === selfId)
        || (selfName && String(item.username || '').toLowerCase() === selfName);
      return { index, self: Boolean(isSelf), xp, played, speed, tag, name, members };
    }).sort((a, b) => (b.xp - a.xp) || (b.speed - a.speed) || (a.index - b.index));
    const selfIndex = rows.findIndex((row) => row.self);
    if (selfIndex < 0) {
      const empty = {
        v: 1, at, joined: false, tier: tierValue,
        name: rules.label, leagueName: rules.leagueName, endsAt,
      };
      if (team) {
        empty.team = true;
        empty.tag = selfTagRaw;
      }
      return empty;
    }
    const self = rows[selfIndex];
    const place = selfIndex + 1;
    const total = rows.length;
    const zone = place <= rules.promotionPlace ? 'promote'
      : (place >= rules.demotionPlace ? 'demote' : 'safe');
    const fallback = Number(options.fallbackXpPerRace);
    const perRaceRaw = self.played > 0 && self.xp > 0 ? self.xp / self.played : fallback;
    const xpPerRace = Number.isFinite(perRaceRaw) && perRaceRaw > 0 ? Math.round(perRaceRaw) : null;
    let gap = null;
    let racesToPromote = null;
    let cushion = null;
    let cushionPlace = null;
    let stayXp = null;
    let racesToStay = null;
    let stayPlace = null;
    if (zone === 'promote') {
      const chaser = rows[rules.promotionPlace];
      if (chaser) {
        cushion = Math.max(0, self.xp - chaser.xp);
        cushionPlace = rules.promotionPlace + 1;
      }
    } else if (zone === 'safe') {
      const cut = rows[rules.promotionPlace - 1];
      if (cut) {
        gap = Math.max(0, cut.xp - self.xp);
        racesToPromote = leagueRacesFor(gap, xpPerRace);
      }
    } else {
      const safeRow = rules.demotionPlace >= 2 ? rows[rules.demotionPlace - 2] : null;
      if (safeRow) {
        stayXp = Math.max(0, safeRow.xp - self.xp + 1);
        racesToStay = leagueRacesFor(stayXp, xpPerRace);
        stayPlace = rules.demotionPlace - 1;
      }
    }
    const snap = {
      v: 1,
      at,
      joined: true,
      tier: tierValue,
      name: rules.label,
      leagueName: rules.leagueName,
      tournament: rules.tournament || '',
      endsAt,
      place,
      total,
      xp: self.xp,
      played: self.played,
      xpPerRace,
      promoPlace: rules.promotionPlace,
      demotePlace: rules.demotionPlace,
      zone,
      gap,
      racesToPromote,
      cushion,
      cushionPlace,
      stayXp,
      racesToStay,
      stayPlace,
    };
    if (team) {
      snap.team = true;
      snap.tag = self.tag || selfTagRaw;
      snap.teamName = self.name || '';
      snap.members = self.members || 0;
    }
    return snap;
  }

  function leaguePlaceText(snap) {
    if (!snap || snap.joined === false) return '';
    const place = Math.floor(Number(snap.place) || 0);
    const total = Math.floor(Number(snap.total) || 0);
    if (place <= 0) return '—';
    return total > 0 ? `#${place} of ${total}` : `#${place}`;
  }

  function leagueZoneText(snap) {
    if (!snap || snap.joined === false) return '';
    if (snap.zone === 'promote') return 'promote';
    if (snap.zone === 'demote') return 'demote';
    return 'safe';
  }

  function leagueGapText(snap) {
    if (!snap || snap.joined === false) return '—';
    if (snap.zone === 'promote') {
      if (snap.cushion === null || snap.cushion === undefined) return 'in the zone';
      const cushion = Math.max(0, Math.round(Number(snap.cushion) || 0));
      return cushion > 0 ? `+${leagueXpText(cushion)} xp cushion` : 'tied at the cut';
    }
    if (snap.zone === 'demote') {
      if (!(Number(snap.stayXp) > 0)) return '—';
      const races = leagueRacesText(snap.racesToStay);
      return `${leagueXpText(snap.stayXp)} xp to stay${races ? ` · ${races}` : ''}`;
    }
    if (snap.gap === null || snap.gap === undefined) return '—';
    const gap = Math.max(0, Math.round(Number(snap.gap) || 0));
    if (!gap) return 'even on xp';
    const races = leagueRacesText(snap.racesToPromote);
    return `${leagueXpText(gap)} xp${races ? ` · ${races}` : ''}`;
  }

  function leagueTeamText(snap) {
    if (!snap || snap.joined === false) return '';
    if (!(Math.floor(Number(snap.place) || 0) > 0)) return '';
    const place = leaguePlaceText(snap);
    const tag = snap.tag ? `[${snap.tag}] ` : '';
    return `${tag}${place} · ${leagueZoneText(snap)}`;
  }

  function leagueTeamTitle(snap) {
    if (!snap || typeof snap !== 'object') return '';
    if (snap.joined === false) return 'Team league: race once this week to join a team league.';
    if (!(Math.floor(Number(snap.place) || 0) > 0)) return 'Team league';
    const place = leaguePlaceText(snap);
    const tag = snap.tag ? `[${snap.tag}] ` : '';
    const name = snap.teamName ? `${tag}${snap.teamName}` : (tag ? tag.trim() : 'Your team');
    const members = Number(snap.members) > 0 ? ` · ${Math.floor(Number(snap.members))} members` : '';
    return `${name}: ${place} in ${snap.leagueName || 'the team league'}${members} · ${leagueZoneText(snap)} · ${leagueGapText(snap)}.`;
  }

  function leagueEndsText(endsAt, now = Date.now()) {
    const end = Number(endsAt);
    const at = Number(now);
    if (!Number.isFinite(end) || end <= 0 || !Number.isFinite(at)) return '—';
    const left = end - at;
    if (left <= 0) return 'ended';
    const minutes = Math.floor(left / 60000);
    if (minutes < 1) return 'ends now';
    if (minutes < 60) return `in ${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const restMin = minutes % 60;
    if (hours < 48) return restMin ? `in ${hours}h ${restMin}m` : `in ${hours}h`;
    const days = Math.floor(hours / 24);
    const restHours = hours % 24;
    return restHours ? `in ${days}d ${restHours}h` : `in ${days}d`;
  }

  function leagueAlertText(snap, now = Date.now()) {
    if (!snap || typeof snap !== 'object') return [];
    if (snap.joined === false) return ['Race once this week to join a league.'];
    const alerts = [];
    const end = Number(snap.endsAt);
    const current = Number(now);
    if (Number.isFinite(end) && end > 0 && Number.isFinite(current)) {
      if (end <= current) return ['This league week ended. The next read shows the new league.'];
      if (end - current <= 24 * 3600000) {
        const left = leagueEndsText(end, current).replace(/^in /, '');
        if (snap.zone === 'promote') alerts.push(`League ends in ${left}: you are in the promotion zone.`);
        else if (Number(snap.gap) > 0) alerts.push(`League ends in ${left}: ${leagueXpText(snap.gap)} XP to the promotion line.`);
        else alerts.push(`League ends in ${left}.`);
      }
    }
    if (snap.zone === 'demote' && Number(snap.stayXp) > 0) {
      const races = leagueRacesText(snap.racesToStay);
      alerts.push(`Demotion zone: ${leagueXpText(snap.stayXp)} XP to pass #${snap.stayPlace}${races ? ` (${races})` : ''}.`);
    }
    return alerts;
  }

  // Reads the standings table on /leagues as a fallback when the API call
  // fails. The page splits rows into promote, keep and drop tables; the XP
  // and speed cells are enough to rebuild the same order.
  function leagueParsePage(root, tier = 0) {
    const scope = root && typeof root.querySelectorAll === 'function' ? root : null;
    if (!scope) return null;
    let rows = [];
    try { rows = Array.from(scope.querySelectorAll('tr.table-row')); } catch { rows = []; }
    const standings = [];
    for (const row of rows) {
      if (!row || typeof row.querySelector !== 'function') continue;
      const xpCell = row.querySelector('.leagues--standings--experience');
      if (!xpCell) continue;
      const xp = Number(String(xpCell.textContent || '').replace(/,/g, '').trim());
      if (!Number.isFinite(xp)) continue;
      const playedCell = row.querySelector('.leagues--standings--played');
      const speedCell = row.querySelector('.leagues--standings--speed');
      const played = playedCell ? Number(String(playedCell.textContent || '').replace(/,/g, '').trim()) : 0;
      const speed = speedCell ? Number(String(speedCell.textContent || '').replace(/,/g, '').trim()) : 0;
      let self = false;
      try {
        self = Boolean(row.classList && row.classList.contains && row.classList.contains('is-self'));
      } catch { self = false; }
      standings.push({
        experience: Math.max(0, Math.round(xp)),
        played: Number.isFinite(played) ? Math.max(0, Math.floor(played)) : 0,
        speed: Number.isFinite(speed) ? Math.max(0, speed) : 0,
        self,
      });
    }
    if (!standings.length) return null;
    return {
      tier: Math.max(0, Math.floor(Number(tier) || 0)),
      endStamp: 0,
      standings,
    };
  }

  const leagueCaches = {
    user: { raw: null, snap: null },
    team: { raw: null, snap: null },
  };

  function leagueReadFrom(key, cache) {
    try {
      const raw = disk.get(key, '');
      if (raw === cache.raw) return cache.snap;
      cache.raw = raw;
      if (!raw) {
        cache.snap = null;
        return null;
      }
      const snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object' || !Number.isFinite(Number(snap.at))) {
        cache.snap = null;
        return null;
      }
      cache.snap = snap;
      return snap;
    } catch {
      cache.raw = null;
      cache.snap = null;
      return null;
    }
  }

  function leagueSaveTo(key, cache, snap) {
    if (!snap || typeof snap !== 'object') return null;
    const previous = leagueReadFrom(key, cache);
    if (snap.joined !== false && !snap.endsAt && previous && previous.joined !== false
      && Number(previous.tier) === Number(snap.tier) && Number(previous.endsAt) > Date.now()) {
      snap.endsAt = Number(previous.endsAt);
    }
    const text = JSON.stringify(snap);
    if (!disk.set(key, text)) return snap;
    cache.raw = text;
    cache.snap = snap;
    return snap;
  }

  function leagueRead() {
    return leagueReadFrom(KEYS.league, leagueCaches.user);
  }

  function leagueReadTeam() {
    return leagueReadFrom(KEYS.leagueTeam, leagueCaches.team);
  }

  function leagueSaveSnapshot(snap) {
    return leagueSaveTo(KEYS.league, leagueCaches.user, snap);
  }

  function leagueSaveTeamSnapshot(snap) {
    return leagueSaveTo(KEYS.leagueTeam, leagueCaches.team, snap);
  }

  function leagueSiteHost() {
    try {
      return /(^|\.)nitrotype\.com$/i.test(location.hostname);
    } catch {
      return false;
    }
  }

  function leagueSelfId() {
    try {
      const user = typeof siteUser === 'function' ? siteUser() : null;
      if (user && user.userID != null) return String(user.userID);
      const claims = typeof jwtClaims === 'function' ? jwtClaims() : null;
      if (claims && claims.sub != null) return String(claims.sub);
    } catch { /* no account read */ }
    return '';
  }

  function leagueSelfName() {
    try {
      const user = typeof siteUser === 'function' ? siteUser() : null;
      return user && user.username ? String(user.username) : '';
    } catch {
      return '';
    }
  }

  function leagueSelfTag() {
    try {
      const user = typeof siteUser === 'function' ? siteUser() : null;
      return user && user.tag ? String(user.tag).trim() : '';
    } catch {
      return '';
    }
  }

  function leagueTierFromUser() {
    try {
      const user = typeof siteUser === 'function' ? siteUser() : null;
      return Math.max(0, Math.floor(Number(user && user.leagueTier) || 0));
    } catch {
      return 0;
    }
  }

  function leagueHistoryXpPerRace() {
    try {
      if (typeof raceHistory === 'undefined' || !Array.isArray(raceHistory)) return null;
      const rows = raceHistory.filter((row) => row && Number(row.xp) > 0).slice(-10);
      if (!rows.length) return null;
      const total = rows.reduce((sum, row) => sum + Number(row.xp), 0);
      return total / rows.length;
    } catch {
      return null;
    }
  }

  let leagueLogSig = '';

  function leagueApplyActivity(activity, options = {}) {
    const previous = leagueRead();
    const at = Number(options.at) > 0 ? Math.round(Number(options.at)) : Date.now();
    const snap = leagueSnapshotFromActivity(activity, {
      at,
      selfId: options.selfId !== undefined ? options.selfId : leagueSelfId(),
      username: options.username !== undefined ? options.username : leagueSelfName(),
      tiers: options.tiers || leagueTierList(),
      fallbackXpPerRace: options.fallbackXpPerRace !== undefined
        ? options.fallbackXpPerRace : leagueHistoryXpPerRace(),
      endsAt: previous && Number(previous.endsAt) > Date.now() ? previous.endsAt : null,
    });
    if (!snap) return null;
    leagueSaveSnapshot(snap);
    const sig = snap.joined
      ? `${snap.tier}:${snap.place}:${snap.zone}`
      : `none:${snap.tier}`;
    if (sig !== leagueLogSig) {
      leagueLogSig = sig;
      if (typeof log === 'function') {
        log(snap.joined
          ? `League: ${snap.leagueName} · #${snap.place} of ${snap.total} · ${leagueZoneText(snap)}.`
          : 'League: not in a league this week yet.');
      }
    }
    if (typeof schedulePanelRefresh === 'function') schedulePanelRefresh();
    return snap;
  }

  let leagueTeamLogSig = '';

  function leagueApplyTeamActivity(activity, options = {}) {
    const previous = leagueReadTeam();
    const at = Number(options.at) > 0 ? Math.round(Number(options.at)) : Date.now();
    const selfTag = options.selfTag !== undefined ? options.selfTag : leagueSelfTag();
    const snap = leagueSnapshotFromActivity(activity, {
      at,
      team: true,
      selfTag,
      tiers: options.tiers || leagueTierList(),
      fallbackXpPerRace: options.fallbackXpPerRace !== undefined ? options.fallbackXpPerRace : null,
      endsAt: previous && Number(previous.endsAt) > Date.now() ? previous.endsAt : null,
    });
    if (!snap) return null;
    leagueSaveTeamSnapshot(snap);
    const sig = snap.joined
      ? `${snap.tier}:${snap.place}:${snap.zone}:${snap.tag}`
      : `none:${snap.tier}:${snap.tag}`;
    if (sig !== leagueTeamLogSig) {
      leagueTeamLogSig = sig;
      if (typeof log === 'function') {
        log(snap.joined
          ? `Team league: ${snap.tag ? `[${snap.tag}] ` : ''}${snap.leagueName} · #${snap.place} of ${snap.total} · ${leagueZoneText(snap)}.`
          : 'Team league: not in a team league this week yet.');
      }
    }
    if (typeof schedulePanelRefresh === 'function') schedulePanelRefresh();
    return snap;
  }

  let leagueFetchPending = false;
  let leagueLastAttemptAt = 0;
  let leagueLastError = '';
  let leagueTeamLastError = '';

  async function leagueFetchActivity(path) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutMs = Math.max(1000, Number(CONFIG.league && CONFIG.league.timeoutMs) || 8000);
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetch(path, {
        method: 'GET',
        credentials: 'include',
        headers: accountHeaders(),
        signal: controller ? controller.signal : undefined,
      });
      if (!response || !response.ok) {
        return { status: response ? response.status : 0, data: null, error: '' };
      }
      const body = await response.json();
      const data = (body && (body.results || body.data)) || body;
      if (!data || typeof data !== 'object' || !Array.isArray(data.standings)) {
        return { status: 0, data: null, error: '' };
      }
      return { status: response.status, data, error: '' };
    } catch (error) {
      return { status: 0, data: null, error: String((error && error.message) || error || 'network') };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function leagueLogReadError(prefix, result, lastError) {
    let reason = '';
    if (result.error) reason = result.error;
    else if (result.status) reason = `HTTP ${result.status}`;
    if (!reason || lastError === reason) return lastError;
    if (typeof log === 'function') log(`${prefix} read failed: ${reason}; keeping the last snapshot.`);
    return reason;
  }

  async function leagueRefresh(force = false) {
    if (!leagueSiteHost() || leagueFetchPending) return null;
    const now = Date.now();
    if (!force && now - leagueLastAttemptAt < 15000) return null;
    leagueFetchPending = true;
    leagueLastAttemptAt = now;
    try {
      const teamTag = leagueSelfTag();
      const [userResult, teamResult] = await Promise.all([
        leagueFetchActivity('/api/v2/leagues/user/activity'),
        teamTag ? leagueFetchActivity('/api/v2/leagues/team/activity') : Promise.resolve(null),
      ]);
      let snap = null;
      if (userResult.data) {
        leagueLastError = '';
        snap = leagueApplyActivity(userResult.data, { at: Date.now() });
      } else {
        leagueLastError = leagueLogReadError('League', userResult, leagueLastError);
      }
      if (teamResult) {
        if (teamResult.data) {
          leagueTeamLastError = '';
          leagueApplyTeamActivity(teamResult.data, { at: Date.now(), selfTag: teamTag });
        } else {
          leagueTeamLastError = leagueLogReadError('Team league', teamResult, leagueTeamLastError);
        }
      }
      return snap;
    } finally {
      leagueFetchPending = false;
    }
  }

  function leagueMaybeRefresh() {
    if (!leagueSiteHost() || leagueFetchPending) return;
    const now = Date.now();
    const refreshMs = Math.max(60000, Number(CONFIG.league && CONFIG.league.refreshMs) || 300000);
    const snap = leagueRead();
    const teamTag = leagueSelfTag();
    const teamSnap = teamTag ? leagueReadTeam() : null;
    const userFresh = snap && now - Number(snap.at || 0) < refreshMs;
    const teamFresh = !teamTag || (teamSnap && now - Number(teamSnap.at || 0) < refreshMs);
    if (userFresh && teamFresh) return;
    const retryMs = Math.max(30000, Number(CONFIG.league && CONFIG.league.retryMs) || 120000);
    if (leagueLastAttemptAt && now - leagueLastAttemptAt < retryMs) return;
    leagueRefresh(false);
  }

  let leagueCaptureRunning = false;

  function leagueCapturePage() {
    if (leagueCaptureRunning) return;
    leagueCaptureRunning = true;
    let tries = 0;
    const take = () => {
      const activity = leagueParsePage(document, leagueTierFromUser());
      if (!activity || !activity.tier) return false;
      return Boolean(leagueApplyActivity(activity, { at: Date.now() }));
    };
    if (take()) {
      leagueCaptureRunning = false;
      return;
    }
    const timer = setInterval(() => {
      tries += 1;
      if (take() || tries >= 20) {
        clearInterval(timer);
        leagueCaptureRunning = false;
      }
    }, 500);
    setTimeout(() => {
      clearInterval(timer);
      leagueCaptureRunning = false;
    }, 12000);
  }

  function leagueBoot() {
    if (!leagueSiteHost()) return;
    leagueRefresh(true);
    try {
      if (/^\/leagues(\/|$)/.test(location.pathname)) leagueCapturePage();
    } catch { /* no path on this page */ }
  }

  function paintLeague() {
    if (typeof leagueMaybeRefresh === 'function') leagueMaybeRefresh();
    if (typeof panel === 'undefined' || !panel || !panel.refs || !panel.refs.leagueWrap) return;
    const refs = panel.refs;
    const snap = leagueRead();
    setHidden(refs.leagueWrap, !snap);
    if (!snap) return;
    if (snap.joined === false) {
      setText(refs.leagueTag, 'not joined');
      setText(refs.leagueName, 'Weekly league');
      if (refs.leagueRows) refs.leagueRows.style.display = 'none';
      if (refs.leagueAlert) {
        refs.leagueAlert.style.display = 'none';
        refs.leagueAlert.textContent = '';
      }
      setText(refs.leagueNote, 'Race once this week to join a league. The card refreshes by itself.');
      if (refs.leagueName) setTitle(refs.leagueName, 'Weekly leagues group 30 racers in a tier. The first race of the week joins one.');
      return;
    }
    const now = Date.now();
    setText(refs.leagueTag, leaguePlaceText(snap) || '—');
    setText(refs.leagueName, snap.leagueName || snap.name || 'League');
    if (refs.leagueRows) refs.leagueRows.style.display = '';
    setText(refs.leaguePlace, leaguePlaceText(snap) || '—');
    const zoneText = leagueZoneText(snap);
    setText(refs.leagueZone, zoneText);
    if (refs.leagueZone) refs.leagueZone.dataset.zone = String(snap.zone || '');
    setText(refs.leagueGap, leagueGapText(snap));
    setText(refs.leagueXp, leagueXpText(snap.xp));
    setText(refs.leagueRaces, Number(snap.played) > 0 ? String(Math.floor(Number(snap.played))) : '—');
    setText(refs.leagueEnds, leagueEndsText(snap.endsAt, now));
    const teamSnap = leagueSelfTag() ? leagueReadTeam() : null;
    if (refs.leagueTeamRow) {
      const showTeam = Boolean(teamSnap);
      refs.leagueTeamRow.style.display = showTeam ? '' : 'none';
      if (showTeam) {
        setText(refs.leagueTeam, teamSnap.joined === false ? 'not joined' : (leagueTeamText(teamSnap) || '—'));
        setTitle(refs.leagueTeamRow, leagueTeamTitle(teamSnap));
      }
    }
    const total = Math.floor(Number(snap.total) || 0);
    const promoPlace = Math.floor(Number(snap.promoPlace) || 0);
    const demotePlace = Math.floor(Number(snap.demotePlace) || 0);
    const demotes = demotePlace > 0 && demotePlace <= total;
    if (refs.leaguePlaceRow) {
      setTitle(refs.leaguePlaceRow, `Place ${snap.place} of ${snap.total} in ${snap.leagueName}. Top ${promoPlace} promote${demotes ? `; rank ${demotePlace} and below drop` : ''}.`);
    }
    if (refs.leagueZoneRow) {
      setTitle(refs.leagueZoneRow, `Zone: ${zoneText}. Top ${promoPlace} promote.${demotes ? ` Rank ${demotePlace} and below drop.` : ' This league does not demote.'}`);
    }
    let gapTip = 'Gap to the promotion line.';
    if (snap.zone === 'promote') {
      gapTip = snap.cushion !== null && snap.cushion !== undefined
        ? `You are ${leagueXpText(snap.cushion)} XP ahead of #${snap.cushionPlace}, the first place outside the promotion zone.`
        : 'You are inside the promotion zone.';
    } else if (snap.zone === 'demote') {
      gapTip = Number(snap.stayXp) > 0
        ? `${leagueXpText(snap.stayXp)} XP to pass #${snap.stayPlace} and leave the demotion zone${snap.xpPerRace ? ` (about ${snap.xpPerRace} XP per race)` : ''}.`
        : 'You are in the demotion zone.';
    } else if (snap.gap !== null && snap.gap !== undefined) {
      gapTip = `${leagueXpText(snap.gap)} XP behind #${promoPlace}, the last promotion place${snap.xpPerRace ? ` (about ${snap.xpPerRace} XP per race)` : ''}.`;
    }
    if (refs.leagueGapRow) setTitle(refs.leagueGapRow, gapTip);
    if (refs.leagueEndsRow) {
      let endsTip = 'League end time is not known yet.';
      if (Number(snap.endsAt) > 0) {
        try {
          endsTip = `League week ends ${new Date(Number(snap.endsAt)).toLocaleString('en-US')}.`;
        } catch { /* bad date */ }
      }
      setTitle(refs.leagueEndsRow, endsTip);
    }
    if (refs.leagueName) {
      setTitle(refs.leagueName, `${snap.leagueName}: weekly XP counts toward your league place. Top ${promoPlace} promote.`);
    }
    const alerts = leagueAlertText(snap, now);
    if (refs.leagueAlert) {
      refs.leagueAlert.textContent = alerts.join(' ');
      refs.leagueAlert.style.display = alerts.length ? '' : 'none';
    }
    setText(refs.leagueNote, `auto · updated ${elapsedText(snap.at, true)}`);
  }

  try {
    window.__ntaDebug = window.__ntaDebug || {};
    window.__ntaDebug.leagueSnapshot = (activity, options) => leagueSnapshotFromActivity(activity, options || {});
    window.__ntaDebug.leagueApply = (activity, options) => leagueApplyActivity(activity, options || {});
    window.__ntaDebug.leagueRead = () => leagueRead();
    window.__ntaDebug.leagueTeamSnapshot = (activity, options) => leagueSnapshotFromActivity(activity, Object.assign({ team: true }, options || {}));
    window.__ntaDebug.leagueTeamApply = (activity, options) => leagueApplyTeamActivity(activity, options || {});
    window.__ntaDebug.leagueTeamRead = () => leagueReadTeam();
    window.__ntaDebug.leaguePaint = () => paintLeague();
    window.__ntaDebug.leagueParse = (root, tier) => leagueParsePage(root, tier);
    window.__ntaDebug.leagueRefresh = (force) => leagueRefresh(force);
  } catch { /* no window in unit tests */ }
