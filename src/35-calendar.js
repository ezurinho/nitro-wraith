/* =============================================================================
 * 35. CALENDARIO
 *
 * Una cuenta que corre 24/7 durante semanas es una firma mas fuerte que un WPM
 * alto: los modelos de actividad humana tienen cola larga y picos periodicos
 * (docs/RESEARCH.md, seccion 4). Aqui solo vive la curva diurna, sin estado en
 * disco: un humano rinde menos de madrugada y algo menos por la noche; el rango
 * (menos del 5%) sale de la literatura de tecleo real, no de una corazonada.
 *
 * No hay dias de descanso: el calendario no puede detener la cola. La cola
 * decide, el calendario solo ajusta el ritmo a la hora.
 * ========================================================================== */

// Fecha local en formato YYYY-MM-DD. Local a proposito: el ritmo sigue el
// calendario del que teclea, no UTC.
function localDayKey(at = Date.now()) {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Curva diurna, en coseno: 1 al mediodia temprano y 0.95 de madrugada. Los
// extremos se tocan a las 13:30 y a la 01:30, que es donde la literatura situa
// el mejor y el peor momento de tecleo.
function dayCurve(hour) {
  const hourOfDay = clamp(Number.isFinite(Number(hour)) ? Number(hour) : 12, 0, 24);
  const phase = (2 * Math.PI * (hourOfDay - 13.5)) / 24;
  const factor = 1 - ((1 - Math.cos(phase)) / 2) * 0.05;
  return Math.round(factor * 1000) / 1000;
}

function dayCurveAt(at = Date.now()) {
  const date = new Date(at);
  return dayCurve(date.getHours() + date.getMinutes() / 60);
}
