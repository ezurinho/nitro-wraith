  /* --------------------------------------------------------------------------
   * Season tracker
   *
   * The /season page renders the active tier in React. The state does not
   * travel in the HTML (it is a shell), so the snapshot is taken THERE, where
   * the DOM is already hydrated, and saved so the race panel reads it later.
   * The exact XP comes from the component props; if React changes shape, the
   * parser keeps the visible tier and percentage instead of inventing them.
   * ------------------------------------------------------------------------ */
  function seasonClean(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function seasonFiberProps(node) {
    if (!node) return null;
    let fiber = null;
    try {
      const key = Object.keys(node).find((name) => name.startsWith('__reactFiber$'));
      fiber = key ? node[key] : null;
    } catch {
      return null;
    }
    for (let depth = 0; depth < 30 && fiber; depth++) {
      const props = fiber.memoizedProps;
      if (props && typeof props === 'object'
        && props.userSeasonExperience !== null && props.userSeasonExperience !== undefined
        && Number.isFinite(Number(props.userSeasonExperience))) {
        return props;
      }
      fiber = fiber.return;
    }
    return null;
  }

  function seasonDateRange(text, now = Date.now()) {
    const match = String(text || '').match(/([A-Z][a-z]{2})\s+(\d{1,2})\s*[-–]\s*([A-Z][a-z]{2})\s+(\d{1,2})/);
    if (!match) return { endsAt: null, endsText: '' };
    const year = new Date(now).getFullYear();
    const start = Date.parse(`${match[1]} ${match[2]}, ${year} 00:00:00`);
    let endsAt = Date.parse(`${match[3]} ${match[4]}, ${year} 23:59:59`);
    if (!Number.isFinite(start) || !Number.isFinite(endsAt)) return { endsAt: null, endsText: '' };
    if (endsAt < start) endsAt = Date.parse(`${match[3]} ${match[4]}, ${year + 1} 23:59:59`);
    return {
      endsAt: Number.isFinite(endsAt) ? endsAt : null,
      endsText: `${match[3]} ${match[4]}`,
    };
  }

  function parseSeasonPage(root = document) {
    const scope = root && typeof root.querySelector === 'function' ? root : document;
    const card = scope.querySelector('.seasonReward.is-selected, .seasonReward--free.is-selected');
    if (!card) return null;

    const tier = Number(seasonClean((card.querySelector('.seasonReward-tier') || {}).textContent));
    if (!Number.isFinite(tier) || tier <= 0) return null;

    const fill = card.querySelector('.prog-barFill') || card.querySelector('.prog-points');
    const rawProgress = fill ? (fill.style.width || fill.style.left || '') : '';
    const progress = Number.parseFloat(rawProgress);
    const props = seasonFiberProps(card.querySelector('.prog-points') || card) || {};

    const rawXp = props.userSeasonExperience;
    const xp = rawXp !== null && rawXp !== undefined && Number.isFinite(Number(rawXp))
      ? Math.max(0, Math.round(Number(rawXp)))
      : null;
    const rawNext = props.experience;
    const nextXp = rawNext !== null && rawNext !== undefined && Number.isFinite(Number(rawNext))
      ? Math.max(0, Math.round(Number(rawNext)))
      : null;
    const season = props.season && typeof props.season === 'object' ? props.season : {};
    const seasonID = season.seasonID !== null && season.seasonID !== undefined && Number.isFinite(Number(season.seasonID))
      ? Number(season.seasonID)
      : null;

    const nameNode = scope.querySelector('.season-header h1, .season-head h1, h1');
    const seasonName = seasonClean(nameNode && nameNode.textContent)
      || seasonClean((scope.querySelector('.seasonTeaser') || {}).textContent)
      || 'Season';
    const teaser = scope.querySelector('.seasonTeaser');
    const dates = seasonDateRange(teaser && teaser.textContent);

    const boot = seasonBoot();
    const levels = boot.levels || SEASON_LEVELS_DEFAULT;
    const totalRewards = Math.max(1, Math.floor(Number(boot.active && boot.active.totalRewards) || 35));
    const computed = xp !== null ? seasonTierForXp(xp, levels, totalRewards) : null;
    return {
      v: 2,
      at: Date.now(),
      auto: false,
      source: 'page',
      seasonID,
      seasonName,
      // The selected prize is NEXT, not the current tier: with 76,701
      // XP the page marks T7 at 90,000 and the current level is T6 (70,000).
      tier: computed ? computed.tier : Math.max(1, tier - 1),
      nextTier: computed ? computed.nextTier : tier,
      progress: computed
        ? Math.round(computed.progress)
        : (Number.isFinite(progress)
          ? Math.max(0, Math.min(100, progress))
          : Math.max(0, Math.min(100, Number(props.progress) || 0))),
      xp,
      currentXp: computed ? computed.currentXp : null,
      nextXp: computed ? computed.nextXp : nextXp,
      levels,
      totalRewards,
      endsAt: dates.endsAt,
      endsText: dates.endsText,
    };
  }

  const SEASON_LEVELS_DEFAULT = {
    startingLevels: 3,
    experiencePerStartingLevel: 10000,
    experiencePerAchievementLevel: 20000,
    experiencePerExtraLevels: 40000,
    extraLevelReward: 100000,
  };
  let seasonUserAt = 0;

  // The level config and the active season already come in the bootstrap of
  // any Nitro Type page. The race framework also has it,
  // so there is no need to open /season to know the thresholds.
  function seasonBoot() {
    try {
      if (typeof window.NTBOOTSTRAP !== 'function') return {};
      const data = window.NTBOOTSTRAP();
      if (!data || typeof data !== 'object') return {};
      const list = Array.isArray(data.ACTIVE_SEASONS) ? data.ACTIVE_SEASONS : [];
      const now = Date.now() / 1000;
      const active = list.find((item) => item
        && Number(item.startStamp) <= now && Number(item.endStamp) > now) || list[0] || null;
      return {
        active,
        levels: data.SEASON_LEVELS && typeof data.SEASON_LEVELS === 'object' ? data.SEASON_LEVELS : null,
      };
    } catch {
      return {};
    }
  }

  // XP of the threshold of a level. With the actual config: 1=0, 2=10k, 3=20k, 4=30k,
  // 5=50k, 6=70k, 7=90k... which is exactly what the page says.
  function seasonLevelXp(level, levels = SEASON_LEVELS_DEFAULT) {
    const start = Math.max(1, Math.floor(Number(levels.startingLevels) || 3));
    const startCost = Math.max(0, Number(levels.experiencePerStartingLevel) || 10000);
    const achCost = Math.max(0, Number(levels.experiencePerAchievementLevel) || 20000);
    const n = Math.max(1, Math.floor(Number(level) || 1));
    if (n <= start) return (n - 1) * startCost;
    return start * startCost + (n - start - 1) * achCost;
  }

  function seasonTierForXp(xp, levels = SEASON_LEVELS_DEFAULT, totalRewards = 35) {
    const value = Math.max(0, Math.floor(Number(xp) || 0));
    const max = Math.max(1, Math.floor(Number(totalRewards) || 35));
    let tier = 1;
    while (tier < max && value >= seasonLevelXp(tier + 1, levels)) tier += 1;

    const currentXp = seasonLevelXp(tier, levels);
    const nextXp = tier < max ? seasonLevelXp(tier + 1, levels) : null;
    const span = nextXp === null ? 0 : nextXp - currentXp;
    const progress = span > 0
      ? Math.max(0, Math.min(100, ((value - currentXp) / span) * 100))
      : 100;
    return { tier, nextTier: nextXp === null ? null : tier + 1, currentXp, nextXp, progress };
  }

  function seasonEndText(stamp) {
    const value = Number(stamp);
    if (!Number.isFinite(value) || value <= 0) return '';
    try {
      return new Date(value * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  }

  // The season XP the game persists in `persist:nt`. It is not
  // playerExperience (lifetime): this is the `experience` the server uses for the
  // active prize. It can come as an object or as JSON nested in `user`.
  // `persist:nt` is the whole site state (tens or hundreds of KB). A JSON.parse
  // every 5 s is noticeable on the main thread, and the panel only needs to know
  // whether XP changed. It searches the raw text, just like the Season snapshot:
  // if the game writes again, the text changes and is reread.
  let userCacheRaw = null;
  let userCacheXp = null;

  function seasonUserXp() {
    const raw = disk.get(KEYS.ntUser, '');
    if (raw === userCacheRaw) return userCacheXp;
    userCacheRaw = raw;
    perfCounters.userParses += raw ? 1 : 0;
    userCacheXp = raw ? parseNtUserXp(raw) : null;
    return userCacheXp;
  }

  // The card is repainted every 500 ms and this would run JSON.parse on every
  // tick. There is a cache for the raw localStorage text: if the snapshot changes
  // (another tab, seasonRefreshFromUser), the text changes and is read again.
  let seasonCacheRaw = null;
  let seasonCacheSnap = null;

  function seasonRead() {
    try {
      const raw = disk.get(KEYS.season, '');
      if (raw === seasonCacheRaw) return seasonCacheSnap;
      seasonCacheRaw = raw;
      if (!raw) {
        seasonCacheSnap = null;
        return null;
      }
      const snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object' || !Number.isFinite(Number(snap.tier))) {
        seasonCacheSnap = null;
        return null;
      }

      // Snapshots from 7.51.0 saved the selected prize tier (the next one). They are
      // normalized to the current level without another visit, and the migration is
      // saved so the calculation does not repeat on every tick.
      let migrated = false;
      if (!Number.isFinite(Number(snap.nextTier)) && Number.isFinite(Number(snap.xp))) {
        const levels = snap.levels && typeof snap.levels === 'object'
          ? snap.levels : SEASON_LEVELS_DEFAULT;
        const total = Math.max(1, Math.floor(Number(snap.totalRewards) || 35));
        const computed = seasonTierForXp(snap.xp, levels, total);
        snap.tier = computed.tier;
        snap.nextTier = computed.nextTier;
        snap.progress = Math.round(computed.progress);
        snap.currentXp = computed.currentXp;
        if (computed.nextXp !== null) snap.nextXp = computed.nextXp;
        migrated = true;
      }
      if (migrated) {
        const text = JSON.stringify(snap);
        disk.set(KEYS.season, text);
        seasonCacheRaw = text;
      }
      seasonCacheSnap = snap;
      return snap;
    } catch {
      seasonCacheRaw = null;
      seasonCacheSnap = null;
      return null;
    }
  }

  // Update the card with the XP the game already saves after each race, without
  // an iframe, a tab, or waiting for someone to open Season.
  function seasonRefreshFromUser(force = false) {
    const now = Date.now();
    if (!force && now - seasonUserAt < 5000) return seasonRead();
    seasonUserAt = now;

    const xp = seasonUserXp();
    if (xp === null) return seasonRead();

    const boot = seasonBoot();
    const active = boot.active;
    let snap = seasonRead();

    // A new season resets XP: the old snapshot cannot override it.
    if (snap && active && snap.seasonID && Number(snap.seasonID) !== Number(active.seasonID)) snap = null;
    // If storage is newer than the snapshot, XP is not moved backwards.
    if (!force && snap && Number.isFinite(Number(snap.xp)) && xp < Number(snap.xp)) return snap;

    const levels = boot.levels || (snap && snap.levels) || SEASON_LEVELS_DEFAULT;
    const totalRewards = Math.max(1, Math.floor(
      Number(active && active.totalRewards) || Number(snap && snap.totalRewards) || 35,
    ));
    const computed = seasonTierForXp(xp, levels, totalRewards);
    const seasonID = Number(active && active.seasonID) || Number(snap && snap.seasonID) || null;
    const seasonName = (active && active.name) || (snap && snap.seasonName) || 'Season';
    const endsAt = Number(active && active.endStamp)
      ? Number(active.endStamp) * 1000
      : (snap && snap.endsAt) || null;
    const endsText = (active && seasonEndText(active.endStamp)) || (snap && snap.endsText) || '';

    const next = {
      v: 2,
      at: now,
      auto: true,
      source: 'user',
      seasonID,
      seasonName,
      tier: computed.tier,
      nextTier: computed.nextTier,
      progress: Math.round(computed.progress),
      xp,
      currentXp: computed.currentXp,
      nextXp: computed.nextXp,
      levels,
      totalRewards,
      endsAt,
      endsText,
    };

    if (snap && snap.auto && snap.tier === next.tier && snap.nextTier === next.nextTier
      && snap.xp === next.xp && snap.seasonName === next.seasonName
      && snap.endsAt === next.endsAt) {
      return snap;
    }

    if (!disk.set(KEYS.season, JSON.stringify(next))) return snap || next;
    if (panel && panel.refs) panel.seasonSig = '';
    return next;
  }

  function seasonXpText(value) {
    return Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))).toLocaleString() : '—';
  }

  // "1.2k" / "950": Rhythm and projection fit in one row of the panel.
  function seasonXpShort(value) {
    const n = Math.max(0, Math.round(Number(value) || 0));
    if (n < 1000) return String(n);
    const k = n / 1000;
    return `${Math.round(k)}k`;
  }

  // XP per active day over the last week. The current day does not count: a
  // half-finished day has half its XP and would sink the average. Only when no day
  // has closed is today used. Without XP it returns null and the row invents
  // nothing.
  function seasonDailyXp(days = 7) {
    const cutoff = Date.now() - Math.max(1, days) * 86400000;
    const todayDate = todayKey();
    const byDate = new Map();
    for (const day of dayHistoryRead()) {
      const at = Date.parse(`${day.date}T12:00:00`);
      if (!Number.isFinite(at) || at < cutoff || !(Number(day.xp) > 0)) continue;
      if (day.date === todayDate) continue;
      byDate.set(day.date, Number(day.xp));
    }
    if (!byDate.size) {
      const today = todayRead();
      // The current day only counts as a full day if it lasts at least 4 hours:
      // 10 minutes of running would overestimate the pace and claim the prize is
      // closer than it is.
      const first = Number(today.firstAt) || 0;
      const age = first > 0 ? Date.now() - first : 0;
      if (Number(today.xp) > 0 && age >= 4 * 3600000) byDate.set(today.date, Number(today.xp));
    }
    if (!byDate.size) return null;
    const total = [...byDate.values()].reduce((sum, value) => sum + value, 0);
    return { days: byDate.size, xp: total, perDay: Math.round(total / byDate.size) };
  }

  // Projection to the end of the season at the real pace. `needed` is the
  // minimum daily XP to reach the next prize before it ends.
  function seasonPace(snap, now = Date.now()) {
    if (!snap || !Number.isFinite(Number(snap.xp)) || !Number.isFinite(Number(snap.nextXp))) return null;
    const left = Math.max(0, Number(snap.nextXp) - Number(snap.xp));
    if (left <= 0) {
      return { status: 'done', left: 0, daysLeft: null, perDay: null, projected: null, needed: 0, short: 0 };
    }
    if (!Number.isFinite(Number(snap.endsAt)) || Number(snap.endsAt) <= 0) {
      return { status: 'unknown', left, daysLeft: null, perDay: null, projected: null, needed: 0, short: 0 };
    }

    const daysLeft = Math.max(0, Math.ceil((Number(snap.endsAt) - now) / 86400000));
    if (daysLeft <= 0) {
      return { status: 'over', left, daysLeft: 0, perDay: null, projected: 0, needed: 0, short: left };
    }

    const daily = seasonDailyXp();
    if (!daily) {
      return {
        status: 'unknown', left, daysLeft, perDay: null, projected: null,
        needed: Math.ceil(left / daysLeft), short: 0,
      };
    }

    const projected = Math.round(daily.perDay * daysLeft);
    return {
      status: projected >= left ? 'ontrack' : 'short',
      left,
      daysLeft,
      perDay: daily.perDay,
      projected,
      needed: Math.ceil(left / daysLeft),
      short: Math.max(0, left - projected),
    };
  }

  // XP average per race over the last ten: the only honest basis for "how many
  // races are left?" Without history it falls back to today's summary.
  function seasonXpPerRace() {
    let list = [];
    try { list = JSON.parse(disk.get(KEYS.history, '[]')); } catch { list = []; }
    const xp = (Array.isArray(list) ? list : [])
      .map((race) => Number(race && race.xp))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (xp.length) return Math.max(1, Math.round(xp.reduce((sum, value) => sum + value, 0) / xp.length));
    const today = todayRead();
    if (today.races > 0 && today.xp > 0) return Math.max(1, Math.round(today.xp / today.races));
    return null;
  }

  // The same phrases for the card and the garage: one place decides when there
  // is a rush (three days or less, under 5k XP or a low pace).
  function seasonAlertText(snap) {
    if (!snap) return [];
    const alerts = [];
    const xp = Number(snap.xp);
    const nextXp = Number(snap.nextXp);
    const left = Number.isFinite(xp) && Number.isFinite(nextXp) ? Math.max(0, nextXp - xp) : null;
    let daysLeft = null;
    if (Number.isFinite(Number(snap.endsAt)) && Number(snap.endsAt) > 0) {
      daysLeft = Math.ceil((Number(snap.endsAt) - Date.now()) / 86400000);
    }
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 3) {
      alerts.push(daysLeft === 0 ? 'Season ends today' : `Season ends in ${daysLeft}d`);
    }
    if (left !== null && left > 0 && left < 5000) {
      alerts.push(`${left.toLocaleString()} XP to next reward`);
    }
    const pace = seasonPace(snap);
    if (pace && pace.status === 'short' && pace.daysLeft >= 1 && pace.needed > 0) {
      alerts.push(`≈ ${seasonXpShort(pace.needed)} XP/day to reach T${Number(snap.nextTier) || 'next'}`);
    }
    return alerts;
  }

  let seasonPaintAt = 0;

  function paintSeason(force = false) {
    if (!panel.refs || !panel.refs.seasonName) return;
    const snap = seasonRead();
    // A cheap signature avoids calculating pace and reading history on every panel
    // tick. With equal data it is enough to refresh every 15 s (the daily rate does
    // not change from tick to tick); if new XP arrives, `snap.at` changes and the
    // card is repainted immediately.
    const baseSig = snap
      ? `${snap.at}|${snap.tier}|${snap.nextTier}|${snap.progress}|${snap.xp}|${snap.nextXp}|${snap.endsAt}`
      : 'empty';
    const now = Date.now();
    if (!force && panel.seasonBaseSig === baseSig && now - seasonPaintAt < 15000) return;
    panel.seasonBaseSig = baseSig;
    seasonPaintAt = now;

    const pace = seasonPace(snap);
    const perRace = seasonXpPerRace();
    const leftToNext = snap && Number.isFinite(Number(snap.xp)) && Number.isFinite(Number(snap.nextXp))
      ? Math.max(0, Number(snap.nextXp) - Number(snap.xp))
      : null;
    const racesLeft = leftToNext !== null && perRace ? Math.ceil(leftToNext / perRace) : null;
    const sig = snap
      ? `${snap.at}|${snap.tier}|${snap.nextTier}|${snap.progress}|${snap.xp}|${snap.nextXp}|${snap.endsAt}|${pace ? `${pace.status}:${pace.perDay}` : '-'}|${racesLeft}`
      : 'empty';
    if (panel.seasonSig === sig) return;
    panel.seasonSig = sig;

    if (panel.refs.seasonAlert) {
      panel.refs.seasonAlert.style.display = 'none';
      panel.refs.seasonAlert.textContent = '';
    }

    const empty = !snap;
    if (panel.refs.seasonCard) panel.refs.seasonCard.classList.toggle('is-empty', empty);
    if (empty) {
      setText(panel.refs.seasonTag, 'no snapshot');
      setText(panel.refs.seasonName, 'Season');
      setText(panel.refs.seasonTier, '—');
      setText(panel.refs.seasonXp, '—');
      setText(panel.refs.seasonNext, '—');
      setText(panel.refs.seasonRaces, '—');
      setText(panel.refs.seasonPace, '—');
      setText(panel.refs.seasonEnds, '—');
      setText(panel.refs.seasonNote, 'Waiting for your account XP...');
      if (panel.refs.seasonFill) panel.refs.seasonFill.style.transform = 'scaleX(0)';
      return;
    }

    const progress = Math.max(0, Math.min(100, Number(snap.progress) || 0));
    const xp = snap.xp !== null && snap.xp !== undefined && Number.isFinite(Number(snap.xp)) ? Number(snap.xp) : null;
    const nextXp = snap.nextXp !== null && snap.nextXp !== undefined && Number.isFinite(Number(snap.nextXp)) ? Number(snap.nextXp) : null;
    const tier = Number(snap.tier);

    setText(panel.refs.seasonTag, `T${tier} · ${Math.round(progress)}%`);
    setText(panel.refs.seasonName, snap.seasonName || 'Season');
    setText(panel.refs.seasonTier, `T${tier}`);
    setText(panel.refs.seasonXp, xp !== null && nextXp !== null
      ? `${seasonXpText(xp)} / ${seasonXpText(nextXp)} XP`
      : (xp !== null ? `${seasonXpText(xp)} XP` : '—'));

    const left = xp !== null && nextXp !== null ? Math.max(0, nextXp - xp) : null;
    setText(panel.refs.seasonNext, left !== null
      ? `${seasonXpText(left)} XP to go`
      : (nextXp !== null ? `at ${seasonXpText(nextXp)} XP` : '—'));

    // How many races fit at that XP pace, using the average of the last ten.
    // Without history it cannot invent: it shows a placeholder.
    setText(panel.refs.seasonRaces, racesLeft !== null ? `≈ ${racesLeft} races` : '—');
    if (panel.refs.seasonRaces) {
      setTitle(panel.refs.seasonRaces, racesLeft !== null
        ? `${seasonXpText(left)} XP left at about ${seasonXpText(perRace)} XP per race in the last races.`
        : 'Run a race to estimate how many races the next reward needs.');
    }

    // The actual pace of the week, projected over the remaining days: it says
    // whether the next prize is within reach and how much is left per day if not.
    let paceText = '—';
    let paceTitle = 'No daily XP yet: run a few races to project the season.';
    if (pace && pace.status === 'done') {
      paceText = 'max tier';
      paceTitle = 'Every reward of this season is already unlocked.';
    } else if (pace && pace.status === 'over') {
      paceText = 'season over';
      paceTitle = 'The season already ended; this card keeps the last snapshot.';
    } else if (pace && pace.status === 'ontrack') {
      paceText = `${seasonXpShort(pace.perDay)}/day · on pace`;
      paceTitle = `${seasonXpShort(pace.perDay)} XP/day over ${pace.daysLeft}d projects ${seasonXpShort(pace.projected)} XP: the next reward is in reach.`;
    } else if (pace && pace.status === 'short') {
      paceText = `${seasonXpShort(pace.perDay)}/day · ${seasonXpShort(pace.short)} short`;
      paceTitle = `${seasonXpShort(pace.left)} XP left in ${pace.daysLeft}d: ${seasonXpShort(pace.perDay)}/day projects ${seasonXpShort(pace.projected)}, ${seasonXpShort(pace.short)} short of the next reward.`;
    }
    setText(panel.refs.seasonPace, paceText);
    if (panel.refs.seasonPace) setTitle(panel.refs.seasonPace, paceTitle);

    let ends = snap.endsText ? `ends ${snap.endsText}` : '—';
    let daysLeft = null;
    if (snap.endsAt !== null && snap.endsAt !== undefined && Number.isFinite(Number(snap.endsAt))) {
      daysLeft = Math.ceil((Number(snap.endsAt) - Date.now()) / 86400000);
      if (daysLeft <= 0) ends = 'ended';
      else if (daysLeft <= 30) ends += ` · ${daysLeft}d`;
    }
    setText(panel.refs.seasonEnds, ends);
    setText(panel.refs.seasonNote, snap.auto
      ? 'auto · account XP'
      : `snapshot ${elapsedText(snap.at, true)} · open Season to refresh`);
    if (panel.refs.seasonFill) {
      const scale = `scaleX(${(progress / 100).toFixed(4)})`;
      if (panel.refs.seasonFill.style.transform !== scale) panel.refs.seasonFill.style.transform = scale;
    }

    // It only warns when there is a real rush: three days or less of the season,
    // less than 5,000 XP for the next prize or a pace that is not enough.
    const alerts = seasonAlertText(snap);
    if (panel.refs.seasonAlert) {
      panel.refs.seasonAlert.textContent = alerts.join(' · ');
      panel.refs.seasonAlert.style.display = alerts.length ? '' : 'none';
    }
  }

  function captureSeasonPage() {
    let saved = false;
    const take = () => {
      const snap = parseSeasonPage(document);
      if (!snap) return false;
      try {
        disk.set(KEYS.season, JSON.stringify(snap));
      } catch {
        return false;
      }
      if (!saved) {
        saved = true;
        log(`Season captured: ${snap.seasonName}, T${snap.tier}${snap.nextTier ? ` (next T${snap.nextTier})` : ''}, ${snap.xp === null ? 'XP unknown' : `${snap.xp.toLocaleString()} XP`}.`);
      }
      return true;
    };

    if (take()) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (take() || tries >= 20) clearInterval(timer);
    }, 500);
    setTimeout(() => clearInterval(timer), 12000);
  }

  // Context is a derivation of the actual state, not a second driver.
  // Precedence matters: a blocked account should not merely look stopped, and a
  // break takes precedence over any garage wait.
  function derivePanelContext(input = {}) {
    const now = Number(input.now) || Date.now();
    if (input.banned) {
      return { key: 'banned', title: 'Account blocked', detail: 'Clear the ban in the garage before racing again.', pill: 'BAN' };
    }
    if (input.offline) {
      return { key: 'offline', title: 'Waiting for network', detail: 'The queue resumes when the connection returns.', pill: 'OFFLINE' };
    }
    if (Number(input.blockedUntil) > now) {
      const left = Math.max(1, Math.ceil((Number(input.blockedUntil) - now) / 60000));
      return { key: 'blocked', title: 'Cooling down', detail: `Site block clears in about ${left} min.`, pill: 'BLOCKED' };
    }
    if (input.stopped) {
      return { key: 'stopped', title: 'Stopped', detail: input.reason || 'Press Resume when you are ready.', pill: 'STOPPED' };
    }
    if (input.stopAfterRace) {
      return { key: 'stopped', title: 'Stopping after this race', detail: 'The current race finishes before the queue stops.', pill: 'PENDING' };
    }
    if (Number(input.breakUntil) > now) {
      const left = Math.max(1, Math.ceil((Number(input.breakUntil) - now) / 60000));
      return { key: 'break', title: 'Taking a human break', detail: `Next race in about ${left} min.`, pill: 'BREAK' };
    }
    if (input.paused) {
      return { key: 'paused', title: 'Typing paused', detail: 'Resume now or wait for the short auto-resume.', pill: 'PAUSED' };
    }
    if (input.typing) {
      return { key: 'running', title: 'Race in progress', detail: 'Pace and accuracy are following this account.', pill: 'LIVE' };
    }
    if (input.activeGate) {
      return { key: 'scheduled', title: 'Outside active hours', detail: `The queue opens at ${input.activeGate.nextText || 'the next window'}.`, pill: 'SCHEDULED' };
    }
    if (input.dailyReached || input.limitReached) {
      return { key: 'limit', title: 'Session complete', detail: input.reason || 'A fresh session is ready when you resume.', pill: 'LIMIT' };
    }
    return { key: 'waiting', title: 'Ready when you are', detail: 'The queue is waiting for the next race.', pill: 'AUTO' };
  }

  function currentPanelContext() {
    const now = Date.now();
    return derivePanelContext({
      now,
      banned: terminalBanActive(),
      offline: !onlineNow(),
      blockedUntil: siteBlockedUntil(),
      stopped: session.stopped,
      stopAfterRace: session.stopAfterRace,
      breakUntil: session.breakUntil,
      paused: session.paused,
      typing: session.typing,
      activeGate: activeGate(now),
      dailyReached: dailyLimitReached(),
      limitReached: limitReached(),
      reason: capReason(),
    });
  }

  function paintPanelContext(context) {
    if (!panel.root || !panel.refs.contextBanner) return;
    const next = context || currentPanelContext();
    if (panel.root.dataset.context !== next.key) panel.root.dataset.context = next.key;
    if (panel.refs.contextBanner.dataset.context !== next.key) panel.refs.contextBanner.dataset.context = next.key;
    setText(panel.refs.contextTitle, next.title);
    setText(panel.refs.contextDetail, next.detail);
  }

  // The only thing visible with the panel folded. The rest of the panel stays as
  // is and is fully repainted when expanded, not on every beat.
  function paintPanelActions() {
    const pauseLeft = session.paused && session.pauseEndsAt
      ? Math.max(0, Math.ceil((session.pauseEndsAt - Date.now()) / 1000))
      : 0;
    setText(panel.refs.toggle, session.paused
      ? (pauseLeft ? `Resume · ${pauseLeft}` : 'Resume')
      : 'Pause');
    if (panel.refs.toggle && panel.refs.toggle.disabled !== session.stopped) {
      panel.refs.toggle.disabled = session.stopped;
    }
    if (panel.refs.stop) {
      const pending = session.stopAfterRace ? 'true' : 'false';
      if (panel.refs.stop.dataset.pending !== pending) panel.refs.stop.dataset.pending = pending;
      setText(panel.refs.stop, session.stopped ? 'Resume' : 'Stop');
      const title = session.stopped && terminalBanActive()
        ? 'Account banned: clear the stop in the garage before racing again'
        : session.stopped
          ? 'Resume now · Alt+A (daily budget and active hours still apply)'
          : 'Stop after the current race · Alt+S';
      if (panel.refs.stop.title !== title) setTitle(panel.refs.stop, title);
      if (panel.refs.stop.disabled !== false) panel.refs.stop.disabled = false;
    }
  }

  // While waiting there is no race to follow: 2 s is enough for the clock and the
  // state. During typing it returns to 1 s so the panel does not miss a visible
  // race change. Live reading (WPM, accuracy, clock and progress) runs separately
  // at 4 Hz: these two seconds are for the full cards, not the scoreboard.
  function panelPaintEveryMs() {
    return session.typing ? 1000 : 2000;
  }

  // Short window of accepted characters: measures the pace of NOW, not the
  // race average. It is sampled from the 250 ms heartbeat and never touches the
  // game state or reads the DOM again.
  const LIVE_PACE_WINDOW_MS = 6000;
  const LIVE_PACE_MIN_MS = 3000;
  const LIVE_PACE_MIN_CHARS = 3;
  let liveRecentSamples = [];
  let liveRecentKey = '';

  // Pure: the two figures come from the same sample window, so the WPM
  // and recent accuracy always describe the same characters. The
  // accuracy uses the game formula (errors / keystrokes) and not the accumulated one.
  function liveRecentFrom(samples) {
    if (!Array.isArray(samples) || samples.length < 2) return null;
    const first = samples[0];
    const end = samples[samples.length - 1];
    const minutes = (end.at - first.at) / 60000;
    const typed = end.typed - first.typed;
    if (!(minutes > 0) || minutes < LIVE_PACE_MIN_MS / 60000) return null;
    if (!(typed >= LIVE_PACE_MIN_CHARS)) return null;
    const errors = end.errors - first.errors;
    return {
      pace: (typed / 5) / minutes,
      accuracy: Number.isFinite(errors)
        ? clamp((1 - errors / typed) * 100, 0, 100)
        : null,
    };
  }

  function liveRecentNow(now = Date.now()) {
    const key = `${session.startedAt}:${session.endedAt}`;
    if (key !== liveRecentKey) {
      liveRecentKey = key;
      liveRecentSamples = [];
    }
    const typed = Math.max(0, session.chars - session.nitroChars);
    const errors = Math.max(0, Number(session.errors) || 0);
    // After a pause longer than the window the old sample does not drag: the new
    // streak starts from the first key accepted when you return.
    if (liveRecentSamples.length
      && now - liveRecentSamples[liveRecentSamples.length - 1].at > LIVE_PACE_WINDOW_MS) {
      liveRecentSamples = [];
    }
    const last = liveRecentSamples[liveRecentSamples.length - 1];
    if (!last || last.typed !== typed || last.errors !== errors) {
      liveRecentSamples.push({ at: now, typed, errors });
    }
    const horizon = now - LIVE_PACE_WINDOW_MS;
    while (liveRecentSamples.length > 2 && liveRecentSamples[0].at < horizon) liveRecentSamples.shift();
    return liveRecentFrom(liveRecentSamples);
  }

  function paintLiveNumbers(measured, wpm, acc, siteSourced = false) {
    const showSite = Boolean(measured && siteSourced);
    // Realised WPM of this race from the typed characters and the race clock,
    // next to the fixed target. Outside 5% is said in words on the row.
    const realised = typeof wpmNow === 'function' ? wpmNow() : 0;
    const raceTarget = sessionTargetWpm();
    setText(panel.refs.raceRealised, realised > 0 ? wpmInt(realised) : '—');
    const outside = realised > 0 && raceTarget > 0 && Math.abs(realised - raceTarget) > raceTarget * 0.05;
    const misses = session.typing && !session.endedAt ? session.missStreak | 0 : 0;
    const recentNow = liveRecentNow();
    const drop = recentNow ? paceDropPct(recentNow.pace, raceTarget) : null;
    const paceNote = drop !== null
      ? `pace -${drop}%`
      : realised > 0
        ? (raceTarget > 0 ? (outside ? `outside ±5% of ${raceTarget}` : `in band of ${raceTarget}`) : 'measured')
        : 'waiting for keys';
    setText(panel.refs.raceRealisedNote, misses > 0 ? `${paceNote} · ${missRunText(misses)}` : paceNote);
    if (panel.refs.raceRealisedNote) {
      const state = drop !== null || misses >= 3 ? 'warn' : realised > 0 ? (outside ? 'warn' : 'ok') : 'idle';
      if (panel.refs.raceRealisedNote.dataset.state !== state) {
        panel.refs.raceRealisedNote.dataset.state = state;
      }
      setTitle(panel.refs.raceRealisedNote, drop !== null
        ? `Recent pace is ${drop}% under the ${raceTarget} WPM target. Keep the next keys steady; the target does not change.`
        : misses > 0
          ? `Wrong keys in a row: ${misses}. Worst this race: ${session.missWorst | 0}. A correct key clears the run.`
          : 'Realised pace against the target for this race. The band is five percent either side.');
    }
    flashValue(panel.refs.live, showSite ? wpmInt(wpm) : '—');
    flashValue(panel.refs.acc, showSite ? `${Math.round(acc)}%` : '—');
    setText(panel.refs.liveWpmLabel, 'site wpm');
    setGood(panel.refs.live, showSite ? wpm >= sessionTargetWpm() * 0.95 : null);
    setGood(panel.refs.acc, showSite ? Math.round(acc) >= Math.round(sessionTargetAccuracy()) : null);
    setTitle(panel.refs.live, showSite
      ? 'Current WPM exactly as the Nitro Type race HUD prints it.'
      : 'The Nitro Type HUD has not printed a WPM yet. The panel does not substitute the engine estimate; the log keeps it for comparison.');
    setTitle(panel.refs.acc, showSite
      ? 'Accuracy exactly as the Nitro Type race HUD prints it, rounded to a whole percent.'
      : 'The Nitro Type HUD has not printed an accuracy yet. The panel does not substitute an engine estimate.');

    // Freshness: how long since the game accepted the last key. If the race is
    // still alive but the numbers do not move, it is reported in amber and the two
    // recent figures are hidden rather than shown as live telemetry.
    const racing = Boolean(session.typing && !session.endedAt);
    const acceptedAt = Number(session.lastAcceptedAt) || 0;
    const age = acceptedAt ? Math.max(0, Date.now() - acceptedAt) : null;
    const stale = racing && age !== null && age > 2500;
    const frozenWarning = `No accepted key for ${Math.round(Math.max(0, age || 0) / 1000)} s while the race is live: the readout is frozen, not current.`;

    const recent = liveRecentNow();
    const recentPace = recent ? recent.pace : null;
    const recentAcc = recent ? recent.accuracy : null;
    flashValue(panel.refs.liveNow, stale || recentPace === null ? '—' : wpmInt(recentPace));
    flashValue(panel.refs.liveNowAcc, stale || recentAcc === null ? '—' : `${Math.round(recentAcc)}%`);
    setGood(panel.refs.liveNow, stale ? false : null);
    setGood(panel.refs.liveNowAcc,
      stale ? false : recentAcc === null ? null : recentAcc >= sessionTargetAccuracy());
    setTitle(panel.refs.liveNow, stale
      ? frozenWarning
      : recentPace === null
        ? `Recent pace: needs at least ${LIVE_PACE_MIN_MS / 1000} seconds and a few accepted keys inside the last ${LIVE_PACE_WINDOW_MS / 1000} seconds.`
        : `Recent pace: ${Math.round(recentPace)} WPM over the last ${LIVE_PACE_WINDOW_MS / 1000} seconds of accepted keys. The session row is the cumulative average.`);
    setTitle(panel.refs.liveNowAcc, stale
      ? frozenWarning
      : recentAcc === null
        ? `Recent accuracy: needs at least ${LIVE_PACE_MIN_MS / 1000} seconds and a few accepted keys inside the last ${LIVE_PACE_WINDOW_MS / 1000} seconds.`
        : `Recent accuracy: ${Math.round(recentAcc)}% over the last ${LIVE_PACE_WINDOW_MS / 1000} seconds of accepted keys (errors / typed, the game formula). The accuracy above is cumulative.`);

    let ageText = '—';
    if (session.endedAt) ageText = 'final';
    else if (age !== null && (racing || measured)) {
      ageText = stale ? `stalled ${Math.round(age / 1000)}s` : `${Math.round(age / 1000)}s`;
    }
    setText(panel.refs.liveAge, ageText);
    setGood(panel.refs.liveAge, stale ? false : null);
    setTitle(panel.refs.liveAge, stale
      ? frozenWarning
      : 'Data age: seconds since the game accepted the last key. Refreshed four times per second; amber means the race has gone quiet.');
    return { pace: recentPace, accuracy: recentAcc, stale };
  }

  /* --------------------------------------------------------------------------
   * Race focus and rhythm chart
   * ------------------------------------------------------------------------ */
  // The focus strip answers three questions during the race without forcing you
  // to look at the table: am I still going, how much is left, and what pace to
  // hold. aria-live lives in a separate region and only changes in sections
  // (quarters of the race), so it does not announce a phrase for every key.
  let focusAnnounceKey = '';

  function paintRaceFocus(measured, wpm, acc) {
    if (!panel.refs || !panel.refs.focusStrip) return;
    const running = Boolean(session.typing) && !session.endedAt;
    if (!running) {
      focusAnnounceKey = '';
      return;
    }
    const total = Math.max(0, Number(session.total) || 0);
    const pos = clamp(session.pos, 0, total || 0);
    const left = total > 0 ? Math.max(0, total - pos) : null;
    const target = Math.round(raceWpm());
    setText(panel.refs.focusState, 'LIVE');
    setText(panel.refs.focusNext, left === null
      ? `hold ${target} wpm`
      : left === 0 ? `finish · hold ${target} wpm`
        : `${left} left · hold ${target} wpm`);
    const bucket = total > 0 ? Math.floor((pos / total) * 4) : 0;
    const key = `${session.startedAt}:${bucket}`;
    if (key !== focusAnnounceKey && panel.refs.focusAnnounce) {
      focusAnnounceKey = key;
      setText(panel.refs.focusAnnounce, measured
        ? `Race in progress: ${pos} of ${total || '?'} at ${wpmInt(wpm)} wpm, ${Math.round(acc)}% accuracy.`
        : 'Race in progress.');
    }
  }

  // Pace: one sample per second of recent speed (not the race average) against
  // the target, with a +-2 WPM band. The graph does not appear until there are
  // three samples and is cleared when another race starts.
  const RHYTHM_MAX = 24;
  const RHYTHM_MIN = 3;
  let rhythmSamples = [];
  let rhythmLastSampleAt = 0;
  let rhythmRaceKey = '';
  let rhythmPaintEl = null;
  let rhythmPaintSig = '';

  function rhythmReset() {
    rhythmSamples = [];
    rhythmLastSampleAt = 0;
    paintRhythm();
    return true;
  }

  function rhythmAdd(value) {
    const wpm = Math.round(Number(value));
    if (!Number.isFinite(wpm) || wpm <= 0) return false;
    rhythmSamples.push(wpm);
    if (rhythmSamples.length > RHYTHM_MAX) rhythmSamples.shift();
    paintRhythm();
    return true;
  }

  function maybeSampleRhythm(measured, recent) {
    if (!measured || !session.typing || session.endedAt || !recent) return;
    if (recent.stale || recent.pace === null) return;
    const key = `${session.startedAt}:${session.endedAt}`;
    if (key !== rhythmRaceKey) {
      rhythmRaceKey = key;
      rhythmSamples = [];
      rhythmLastSampleAt = 0;
    }
    const now = Date.now();
    if (rhythmLastSampleAt && now - rhythmLastSampleAt < 1000) return;
    rhythmLastSampleAt = now;
    rhythmAdd(recent.pace);
  }

  function paintRhythm() {
    if (!panel.refs || !panel.refs.rhythmWrap) return;
    const wrap = panel.refs.rhythmWrap;
    // The full repaint runs at 1-2 Hz with almost the same samples every time.
    // The signature includes the node so a remounted panel paints a timestamp even
    // though the samples have not changed.
    const sig = `${rhythmSamples.length}:${rhythmSamples.join(',')}:${raceWpm()}`;
    if (wrap === rhythmPaintEl && sig === rhythmPaintSig) return;
    rhythmPaintEl = wrap;
    rhythmPaintSig = sig;
    const ready = rhythmSamples.length >= RHYTHM_MIN;
    const readyFlag = ready ? '1' : '0';
    if (wrap.dataset.ready !== readyFlag) wrap.dataset.ready = readyFlag;
    const line = panel.refs.rhythmLine;
    if (!ready) {
      if (line) line.setAttribute('points', '');
      return;
    }
    const avgRaw = rhythmSamples.reduce((sum, value) => sum + value, 0) / rhythmSamples.length;
    const avg = Math.round(avgRaw);
    const planned = Number(raceWpm());
    const target = Number.isFinite(planned) && planned > 0 ? Math.round(planned) : avg;
    // The axis adjusts to what is shown, with a minimum of 8 WPM so a flat streak
    // does not become a line that jumps from edge to edge.
    let min = Math.min(...rhythmSamples, target - 2);
    let max = Math.max(...rhythmSamples, target + 2);
    if (max - min < 8) {
      const mid = (min + max) / 2;
      min = mid - 4;
      max = mid + 4;
    }
    const pad = (max - min) * 0.12;
    min -= pad;
    max += pad;
    const yFor = (value) => clamp(30 - ((value - min) / (max - min)) * 30, 0, 30);
    const count = rhythmSamples.length;
    if (line) {
      const points = rhythmSamples
        .map((value, index) => `${((index / (count - 1)) * 100).toFixed(2)},${yFor(value).toFixed(2)}`)
        .join(' ');
      line.setAttribute('points', points);
    }
    const bandTop = yFor(target + 2);
    const bandBottom = yFor(target - 2);
    if (panel.refs.rhythmBand) {
      const height = Math.max(0.8, bandBottom - bandTop);
      panel.refs.rhythmBand.setAttribute('y', bandTop.toFixed(2));
      panel.refs.rhythmBand.setAttribute('height', height.toFixed(2));
    }
    if (panel.refs.rhythmTarget) {
      const y = yFor(target).toFixed(2);
      panel.refs.rhythmTarget.setAttribute('y1', y);
      panel.refs.rhythmTarget.setAttribute('y2', y);
    }
    const summary = `${count} samples · ${avg} wpm avg · target ${target} wpm`;
    setText(panel.refs.rhythmNote, summary);
    if (panel.refs.rhythmChart) {
      panel.refs.rhythmChart.setAttribute('aria-label', `Rhythm chart: ${summary}. The band is two wpm either side of the target.`);
    }
  }

  function paintRaceProgress() {
    const total = session.total;
    const pos = clamp(session.pos, 0, total || 0);
    const racePct = total > 0 ? progressPct(pos, total) : 0;
    setText(panel.refs.progress, total > 0 ? `${pos}/${total}` : '—');
    if (panel.refs.progFill) {
      // scaleX instead of width: the browser animates the transform without re-layout.
      const scale = `scaleX(${(racePct / 100).toFixed(4)})`;
      if (panel.refs.progFill.style.transform !== scale) panel.refs.progFill.style.transform = scale;
    }
    if (panel.root) {
      const fill = (racePct / 100).toFixed(4);
      if (panel.root.style.getPropertyValue('--race-fill') !== fill) {
        panel.root.style.setProperty('--race-fill', fill);
      }
    }
  }

  function paintLiveClock(measured, wpm, acc) {
    setText(panel.refs.footWpm, measured ? `${wpmInt(wpm)} wpm` : '— wpm');
    setText(panel.refs.footAcc, measured ? `${Math.round(acc)}%` : '— acc');
    // The clock freezes at the end of the race: before it kept adding for
    // the results screen and it seemed that the race was not over.
    const end = session.endedAt || Date.now();
    const raceSeconds = measured && session.startedAt
      ? Math.max(0, Math.round((end - session.startedAt) / 1000))
      : 0;
    setText(panel.refs.footClock, raceSeconds
      ? `${Math.floor(raceSeconds / 60)}:${String(raceSeconds % 60).padStart(2, '0')}`
      : '0:00');
  }

  function updateLiveReadout() {
    if (!panel.root || !panel.root.isConnected) return;
    if (!liveReadoutActive(session, document.hidden, panel.root.dataset.collapsed === 'true')) return;
    const measured = session.chars > 0;
    // The 4 Hz tick must obey the same rule as the full repaint: the site's
    // HUD is the headline whenever it is printing, and the engine estimate is
    // only the labelled fallback. Without this the big number and its label
    // flipped between site and engine four times per second.
    const liveStats = session.startedAt && !session.endedAt
      ? hudMetrics() : { wpm: null, accuracy: null };
    const siteWpm = Number.isFinite(Number(liveStats.wpm)) && Number(liveStats.wpm) > 0
      ? Number(liveStats.wpm) : null;
    const siteAcc = Number.isFinite(Number(liveStats.accuracy)) && Number(liveStats.accuracy) > 0
      ? Number(liveStats.accuracy) : null;
    const wpm = siteWpm === null ? (measured ? wpmNow() : 0) : siteWpm;
    const acc = siteAcc === null ? (measured ? accuracyNow() : 0) : siteAcc;
    const recent = paintLiveNumbers(measured, wpm, acc, siteWpm !== null);
    paintRaceFocus(measured, wpm, acc);
    paintRaceProgress();
    paintLiveClock(measured, wpm, acc);
    maybeSampleRhythm(measured, recent);
  }

  // A completed challenge is a warning, not a background detail: it does not
  // wait for the next 2 s beat. It is grouped into one repaint so two challenges
  // that land together do not merge two updates.
  let panelRefreshTimer = 0;
  function schedulePanelRefresh() {
    if (panelRefreshTimer) return;
    panelRefreshTimer = setTimeout(() => {
      panelRefreshTimer = 0;
      updatePanel();
    }, 0);
  }

  // The first screen: five numbers and the race counts. It reads the values the
  // panel already painted, so the big line cannot disagree with the rows.
  function paintHeroSummary() {
    if (!panel.refs || !panel.refs.heroLive) return;
    const live = panel.refs.live ? panel.refs.live.textContent : '—';
    // Accuracy falls back to the account figure before the first live sample:
    // the first screen shows a number, not a dash, once the account is read.
    const liveAcc = panel.refs.acc ? panel.refs.acc.textContent : '—';
    const acc = liveAcc && liveAcc !== '—'
      ? liveAcc
      : Number(accountStats && accountStats.accuracy) > 0
        ? `${accInt(accountStats.accuracy)}%`
        : calibratedAccuracy ? `${Math.round(calibratedAccuracy.center)}%` : '—';
    const avg = Number(accountStats && accountStats.wpm) || Number(accountPaceAverage) || 0;
    const target = Number(accountStats && accountStats.targetWpm)
      || Number(calibratedRange && calibratedRange.center) || 0;
    const band = calibratedRange
      ? (calibratedRange.min === calibratedRange.max
        ? String(calibratedRange.min)
        : `${calibratedRange.min}-${calibratedRange.max}`)
      : '—';
    setText(panel.refs.heroLive, live);
    setText(panel.refs.heroAvg, avg > 0 ? String(Math.round(avg)) : '—');
    setText(panel.refs.heroTarget, target > 0 ? String(Math.round(target)) : '—');
    setText(panel.refs.heroBand, band);
    setText(panel.refs.heroAcc, acc);
    const daily = dailyRacesNow();
    setText(panel.refs.racesToday, String(daily.today));
    setText(panel.refs.racesWeek, String(daily.week));
  }

