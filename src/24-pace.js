  /* ==========================================================================
   * 2b. PACE RULES
   * ========================================================================== */

  // Un rango simetrico alrededor de la media real. La mitad crece con el ritmo
  // (2 WPM en una cuenta de 15, 6 a partir de 86) para que la media de los
  // objetivos sea la media de la persona, sin convertir cada carrera en una
  // copia exacta. El techo duro sigue mandando.
  function wpmRangeFor(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return null;

    const cap = Number.isFinite(CONFIG.wpm.hardCap) ? CONFIG.wpm.hardCap : 120;
    const floor = Math.max(1, Number(CONFIG.calibration.minWpm) || 15);
    const center = clamp(Math.round(number), floor, cap - 1);
    const half = clamp(Math.round(center * 0.14), 2, Math.max(2, CONFIG.calibration.halfWidth | 0));
    let min = clamp(center - half, floor, cap);
    let max = clamp(center + half, floor, cap);
    if (max - min < 6) {
      const middle = (min + max) / 2;
      min = clamp(Math.floor(middle - 3), floor, cap);
      max = clamp(min + 6, floor, cap);
    }
    return { min, max, center };
  }

  // Objetivo por top: una fraccion del mejor WPM de la cuenta. El top es el
  // unico dato que dice de lo que una cuenta es capaz cuando su media se ha
  // quedado corta, y es lo que hace que una cuenta de 230 no escriba a 104.
  //
  // La media NO recorta el objetivo. Es el numero que las carreras lentas del
  // propio bot arrastran hacia abajo, asi que atar el objetivo a ella lo
  // retroalimenta: cada carrera lenta baja la media, la media baja el
  // objetivo, y una cuenta de 230 se quedaba con un objetivo de 111 mientras
  // su media seguia cayendo. El tope de la media solo vale como suelo
  // (`recoveryPaceFloor`), nunca como techo.
  //
  // Todo se compara contra la propia cuenta, no contra un numero fijo: el top
  // entra solo si demuestra margen sobre SU media (`topHeadroomRatio`), y el
  // techo duro sigue saliendo del top.
  function topPaceTarget(best, average = 0) {
    const top = Number(best);
    const avg = Number(average) > 0 ? Number(average) : 0;
    const floorTop = wpmInt(CONFIG.calibration.topFloorWpm) || 30;
    if (!Number.isFinite(top) || top < floorTop) return 0;
    const headroom = Number(CONFIG.calibration.topHeadroomRatio) || 1.15;
    if (avg > 0 && top < avg * headroom) return 0;
    const share = clamp(Number(CONFIG.calibration.topShare) || 0.85, 0.5, 1);
    const cap = Math.max(16, wpmInt(CONFIG.wpm.hardCap) - 2);
    return clamp(Math.round(top * share), wpmInt(CONFIG.calibration.minWpm) || 15, cap);
  }

  function recoveryPaceFloor(average, top) {
    const avg = Number(average);
    const best = Number(top);
    const minTop = Number(CONFIG.calibration.recoveryTopMin) || 80;
    if (!Number.isFinite(avg) || avg <= 0 || !Number.isFinite(best) || best < minTop) return 0;
    if (best < avg * 1.8) return 0;
    const ratio = Number(CONFIG.calibration.recoveryTopRatio) || 0.48;
    const cap = Number(CONFIG.calibration.recoveryTopCap) || 110;
    const jump = Number(CONFIG.calibration.recoveryTopJumpRatio) || 1.25;
    // El top solo puede recuperar un salto moderado sobre la media; si no,
    // una cuenta de 50 WPM heredaria el 110 de otra cuenta con top alto.
    return Math.min(cap, Math.round(best * ratio), Math.round(avg * jump));
  }

  // La media que de verdad puede sostener el bot: reciente e historica, con el
  // objetivo por top como centro. No incluye el override manual; ese se aplica
  // antes y no se mezcla con la calibracion automatica.
  function effectivePaceCenter(stats) {
    const values = [
      stats && stats.wpm,
      stats && stats.currentWpm,
      stats && stats.lifetimeWpm,
    ].map(Number).filter((value) => Number.isFinite(value) && value > 0);
    const average = values.length ? Math.max(...values) : 0;
    const top = stats && stats.bestWpm;
    const floor = recoveryPaceFloor(average, top);
    const share = topPaceTarget(top, average);
    return { average, center: Math.round(Math.max(average, floor, share)), floor, top: share };
  }

  // El paso de una lectura: el centro nuevo no puede quedar por encima de
  // `ratio` veces el centro guardado (25% con `maxStepRatio` 1.25). El
  // override manual se salta este limite. Vive aqui, con el resto de las
  // reglas, para que se pruebe sin navegador.
  function climbedCenter(previous, center, ratio) {
    const step = Number(ratio);
    const before = Number(previous);
    const next = Number(center);
    if (!Number.isFinite(step) || step <= 1) return next;
    if (!Number.isFinite(before) || before <= 0) return next;
    return Math.min(next, Math.round(before * step));
  }

