  /* ==========================================================================
   * 3c. HISTORY CSV
   * ========================================================================== */
  // CSV rows are pure data: closed sessions, days and races. The download and
  // the notice live in 32-history.js; this part can be tested on its own.
  // The cell rule lives in 20-utils.js: the live-compare writer uses the same
  // one, so a formula never reaches a spreadsheet from either file.

  // A boolean or a list is not a sample: `Number(true)` is 1, and the CSV used
  // to export a 1 WPM race dated 1970 that the panel already treated as absent.
  function csvUsable(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === 'boolean' || typeof value === 'object') return false;
    return String(value).trim() !== '';
  }

  function historyCsvAt(value) {
    if (!csvUsable(value)) return '';
    const at = Number(value);
    if (!Number.isFinite(at) || at <= 0) return '';
    try {
      return new Date(at).toISOString();
    } catch {
      return '';
    }
  }

  function historyCsvNumber(value, digits = 2) {
    if (!csvUsable(value)) return '';
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(digits) : '';
  }

  function historyCsvInteger(value) {
    if (!csvUsable(value)) return '';
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.round(number)) : '';
  }

  function historyCsvPlace(value) {
    if (!csvUsable(value)) return '';
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : '';
  }

  function historyCsvDuration(ms) {
    if (!csvUsable(ms)) return '';
    const value = Number(ms);
    return Number.isFinite(value) && value > 0 ? (value / 1000).toFixed(1) : '';
  }

  function historyCsvDeviation(wpm, target) {
    if (!csvUsable(wpm) || !csvUsable(target)) return '';
    const speed = Number(wpm);
    const aim = Number(target);
    if (!Number.isFinite(speed) || !Number.isFinite(aim) || aim <= 0) return '';
    return (((speed - aim) / aim) * 100).toFixed(2);
  }

  function buildHistoryJson(sessions, days, races, exportedAt = Date.now()) {
    const at = new Date(exportedAt);
    const iso = Number.isFinite(at.getTime()) ? at.toISOString() : new Date().toISOString();
    const clean = (list) => (Array.isArray(list) ? list : []).filter((item) => item && typeof item === 'object');
    return {
      schema: 'nitro-wraith-history',
      version: 1,
      exportedAt: iso,
      sessions: clean(sessions),
      days: clean(days),
      races: clean(races).filter((race) => csvUsable(race.wpm) && Number.isFinite(Number(race.wpm))),
    };
  }

  function buildHistoryCsv(sessions, days, races) {
    const header = [
      'kind', 'at', 'races', 'wpm', 'target_wpm', 'deviation_pct', 'accuracy_pct',
      'dq', 'boxes', 'xp', 'reason', 'place', 'cash', 'nitro_words', 'nitro_chars',
      'model_wpm', 'server_wpm', 'game_wpm',
      'duration_s', 'misses', 'typed_chars',
    ];
    const rows = [header];

    for (const item of Array.isArray(sessions) ? sessions : []) {
      rows.push([
        'session',
        historyCsvAt(item.at),
        item.races,
        historyCsvNumber(item.wpm),
        historyCsvNumber(item.target),
        historyCsvDeviation(item.wpm, item.target),
        historyCsvNumber(item.acc),
        historyCsvInteger(item.dq),
        '',
        historyCsvInteger(item.xp),
        item.reason || '',
        '', '', '', '', '', '', '', '', '', '',
      ]);
    }

    for (const day of Array.isArray(days) ? days : []) {
      const wpm = day.races > 0 ? day.sumWpm / day.races : null;
      const target = day.races > 0 ? day.sumTarget / day.races : null;
      rows.push([
        'day',
        day.date,
        day.races,
        wpm === null ? '' : historyCsvNumber(wpm),
        target === null ? '' : historyCsvNumber(target),
        wpm === null ? '' : historyCsvDeviation(wpm, target),
        '',
        historyCsvInteger(day.dq),
        historyCsvInteger(day.boxes),
        historyCsvInteger(day.xp),
        '',
        '', '', '', '', '', '', '', '', '', '',
      ]);
    }

    // One row per measured race. The session summary cannot show what happened
    // in race 7, only how the whole run ended.
    for (const race of Array.isArray(races) ? races : []) {
      // Number(null) is 0: a missing WPM must skip the row, not export a race
      // that never happened. A boolean is not a sample either.
      if (!race || !csvUsable(race.wpm) || !Number.isFinite(Number(race.wpm))) continue;
      rows.push([
        'race',
        historyCsvAt(race.at),
        1,
        historyCsvNumber(race.wpm),
        historyCsvNumber(race.target),
        historyCsvDeviation(race.wpm, race.target),
        historyCsvNumber(race.acc),
        '',
        '',
        historyCsvInteger(race.xp),
        '',
        historyCsvPlace(race.place),
        historyCsvNumber(race.cash, 0),
        historyCsvInteger(race.nitroWords),
        historyCsvInteger(race.nitroChars),
        historyCsvNumber(race.modelWpm),
        historyCsvNumber(race.serverWpm),
        historyCsvNumber(race.gameWpm),
        historyCsvDuration(race.ms),
        historyCsvInteger(race.errors),
        historyCsvInteger(race.typedChars),
      ]);
    }

    return rows.map((row) => row.map(historyCsvCell).join(',')).join('\r\n');
  }

  // Restore a history JSON export (the `json` button writes it). It accepts the
  // parsed payload or its text, checks the schema and version, drops rows that
  // are not real samples, merges by timestamp so importing the same file twice
  // adds nothing, and keeps the newest rows up to the saved limits. Days are
  // merged field by field with the higher value, so a re-import never doubles
  // a day's races or XP.
  function mergeHistoryImport(payload, current = {}, limits = {}) {
    const failed = (error) => ({
      ok: false, error, races: [], days: [], sessions: [], touchedDays: [],
      added: { races: 0, days: 0, sessions: 0 }, skipped: 0,
    });
    let incoming = payload;
    if (typeof incoming === 'string') {
      try {
        incoming = JSON.parse(incoming);
      } catch {
        return failed('not valid JSON');
      }
    }
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return failed('not a history export');
    }
    if (incoming.schema !== 'nitro-wraith-history') {
      return failed('not a nitro-wraith history export');
    }
    if (Number(incoming.version) !== 1) {
      return failed('unsupported history export version');
    }

    const raceLimit = Math.max(1, Math.round(Number(limits.races) || 50));
    const sessionLimit = Math.max(1, Math.round(Number(limits.sessions) || 12));
    const usableNumber = (value) => csvUsable(value) && Number.isFinite(Number(value));

    const existingRaces = (Array.isArray(current.races) ? current.races : [])
      .filter((row) => row && typeof row === 'object');
    const raceByAt = new Map();
    for (const row of existingRaces) {
      const time = Number(row.at);
      if (Number.isFinite(time) && time > 0 && !raceByAt.has(time)) raceByAt.set(time, row);
    }
    const existingRaceKeys = new Set(raceByAt.keys());
    let skipped = 0;
    for (const row of Array.isArray(incoming.races) ? incoming.races : []) {
      if (!row || typeof row !== 'object'
        || !usableNumber(row.at) || Number(row.at) <= 0
        || !usableNumber(row.wpm) || Number(row.wpm) <= 0
        || !usableNumber(row.acc)) {
        skipped += 1;
        continue;
      }
      const time = Number(row.at);
      if (!raceByAt.has(time)) raceByAt.set(time, row);
    }
    const races = [...raceByAt.values()]
      .sort((a, b) => Number(a.at) - Number(b.at))
      .slice(-raceLimit);
    const addedRaces = races.filter((row) => !existingRaceKeys.has(Number(row.at))).length;

    const dayFields = ['races', 'sumWpm', 'sumTarget', 'boxes', 'dq', 'xp', 'raceMs', 'clean', 'cash'];
    const dayOut = ['firstAt', 'lastAt', 'dqAt', 'updatedAt'];
    const cleanDay = (day) => {
      const copy = { ...day };
      for (const field of dayFields) copy[field] = Math.max(0, Number(day[field]) || 0);
      for (const field of dayOut) copy[field] = Math.max(0, Number(day[field]) || 0);
      copy.best = Math.max(0, Number(day.best) || 0);
      copy.bestAcc = Math.max(0, Number(day.bestAcc) || 0);
      copy.chKeys = Array.isArray(day.chKeys)
        ? [...new Set(day.chKeys.filter((key) => typeof key === 'string' && key))].slice(-50)
        : [];
      return copy;
    };
    const dayByDate = new Map();
    for (const day of Array.isArray(current.days) ? current.days : []) {
      if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ''))) continue;
      if (!dayByDate.has(day.date)) dayByDate.set(day.date, cleanDay(day));
    }
    const existingDayDates = new Set(dayByDate.keys());
    const touchedDays = [];
    for (const day of Array.isArray(incoming.days) ? incoming.days : []) {
      if (!day || typeof day !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ''))) {
        skipped += 1;
        continue;
      }
      const next = cleanDay(day);
      const held = dayByDate.get(day.date);
      if (!held) {
        dayByDate.set(day.date, next);
      } else {
        for (const field of [...dayFields, ...dayOut]) {
          held[field] = Math.max(held[field], next[field]);
        }
        // The best WPM moves as a pair with its own accuracy: the higher best
        // wins and brings its accuracy, never a mix of two days.
        if (next.best > held.best) {
          held.best = next.best;
          held.bestAcc = next.bestAcc;
        }
        for (const key of next.chKeys) {
          if (!held.chKeys.includes(key)) held.chKeys.push(key);
        }
        held.chKeys = held.chKeys.slice(-50);
      }
      if (!touchedDays.includes(day.date)) touchedDays.push(day.date);
    }
    const days = [...dayByDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const addedDays = touchedDays.filter((date) => !existingDayDates.has(date)).length;

    const existingSessions = (Array.isArray(current.sessions) ? current.sessions : [])
      .filter((row) => row && typeof row === 'object');
    const sessionByAt = new Map();
    for (const row of existingSessions) {
      const time = Number(row.at);
      if (Number.isFinite(time) && time > 0 && !sessionByAt.has(time)) sessionByAt.set(time, row);
    }
    const existingSessionKeys = new Set(sessionByAt.keys());
    for (const row of Array.isArray(incoming.sessions) ? incoming.sessions : []) {
      if (!row || typeof row !== 'object' || !usableNumber(row.at) || Number(row.at) <= 0
        || !usableNumber(row.races)) {
        skipped += 1;
        continue;
      }
      const time = Number(row.at);
      if (!sessionByAt.has(time)) sessionByAt.set(time, row);
    }
    const sessions = [...sessionByAt.values()]
      .sort((a, b) => Number(a.at) - Number(b.at))
      .slice(-sessionLimit);
    const addedSessions = sessions.filter((row) => !existingSessionKeys.has(Number(row.at))).length;

    return {
      ok: true,
      error: null,
      races,
      days,
      sessions,
      touchedDays,
      added: { races: addedRaces, days: addedDays, sessions: addedSessions },
      skipped,
    };
  }
