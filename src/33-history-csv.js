  /* ==========================================================================
   * 3c. HISTORY CSV
   * ========================================================================== */
  // CSV rows are pure data: closed sessions, days and races. The download and
  // the notice live in 32-history.js; this part can be tested on its own.
  // A spreadsheet reads a leading =, +, @ or tab as a formula: the file is
  // opened in one, so those cells are stored as text. A plain negative number
  // keeps its sign, or every deviation and loss would stop being a number.
  const CSV_PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
  const CSV_FORMULA_START = /^[=+@\t\r\n＝＋－＠]/;
  function historyCsvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (CSV_FORMULA_START.test(text)
        || (text.startsWith('-') && !CSV_PLAIN_NUMBER.test(text))) {
      text = `'${text}`;
    }
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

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

  function historyCsvDeviation(wpm, target) {
    if (!csvUsable(wpm) || !csvUsable(target)) return '';
    const speed = Number(wpm);
    const aim = Number(target);
    if (!Number.isFinite(speed) || !Number.isFinite(aim) || aim <= 0) return '';
    return (((speed - aim) / aim) * 100).toFixed(2);
  }

  function buildHistoryCsv(sessions, days, races) {
    const header = [
      'kind', 'at', 'races', 'wpm', 'target_wpm', 'deviation_pct', 'accuracy_pct',
      'dq', 'boxes', 'xp', 'reason', 'place', 'cash', 'nitro_words', 'nitro_chars',
      'model_wpm', 'server_wpm', 'game_wpm',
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
        '', '', '', '', '', '', '',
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
        '', '', '', '', '', '', '',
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
      ]);
    }

    return rows.map((row) => row.map(historyCsvCell).join(',')).join('\r\n');
  }
