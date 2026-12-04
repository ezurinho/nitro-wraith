  /* ==========================================================================
   * 13b. QUEUE HELPERS
   * ==========================================================================
  */

  // Lo que `runQueue` usa y no lee nada suyo. Salieron de dentro de la cola
  // porque `node tools/panel-map.js 90-queue.js --nested` los marcaba con cero
  // cierres: no tocan ni una variable de `runQueue`, solo cosas de modulo
  // (`CONFIG`, `normalize`, `siteUser`, `disk`). Al vivir fuera, cualquier otro
  // modulo puede usarlos y la cola se queda sin 200 lineas de ancho sin cambiar
  // una linea de comportamiento.
  function usable(el) {
    if (!el || el.disabled === true || el.getAttribute('aria-disabled') === 'true') return false;
    if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none'
      && style.visibility !== 'hidden'
      && style.pointerEvents !== 'none';
  }

  // La meta diaria sobrevive a una recarga y a cerrar el panel. Vive aqui y no
  // dentro de la cola porque el atajo del panel (80) tambien la escribe, y las
  // dos puertas tienen que ver la misma clave.
  const GOAL_KEY = 'ntQueue:raceGoal';

  function goalValue() {
    try {
      const raw = localStorage.getItem(GOAL_KEY);
      if (raw !== null) return Math.max(0, Math.floor(Number(raw) || 0));
    } catch { /* bloqueado */ }
    return Math.max(0, Math.floor(Number(CONFIG.goals.racesPerDay) || 0));
  }

  function goalWrite(value) {
    const goal = Math.max(0, Math.floor(Number(value) || 0));
    try { localStorage.setItem(GOAL_KEY, String(goal)); } catch { /* bloqueado */ }
    return goal;
  }

  // El panel se estira como una ventana: el tirador mueve ancho y alto y el
  // tamano se guarda. El clamp vive aqui, puro, para que tests/unit lo pruebe
  // sin DOM y el panel de carrera y el garaje compartan los mismos limites.
  const PANEL_SIZE_MIN_WIDTH = 260;
  const PANEL_SIZE_MIN_HEIGHT = 180;

  function panelSizeClamp(width, height, innerWidth, innerHeight) {
    const maxWidth = Math.max(PANEL_SIZE_MIN_WIDTH, Math.floor(Number(innerWidth) || 0) - 16);
    const maxHeight = Math.max(PANEL_SIZE_MIN_HEIGHT, Math.floor(Number(innerHeight) || 0) - 16);
    return {
      width: Math.round(Math.min(maxWidth, Math.max(PANEL_SIZE_MIN_WIDTH, Number(width) || 0))),
      height: Math.round(Math.min(maxHeight, Math.max(PANEL_SIZE_MIN_HEIGHT, Number(height) || 0))),
    };
  }

  // La etiqueta del tirador es texto ASCII y puro: el arrastre y el teclado
  // muestran el mismo "340 x 260" sin leer el DOM.
  function panelSizeLabel(width, height) {
    const w = Math.max(0, Math.round(Number(width) || 0));
    const h = Math.max(0, Math.round(Number(height) || 0));
    return w + ' x ' + h;
  }

  function panelSizeParse(raw) {
    if (!raw) return null;
    try {
      const saved = JSON.parse(raw);
      const width = Number(saved && saved.width);
      const height = Number(saved && saved.height);
      return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
        ? { width, height }
        : null;
    } catch {
      return null;
    }
  }

  // Un solo tirador para los dos paneles: el puntero y el teclado pasan por el
  // mismo clamp. Cada panel solo dice que elemento mueve y como guarda, asi no
  // hay dos copias que se puedan separar.
  function bindPanelResize(grip, options) {
    if (!grip || !options || typeof options.panel !== 'function') return;
    let resizing = false;
    let startWidth = 0;
    let startHeight = 0;
    let startX = 0;
    let startY = 0;
    let hideTimer = 0;

    // La medida es un atributo del propio tirador: el CSS la pinta mientras
    // dura el arrastre y no hay nodos nuevos que puedan romper el panel.
    const hideSize = (after = 0) => {
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = 0;
      const clear = () => {
        delete grip.dataset.size;
        hideTimer = 0;
      };
      if (after > 0) {
        hideTimer = setTimeout(clear, after);
        return;
      }
      clear();
    };

    const showSize = (width, height) => {
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = 0;
      grip.dataset.size = panelSizeLabel(width, height);
    };

    const apply = (width, height) => {
      const size = panelSizeClamp(width, height, window.innerWidth, window.innerHeight);
      options.apply(size);
      showSize(size.width, size.height);
      return size;
    };

    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const panel = options.panel();
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      resizing = true;
      startWidth = rect.width;
      startHeight = rect.height;
      startX = event.clientX;
      startY = event.clientY;
      apply(startWidth, startHeight);
      try { grip.setPointerCapture?.(event.pointerId); } catch { /* puntero sintetico */ }
      event.preventDefault();
      event.stopPropagation();
    });

    grip.addEventListener('pointermove', (event) => {
      if (!resizing) return;
      apply(startWidth + event.clientX - startX, startHeight + event.clientY - startY);
      event.preventDefault();
    });

    const stop = () => {
      if (!resizing) return;
      resizing = false;
      options.save();
      hideSize();
    };

    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
    grip.addEventListener('dblclick', (event) => {
      event.preventDefault();
      options.reset();
    });
    grip.__ntaResizable = true;
    grip.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') {
        options.reset();
        hideSize();
        return;
      }
      const panel = options.panel();
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      const step = event.shiftKey ? 24 : 8;
      const width = rect.width + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0);
      const height = rect.height + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
      apply(width, height);
      options.save();
      hideSize(900);
    });
  }

  function findButton(matches) {
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const label = normalize(el.textContent);
      if (label && matches(label) && usable(el)) return el;
    }
    return null;
  }

  function fire(el, type, buttons) {
    const base = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons };
    let event;
    try {
      event = (type.startsWith('pointer') && typeof PointerEvent === 'function')
        ? new PointerEvent(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 })
        : new MouseEvent(type, base);
    } catch {
      event = new MouseEvent(type, base);
    }
    el.dispatchEvent(event);
  }

  function boxBanner() {
    const el = document.querySelector('.mysteryBox-arrival');
    return el ? normalize(el.textContent) : '';
  }

  // Un dato ausente o ilegible no puede acabar en la pantalla como «NaN»: un
  // premio sin importe o una espera sin plazo se leen como lo que son. El resto
  // del script ya deja vacio lo que falta; esto es la misma regla que usa el
  // CSV (absentValue en 20-utils), aplicada al texto del panel.
  function readableNumber(value) {
    if (absentValue(value)) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function boxRewardText(reward) {
    if (!reward) return 'reward received';
    const value = readableNumber(reward.value);
    if (reward.type === 'money') return value === null ? 'money reward' : `$${value.toLocaleString()}`;
    if (reward.type === 'nitros') return value === null ? 'nitros reward' : `${value.toLocaleString()} nitros`;
    if (reward.type === 'car') return value === null ? 'car reward' : `car #${reward.value}`;
    return String(reward.type || 'reward received');
  }

  function shortWait(ms) {
    const value = readableNumber(ms);
    if (value === null) return 'a moment';
    const min = Math.max(0, Math.round(value / 60000));
    if (min < 1) return 'less than a minute';
    if (min < 60) return `${min} min`;
    return `${Math.round(min / 60)} h`;
  }

  // Tiempo que le queda al token de sesion. Sale del mismo `exp` que usa la
  // renovacion proactiva, asi que lo que dice el panel y lo que hace la cola
  // no pueden discrepar.
  function sessionClockText(ms) {
    // A clock without a readable deadline says "0s", not "NaNs": `Infinity` used
    // to print "Infinityh NaNm" and a missing value "NaNs" on the panel.
    const value = readableNumber(ms);
    const total = value === null ? 0 : Math.max(0, Math.round(value / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
    if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
    return `${seconds}s`;
  }

  // Portapapeles: `navigator.clipboard` necesita gesto y puede fallar dentro de
  // marcos; el respaldo con textarea funciona en cualquier sitio. Si tampoco,
  // el informe queda igualmente en la consola.
  function fallbackCopy(text) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.appendChild(area);
      area.select();
      const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
      area.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function garagePanelRoute() {
    const path = location.pathname;
    return path === '/' || path === '/garage' || path.startsWith('/garage/');
  }

  // Amigos y Equipo comparten el panel pequeno, pero en modo de solo lectura.
  // La ruta se mantiene separada de garagePanelRoute(): solo el garaje puede
  // armar la cola o pulsar «Race Now».
  function socialPanelRoute() {
    const path = location.pathname;
    return path === '/friends' || path.startsWith('/friends/')
      || path === '/team' || path.startsWith('/team/');
  }

  function socialPageLabel() {
    const path = location.pathname;
    return path === '/team' || path.startsWith('/team/') ? 'team' : 'friends';
  }

  // El perfil que el sitio ya guardo es el respaldo inmediato: el panel tiene
  // algo que enseñar antes de que contesten las tres peticiones de lectura.
  function persistedSocial() {
    const user = siteUser(0) || {};
    const listed = Array.isArray(user.friends)
      ? user.friends.length
      : (user.friends && typeof user.friends === 'object' ? Object.keys(user.friends).length : null);
    const total = Number(user.totalFriends);
    const friends = Number.isFinite(listed) ? listed : (Number.isFinite(total) ? total : null);
    const tag = String(user.tag || user.teamTag || '').trim();
    const role = String(user.teamRole || user.teamRoleName || '').trim();
    const owner = String(user.userID || user.id || user.username || '').trim();
    return {
      friends: Number.isFinite(friends) ? friends : null,
      teamTag: tag || null,
      teamRole: role || null,
      owner,
    };
  }

  // El sitio guarda la sesion en un JWT (`player_token` en localStorage) y la
  // app lo valida por su `exp`: cuando vence, la pantalla que aparece es
  // /login. El aviso "Yes, I'm here!" solo recarga la pagina para que el
  // servidor emita otro token, asi que se hace lo mismo un poco antes, y solo
  // entre carreras: recargar con el tipador vivo es justo lo que se quiere
  // evitar. Si el token no esta o no trae `exp`, no se toca nada.
  function tokenExpiryAt() {
    const claims = jwtClaims();
    const exp = Number(claims && claims.exp);
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : 0;
  }

  // El SSO puede venir como <button>, <a> o <input type="button|submit">.
  // `textContent` de un input esta vacio: su etiqueta es `value`.
  function controlLabel(el) {
    if (!el) return '';
    return normalize(el.tagName === 'INPUT' ? el.value : el.textContent);
  }

  // El hash de timeout trae varios numeros: #timeout-1800-<inicio>-<fin>.
  // Para el LOG solo importa el motivo, no los timestamps.
  function loginReasonFromHash(hash) {
    let raw = String(hash || '').replace(/^#/, '');
    try { raw = decodeURIComponent(raw); } catch { /* conserva el hash crudo */ }
    raw = raw.trim();
    if (!raw) return '';
    if (/^timeout(?:-\d+)*$/i.test(raw)) return 'timeout';
    return raw.replace(/-[0-9]+$/, '');
  }

  // Castigo por racha de DQ ("Too Many Disqualifications … wait a few
  // minutes"): ni el garaje ni «Race Now» lo arreglan, y cada vuelta gasta un
  // intento de los que el sitio cuenta. Vive en la cola porque este aviso sale
  // en la ventana principal: el vigilante del tipador solo ve el iframe de la
  // carrera. La espera dobla con cada bloqueo seguido (15 -> 30 -> 60 -> 90
  // min) y una carrera que llega al final la devuelve al minimo.
  function blockUntil() {
    return Number(disk.get(DQ_BLOCK_UNTIL, 0)) || 0;
  }

  function stoppedRecently() {
    // Un baneo terminal no prescribe: el garaje no puede rearmarse solo al
    // vencer las 24 h, y el vigilante tampoco debe intentar desatascarlo.
    if (terminalBanActive()) return true;
    const saved = stoppedInfo();
    if (!saved) return false;
    // Una parada manual no prescribe: solo Resume/Alt+A la borra.
    if (saved.manual) return true;
    // Una parada de emergencia (racha de DQ) trae su propia retencion: mas
    // larga que la de un tope normal, para no reanudar sola en mitad de una
    // ausencia y regalar la quinta DQ.
    const hold = Math.min(Number(saved.holdMs) || 0, 24 * 3600000) || CONFIG.queue.stopHoldMs;
    return Date.now() - saved.at < hold;
  }
