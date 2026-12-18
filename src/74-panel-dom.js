
  /* ==========================================================================
   * 12. FLOATING PANEL
   * ========================================================================== */
  const PANEL_ID = 'nt-autotyper-panel';
  const panel = {
    root: null, refs: null, host: null, historySig: '', logSig: '', noticeSig: '',
    weekSig: '', chSig: '', seasonSig: '', seasonBaseSig: '',
    calSig: '', accSig: null, updateHealthAt: 0, mountedViews: new Set(['stats']),
  };

  function setText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  // Keep a 338 px rail on the right for the panel. The site content reflows to
  // the left of the rail, so the panel does not cover the race or the start
  // button. Under 600 px the rail becomes a 64 px strip at the bottom.
  function installDock() {
    const html = document.documentElement;
    if (!html) return;
    html.classList.add('nta-dock');
    if (document.getElementById('nta-dock-style')) return;
    const style = document.createElement('style');
    style.id = 'nta-dock-style';
    style.textContent = 'html.nta-dock body{padding-right:338px!important;box-sizing:border-box!important}' +
      '@media(max-width:599px){html.nta-dock body{padding-right:0!important;padding-bottom:64px!important}}';
    (document.head || html).appendChild(style);
  }

  // Live figure titles were rewritten four times per second even when the text
  // was the same. The expando lives on the node, so a new panel starts without
  // a cache and does not inherit values from the previous one.
  function setTitle(el, text) {
    if (!el || el.__ntaTitle === text) return;
    el.__ntaTitle = text;
    el.title = text;
  }

  // Rows that appear and disappear are updated on every beat. Writing the same
  // display value invalidates style even when the value does not change, so only
  // write when it really changes.
  function setDisplay(el, show) {
    if (!el) return;
    const value = show ? 'flex' : 'none';
    if (el.style.display !== value) el.style.display = value;
  }

  function setColor(el, value) {
    if (el && el.style.color !== value) el.style.color = value;
  }

  function setGood(el, good) {
    if (!el) return;
    if (good === null) {
      if (el.dataset.good) delete el.dataset.good;
      return;
    }
    const value = good ? '1' : '0';
    if (el.dataset.good !== value) el.dataset.good = value;
  }

  // `hidden` and `data-warn` are repainted for the panel and the garage on every
  // beat with the value that comes out of the state. Comparing before writing
  // keeps the beat idle without touching the DOM.
  function setHidden(el, hide) {
    if (el && el.hidden !== hide) el.hidden = hide;
  }

  // Dataset attributes are read by the harness and the CSS: writing the same
  // value on every beat invalidates style even when nothing changed.
  function setData(el, key, value) {
    if (el && el.dataset && el.dataset[key] !== value) el.dataset[key] = value;
  }

  function setWarn(el, value) {
    if (el && el.dataset.warn !== value) el.dataset.warn = value;
  }

