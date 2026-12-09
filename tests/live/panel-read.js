'use strict';

/*
 * The expression that `npm run live` evaluates on the page to read the panel.
 *
 * Lives in its own file so the test bench evaluates EXACTLY the same string
 * against a real DOM: if the race frame changes shape or the panel is no
 * longer where it was, the check fails here and not during a real race.
 */

const PANEL_READ = `(() => {
  try {
    const frames = [...document.querySelectorAll('iframe')];
    const frame = frames.find((f) => /\\/race/.test(f.src || '')) || frames[0];
    const host = frame && frame.contentWindow.document.getElementById('nt-autotyper-panel');
    const shadow = host && host.shadowRoot;
    if (!shadow) return null;
    const text = (field) => {
      const el = shadow.querySelector('[data-field="' + field + '"]');
      return el ? (el.textContent || '').trim() : '';
    };
    return {
      version: text('ver'),
      races: text('races'),
      session: text('tanda'),
      dayXp: text('dayXp'),
      result: text('result'),
      delta: text('calDelta'),
      seasonName: text('seasonName'),
      seasonTier: text('seasonTier'),
      seasonXp: text('seasonXp'),
      seasonNext: text('seasonNext'),
      seasonRaces: text('seasonRaces'),
      seasonPace: text('seasonPace'),
      seasonEnds: text('seasonEnds'),
      seasonTag: text('seasonTag'),
    };
  } catch (error) {
    return null;
  }
})()`;

module.exports = { PANEL_READ };
