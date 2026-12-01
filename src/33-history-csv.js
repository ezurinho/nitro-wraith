  /* ==========================================================================
   * 3c. CSV DEL HISTORICO
   * ========================================================================== */
  // Las filas del CSV son datos puros: sesiones cerradas, dias y carreras. La
  // descarga y el aviso viven en 32-history.js; esto se puede probar solo.
  function historyCsvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function historyCsvAt(value) {
    const at = Number(value);
    if (!Number.isFinite(at) || at <= 0) return '';
    try {
      return new Date(at).toISOString();
    } catch {
      return '';
    }
  }

  // Number(null), Number('') and Number(' ') are all 0. A missing sample must
  // stay an empty cell, not become a real-looking zero the spreadsheet averages.
  function historyCsvMissing(value) {
    return value === null || value === undefined
      || (typeof value === 'string' && value.trim() === '');
  }

  function historyCsvNumber(value, digits = 2) {
    if (historyCsvMissing(value)) return '';
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(digits) : '';
  }

  function historyCsvInteger(value) {
    if (historyCsvMissing(value)) return '';
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.round(number)) : '';
  }

  function historyCsvPlace(value) {
    if (historyCsvMissing(value)) return '';
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : '';
  }

  function historyCsvDeviation(wpm, target) {
    if (historyCsvMissing(wpm) || historyCsvMissing(target)) return '';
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

    // Una fila por carrera medida. Es lo que el resumen de sesiones no puede
    // contar: que paso en la carrera 7 y no solo como cerro la tanda.
    for (const race of Array.isArray(races) ? races : []) {
      // Number(null) is 0: a missing WPM must skip the row, not export a race
      // that never happened.
      if (!race || historyCsvMissing(race.wpm) || !Number.isFinite(Number(race.wpm))) continue;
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
