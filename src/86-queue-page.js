  // These helpers are used inside runQueue but read nothing of its scope:
  // a reader finds them here instead of 3,000 lines into one function.
  // El iframe publica un resumen de su estado en window.top.__ntaFrame en
  // cada tick del panel. Si no hay publicacion reciente (recarga, iframe
  // nuevo) se mira dentro de los marcos accesibles.
  function typerState() {
    const direct = window.__ntaFrame;
    if (direct && Date.now() - direct.at < 5000) return direct;

    for (const frame of document.querySelectorAll('iframe')) {
      try {
        const state = frame.contentWindow && frame.contentWindow.__ntaFrame;
        if (state && Date.now() - state.at < 5000) return state;
      } catch {
        /* iframe de otro origen (anuncios) */
      }
    }
    return null;
  }

  // Markup actual del garaje (ga.js): la caja lista lleva `.mysteryBox.is-here`
  // y su boton es un `.btn` con el texto "Claim Now!" dentro de
  // `.mysteryBox-action`; `.mysteryBox-btn.is-disabled` es el contador, no se
  // pulsa. El selector viejo (`button.mysteryBox-btn:not(.is-disabled)`) ya no
  // existe en el sitio, y por eso la caja no se reclamaba nunca sola.
  function boxButton() {
    const selectors = [
      '.mysteryBox.is-here .mysteryBox-action button',
      '.mysteryBox.is-here button',
      'button.mysteryBox-btn:not(.is-disabled)',
    ];

    for (const selector of selectors) {
      const button = document.querySelector(selector);
      if (button && usable(button)) return button;
    }

    // El sitio tambien ofrece la caja en el menu del jugador: se acepta un
    // boton visible de reclamar dentro de la cabecera, un menu o la propia
    // caja, pero no un "claim" suelto de otra tarjeta.
    const claimLabel = /^(claim( now| box| reward| the box)?!?|open box)$/;
    const scope = 'header, nav, [role="menu"], [class*="menu"], [class*="Menu"], '
      + '[class*="dropdown"], [class*="Dropdown"], [class*="mystery"], [class*="Mystery"]';
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      if (!claimLabel.test(normalize(el.textContent))) continue;
      if (!el.closest(scope)) continue;
      if (el.closest('.mysteryBox.is-coming, .is-disabled')) continue;
      if (usable(el)) return el;
    }

    // Ultimo recurso: si el sitio cambia la clase de la tarjeta, se busca un
    // contenedor visible con el texto de la caja y se pulsa su boton. Se
    // limita el tamano para no confundir la pagina entera con la tarjeta.
    const claimText = /^(claim( now| box| reward| the box)?!?|open box)$/i;
    for (const card of document.querySelectorAll('[class*="mystery" i], [class*="reward" i], [class*="daily" i], [id*="mystery" i], [id*="reward" i]')) {
      if (card.closest('.is-coming, .is-disabled')) continue;
      if (!isVisible(card)) continue;
      const rect = card.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 30 || rect.width > 900 || rect.height > 600) continue;
      const text = normalize(card.textContent);
      if (!/mystery box/i.test(text) || !/claim|open/i.test(text)) continue;
      for (const el of card.querySelectorAll('button, a, [role="button"]')) {
        if (!claimText.test(normalize(el.textContent))) continue;
        if (usable(el)) return el;
      }
    }
    return null;
  }

  function boxCloseModal(root) {
    for (const el of (root || document).querySelectorAll('button, a')) {
      if (normalize(el.textContent) === 'close' && usable(el)) return el;
    }
    return null;
  }

  // El tipador deja esta marca al pararse a proposito (tope de la tanda, Esc).
  // El garaje la respeta: abrir una carrera solo para que nadie escriba es una
  // descalificacion por inactividad regalada. Caduca sola y el MODE la borra.
  // La clave es la misma STOP_MARK del tipador (una sola constante).
  // El watchdog de acreditacion se retiro: su parada de 24 h no puede
  // sobrevivir a la actualizacion ni retener la cola por un motivo que ya no
  // existe. Se borra al leer la marca (aqui y en lastStopInfo, el otro lector),
  // su aviso y su clave, y sus paradas del historial de 7 dias.
  function clearRetiredCreditStop() {
    const retired = (value) => /not crediting races/i.test(String(value || ''));
    try {
      const stop = JSON.parse(localStorage.getItem(STOP_MARK) || 'null');
      if (stop && retired(stop.reason)) localStorage.removeItem(STOP_MARK);
      const last = JSON.parse(localStorage.getItem(LAST_STOP) || 'null');
      if (last && retired(last.reason)) localStorage.removeItem(LAST_STOP);
      const notice = JSON.parse(localStorage.getItem('ntQueue:notice') || 'null');
      if (notice && /account watchdog/i.test(String(notice.text || ''))) {
        localStorage.removeItem('ntQueue:notice');
      }
      const history = JSON.parse(localStorage.getItem('ntQueue:stopHistory') || 'null');
      if (Array.isArray(history)) {
        const kept = history.filter((entry) => !retired(entry && entry.reason));
        if (kept.length !== history.length) {
          if (kept.length) localStorage.setItem('ntQueue:stopHistory', JSON.stringify(kept));
          else localStorage.removeItem('ntQueue:stopHistory');
        }
      }
      localStorage.removeItem('autoTyperAccountCredit');
    } catch {
      /* almacenamiento bloqueado o JSON roto: no hay nada que limpiar */
    }
  }

  function stoppedInfo() {
    clearRetiredCreditStop();
    try {
      const saved = JSON.parse(localStorage.getItem(STOP_MARK) || 'null');
      if (!saved || !Number.isFinite(saved.at)) return null;
      // Una parada vieja por la pantalla de resultados no debe retener la
      // cola durante horas: ese fallo ya se resuelve yendo al garaje.
      if (/results page will not open another race/i.test(saved.reason || '')
        && Number(saved.holdMs) > 2 * 60000) {
        saved.holdMs = 2 * 60000;
      }
      return saved;
    } catch {
      return null;
    }
  }

  // Se ESPERA la escritura antes de decir "Copied": la API moderna rechaza la
  // promesa cuando no hay gesto o falta permiso, y anunciar exito antes de
  // saberlo dejaba al usuario pegando nada. Si falla, se intenta el respaldo y
  // el informe ya esta en la consola en cualquier caso.
  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* sin gesto, sin permiso o sin API: se prueba el respaldo */
    }
    return fallbackCopy(text);
  }

  function panelRoute() {
    return garagePanelRoute() || socialPanelRoute();
  }

  // La cache social no puede sobrevivir a un cambio de cuenta sin recargar:
  // los contadores del usuario anterior no son del usuario nuevo. El token
  // cubre el caso en el que el perfil aun no se ha escrito en persist:nt.
  function socialOwner(profile = persistedSocial()) {
    if (profile.owner) return profile.owner;
    const claims = jwtClaims();
    return claims && claims.sub ? String(claims.sub) : '';
  }

  function setSocialText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  function setSocialTitle(el, value) {
    if (el && el.title !== value) el.title = value;
  }

  function loginFormPresent() {
    const field = document.querySelector('input[type="password"]');
    return Boolean(field && usable(field));
  }

  // El modal de la descalificacion se cierra SIEMPRE, y hacia el garaje: desde
  // ahi se abre la siguiente carrera. Funciona tambien con el tipador parado,
  // que era el otro final sin salida.
  //
  // El clic se confirma, no se da por hecho: el juego repinta el modal (React
  // lo desmonta y lo vuelve a pintar) y el boton que se guardo al programar la
  // pulsacion puede estar ya fuera del documento. Con el pestillo de antes,
  // ese fallo en silencio dejaba la pagina clavada en el modal para siempre
  // (y el vigilante lo contaba como progreso, asi que tampoco recargaba).
  // Ahora se busca el boton otra vez en el momento de pulsar y, si el modal
  // sigue en pantalla, se reintenta con respiro; tras unos intentos se sale
  // por el garaje, que siempre esta.
  function dqButton() {
    // La etiqueta real puede ser «Garage» a secas; exigir «your garage» hacia
    // que el modal se quedara abierto y acabara navegando por timeout.
    const garage = findButton((label) => /garage/.test(label));
    const again = findButton((label) => /race again|play again|next race/.test(label));
    return garage || again;
  }

