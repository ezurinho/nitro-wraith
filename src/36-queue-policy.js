  /* ==========================================================================
   * 36. POLITICA DE LA COLA (PURO)
   * ==========================================================================
   */
  // Lo que la cola decide mirando solo numeros: si la ventana de horas esta
  // abierta, cuanto queda de la tanda, que tope se alcanzo y que estado y
  // boton enseña el garaje. Nada de aqui toca DOM, almacenamiento ni `session`:
  // reciben sus datos y devuelven la decision.
  //
  // Vive fuera de 50-state.js y 90-queue.js para que `tests/unit` pueda cargar
  // este fragmento en Node y probar los bordes (medianoche, tope exacto, 80%)
  // sin abrir Chrome. Los envoltorios de estado siguen donde estaban y solo
  // pasan los valores; el comportamiento publicado no cambia.
  const clampHour = (hour) => Math.min(23, Math.max(0, hour | 0));

  // Hora local del navegador. Admite cruzar medianoche (22:00–02:00); con
  // start === end la ventana es todo el dia, y apagada no limita nada.
  function padHour(hour) {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  function activeWindowAt(settings, at = Date.now()) {
    const on = Boolean(settings && settings.on);
    const start = clampHour(settings && settings.start);
    const end = clampHour(settings && settings.end);
    const startText = padHour(start);
    const endText = padHour(end);
    const allDay = start === end;
    const date = new Date(at);
    const startAt = new Date(at);
    const endAt = new Date(at);
    startAt.setHours(start, 0, 0, 0);
    endAt.setHours(end, 0, 0, 0);

    const nextStart = () => {
      const next = new Date(startAt);
      if (next.getTime() <= at) next.setDate(next.getDate() + 1);
      return next;
    };
    const nextEnd = () => {
      const next = new Date(endAt);
      if (next.getTime() <= at) next.setDate(next.getDate() + 1);
      return next;
    };

    if (!on || allDay) {
      return {
        on, start, end, startText, endText, allDay: true, open: true,
        nextAt: 0, closesAt: 0, nextText: startText, closesText: endText,
        msUntilOpen: 0, msUntilClose: 0,
      };
    }

    let open = false;
    let nextAt = 0;
    let closesAt = 0;

    if (start < end) {
      open = date >= startAt && date < endAt;
      if (open) closesAt = endAt.getTime();
      else nextAt = date < startAt ? startAt.getTime() : nextStart().getTime();
    } else {
      // Cruza medianoche: abierta desde start hasta las 24:00 y desde las
      // 00:00 hasta end. Cerrada en el hueco entre end y start.
      open = date >= startAt || date < endAt;
      if (open) closesAt = date < endAt ? endAt.getTime() : nextEnd().getTime();
      else nextAt = startAt.getTime();
    }

    return {
      on, start, end, startText, endText, allDay, open,
      nextAt, closesAt, nextText: startText, closesText: endText,
      msUntilOpen: nextAt ? Math.max(0, nextAt - at) : 0,
      msUntilClose: closesAt ? Math.max(0, closesAt - at) : 0,
    };
  }

  // Presupuesto del dia: carreras y XP reales de hoy contra los dos topes.
  // `warn` se enciende al 80% para que el panel avise antes de chocar.
  function dailyCapsFor(day, caps) {
    const races = Math.max(0, Number(day && day.races) || 0);
    const xp = Math.max(0, Number(day && day.xp) || 0);
    const raceCap = Math.max(0, Number(caps && caps.raceCap) || 0);
    const xpCap = Math.max(0, Number(caps && caps.xpCap) || 0);
    return {
      races,
      xp,
      raceCap,
      xpCap,
      raceHit: raceCap > 0 && races >= raceCap,
      xpHit: xpCap > 0 && xp >= xpCap,
      warn: (raceCap > 0 && races >= raceCap * 0.8)
        || (xpCap > 0 && xp >= xpCap * 0.8),
    };
  }

  // Topes de sesion. Solo las carreras medidas cuentan: una DQ no llega a
  // `races` y por eso no gasta tope. El reloj de la tanda se mira entre
  // carreras, nunca a mitad de una.
  function sessionLimitReached(state, daily, at = Date.now()) {
    const s = state || {};
    const races = Number(s.races) || 0;
    const raceLimit = Number(s.raceLimit) || 0;
    const xp = Number(s.xp) || 0;
    const xpLimit = Number(s.xpLimit) || 0;
    const timeLimit = Number(s.timeLimit) || 0;
    const tandaStartedAt = Number(s.tandaStartedAt) || 0;
    return (raceLimit > 0 && races >= raceLimit)
      || (timeLimit > 0 && tandaStartedAt > 0
        && at >= tandaStartedAt + timeLimit * 60000)
      || (xpLimit > 0 && xp >= xpLimit)
      || Boolean(daily && (daily.raceHit || daily.xpHit));
  }

  function timeLimitLeftFor(state, at = Date.now()) {
    const s = state || {};
    const timeLimit = Number(s.timeLimit) || 0;
    if (!timeLimit) return null;
    const startedAt = Number(s.tandaStartedAt) || 0;
    if (!startedAt) return timeLimit * 60000;
    return Math.max(0, startedAt + timeLimit * 60000 - at);
  }

  // Estado del panel pequeno del garaje: una sola frase y una pildora. El
  // orden es el contrato: lo primero que aparece es lo que de verdad impide
  // correr (social de solo lectura, baneo, sesion...), y el boton primario
  // solo se enciende si esa accion existe.
  function deriveGarageContext(input = {}) {
    if (input.social) {
      return { key: 'read', title: 'Read-only social', detail: 'Friends and team counters without actions.', pill: 'READ' };
    }
    if (input.banned) {
      return { key: 'banned', title: 'Account blocked', detail: 'Review the account before clearing the ban.', pill: 'BAN' };
    }
    if (!input.signed) {
      return { key: 'signin', title: 'Sign in required', detail: 'The queue waits for a valid session.', pill: 'LOGIN' };
    }
    if (input.offline) {
      return { key: 'offline', title: 'Waiting for network', detail: 'Races resume when the connection returns.', pill: 'OFFLINE' };
    }
    if (input.activeStop) {
      return { key: 'stopped', title: 'Queue stopped', detail: input.reason || 'Resume when you are ready.', pill: 'STOPPED' };
    }
    if (input.banCleared) {
      return { key: 'cleared', title: 'Ban stop cleared', detail: 'Resume to arm the queue again.', pill: 'CLEARED' };
    }
    if (input.hasRetry) {
      return { key: 'retry', title: 'Sign-in retry pending', detail: `Retry in ${input.retryText || 'a moment'}.`, pill: 'LOGIN' };
    }
    if (Array.isArray(input.gates) && input.gates.length) {
      const gate = input.gates[0];
      return { key: 'gate', title: gate.label || 'Queue waiting', detail: `Clears in ${gate.leftText || 'a moment'}.`, pill: 'WAIT' };
    }
    if (input.boxReady) {
      return { key: 'reward', title: 'Mystery Box ready', detail: 'Claim the daily reward before the next race.', pill: 'REWARD' };
    }
    if (!input.armed) {
      return { key: 'stopped', title: 'Queue disarmed', detail: 'Resume to arm the next race.', pill: 'STOPPED' };
    }
    return { key: 'ready', title: 'Queue ready', detail: 'The next race will start automatically.', pill: 'AUTO' };
  }

  function garagePrimaryFor(context, available = {}) {
    if (context.key === 'reward' && available.box) return 'box';
    if ((context.key === 'stopped' || context.key === 'banned' || context.key === 'cleared') && available.resume) return 'resume';
    if (context.key === 'retry' && available.retry) return 'retry';
    if (context.key === 'ready' && available.race) return 'race';
    return '';
  }

  // Ritmo local de la cola: carreras por hora y minutos sin carrera en la
  // ultima hora. Se mide con lo que ya existe (cuando se armo la cola y cuando
  // termino cada carrera medida); no sale del navegador ni inventa nada. Los
  // descansos cuentan como quietos: es justo lo que se quiere recortar.
  function racePaceFor(log, input = {}) {
    const windowMs = Math.max(60000, Number(input.windowMs) || 3600000);
    const at = Number(input.at) || Date.now();
    const armedAt = Number(input.armedAt) || 0;
    const from = Math.max(at - windowMs, armedAt > 0 ? armedAt : at - windowMs);
    const spanMs = Math.max(0, at - from);
    const races = (Array.isArray(log) ? log : [])
      .filter((entry) => entry && Number(entry.at) >= from && Number(entry.at) <= at)
      .map((entry) => Math.max(0, Math.min(Number(entry.ms) || 0, windowMs)));
    const racedMs = Math.min(spanMs, races.reduce((sum, ms) => sum + ms, 0));
    const spanMinutes = spanMs / 60000;
    const ready = spanMinutes >= 5;
    return {
      races: races.length,
      spanMinutes,
      idleMinutes: Math.max(0, spanMs - racedMs) / 60000,
      ready,
      racesPerHour: ready ? races.length / (Math.max(5, spanMinutes) / 60) : null,
    };
  }

  // Meta diaria: lo que todayRead ya cuenta (una DQ no llega a `races`) contra
  // el objetivo. Apagada no pinta nada; alcanzada deja de pedir carreras.
  function goalProgressFor(day, goalRaces) {
    const goal = Math.max(0, Math.floor(Number(goalRaces) || 0));
    const races = Math.max(0, Math.floor(Number(day && day.races) || 0));
    const on = goal > 0;
    return {
      on,
      goal,
      races,
      left: Math.max(0, goal - races),
      done: on && races >= goal,
      text: on ? `${races}/${goal} races` : '',
    };
  }

  // La meta se cambia desde su propia fila: un clic sube al siguiente escalon
  // (off, 5, 10, 15, 20, 25, off). Un valor raro salta al escalon que le
  // sigue; el fin de la lista apaga la meta.
  const GOAL_STEPS = [0, 5, 10, 15, 20, 25];

  function goalNext(goalRaces) {
    const goal = Math.max(0, Math.floor(Number(goalRaces) || 0));
    for (const step of GOAL_STEPS) if (step > goal) return step;
    return 0;
  }

  // Un top es una carrera suelta; la media es el ritmo que la cuenta
  // sostiene. El objetivo por top nunca puede pedir mas de un 8% sobre esa
  // media (196 contra 120-130 no se alcanza nunca), y sin media leida se
  // queda en el top de siempre. El override manual no pasa por aqui.
  function reachablePaceTarget(top, average, share, stretch, min, cap) {
    const best = Math.max(0, Math.round(Number(top) || 0));
    const avg = Math.max(0, Math.round(Number(average) || 0));
    const floor = Math.max(1, Math.round(Number(min) || 15));
    const ceiling = Math.max(floor, Math.round(Number(cap) || 300));
    const ratio = Math.min(1, Math.max(0.5, Number(share) || 0.85));
    const rise = Math.min(1.25, Math.max(1, Number(stretch) || 1.08));
    const asked = Math.round(best * ratio);
    const reachable = avg > 0 ? Math.round(avg * rise) : asked;
    return Math.min(ceiling, Math.max(floor, Math.min(asked, reachable)));
  }
