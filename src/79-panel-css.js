        /* 12.A PANEL STYLESHEET */
  // The panel's 767 CSS lines, moved out of 80-panel.js so that file reads as
  // structure. The CSS interpolates nothing: it is the same text that used to
  // live inside the shadow root style block, byte for byte, and it is injected
  // the same way. If it ever needs a JS value, that must come through a custom
  // property (themes already work this way), not through the template.
  // Deferred: the sheet is only built when a panel exists. In the garage, where
  // panelCssFrom is never called, startup does not pay for these 767 lines of
  // template; in a race it is built once and memoized.
  let panelCssCache = '';
  function panelCss() {
    if (panelCssCache) return panelCssCache;
    panelCssCache = `
        /*
         * Panel: a single shadow DOM piece. Game overlay palette (near-black carbon +
         * neon green), small type and short animations: entrance, staggered cards, rail
         * with slider, spring switches, and a blink when a number changes. Rule below:
         * the data markup (rows, chips, drawer) does not change, only the skin.
         * Everything JS looks for still exists.
         */
        * { box-sizing: border-box; }

        /*
         * Reduced motion (WCAG 2.3.3): when the system asks for it, the panel entrance,
         * switch spring and number blink are not needed. The panel stays still and keeps
         * working the same: nothing below hides or delays data.
         */
        @media (prefers-reduced-motion: reduce) {
          .panel *, .panel *::before, .panel *::after {
            animation-duration: .001ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: .001ms !important;
            scroll-behavior: auto !important;
          }
        }

        .panel {
        /*
         * One skin is changed with data-theme: everything below is the contract the six
         * themes share. The accent tints states, pills and graphics; lines are neutral
         * so structure does not compete with text. A new theme only declares its accent,
         * second colour and background.
         */
          --acc: #ff6b35;
          --acc-2: #ffc266;
          --acc-dim: color-mix(in srgb, var(--acc) 16%, transparent);
          --line: rgba(255, 255, 255, .09);
          --line-strong: rgba(255, 255, 255, .19);
          --card-rule: rgba(255, 255, 255, .05);
          --ink: #f4efe2;
          --ink-2: #d7d2c4;
          --dim: #9aa7b1;
          --dim-2: #8c99a3;
          --warn: #ffd166;
          --bad: #ff5470;
          --info: #56d9e8;
        /* State inks: mixes over --ink so each theme tints them. No rule writes a state colour by hand. */
          --ink-warn: color-mix(in srgb, var(--warn) 30%, var(--ink));
          --ink-warn-hi: color-mix(in srgb, var(--warn) 58%, var(--ink));
          --ink-bad: color-mix(in srgb, var(--bad) 25%, var(--ink));
          --ink-on-acc: #12100c;
          --medal-1: #ffd166;
          --medal-2: #d7dee8;
          --medal-3: #e0a273;
          --card: rgba(255, 255, 255, .045);
          --bg-hi: rgba(8, 20, 30, .985);
          --bg-lo: rgba(4, 11, 17, .995);
        /*
         * The panel's only typography declaration: no rule writes a loose font stack, so
         * a font change is one line.
         */
          --font-ui: 'Bahnschrift', 'DIN Alternate', 'Aptos Display', 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif;
          --font-mono: var(--font-ui);
          position: relative;
          isolation: isolate;
          opacity: 1 !important;
          filter: none !important;
          mix-blend-mode: normal !important;
          background: #07121b;
          display: flex;
          flex-direction: column;
          width: 356px;
          max-width: calc(100vw - 32px);
          max-height: calc(100vh - 32px);
          color: var(--ink);
          border: 1px solid var(--line-strong);
          border-radius: 4px;
          font: 12.5px/1.4 var(--font-ui);
          -webkit-font-smoothing: antialiased;
          user-select: none;
          animation: nt-boot .42s cubic-bezier(.2, .9, .25, 1) both;
        }
        @keyframes histDetailIn { from { opacity: 0; transform: translateY(-3px); } to { opacity: 1; transform: none; } }
        @keyframes accLineIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes nt-boot {
          from { opacity: 0; transform: translateY(10px) scale(.97); }
          to   { opacity: 1; transform: none; }
        }

        /* Corner grip: a flat corner mark, always above the actions bar. */
        .grip {
          position: absolute;
          right: 3px; bottom: 3px;
          z-index: 30;
          width: 20px; height: 20px;
          cursor: nwse-resize;
          touch-action: none;
          pointer-events: auto;
          border-radius: 0 0 10px 0;
          opacity: .85;
          background: transparent;
          border-right: 2px solid var(--dim);
          border-bottom: 2px solid var(--dim);
        }
        .made {
          padding: 8px 12px 0;
          text-align: right;
          font: 600 11px/1.2 var(--font-ui);
          letter-spacing: .04em;
          color: var(--dim-2);
        }
        .grip:hover, .grip:focus-visible { opacity: 1; }
        .grip:focus-visible { outline: 1px solid var(--acc); outline-offset: 1px; }
        .panel[data-collapsed="true"] .grip { display: none; }

        /* Live size while dragging: ASCII text next to the grip. */
        .grip[data-size]::after {
          content: attr(data-size);
          position: absolute;
          right: 14px; bottom: 10px;
          padding: 2px 6px;
          border-radius: 6px;
          border: 1px solid var(--line-strong);
          background: var(--bg-hi);
          color: var(--ink);
          font: 600 10px/1.4 var(--font-mono);
          letter-spacing: .02em;
          white-space: nowrap;
          pointer-events: none;
        }

        /* ---------- themes --------------------------------------------------- */
        /*
         * Carbon is the original skin. The others only move the accent and background:
         * borders, halos, fills and bars come from --acc via color-mix, so a new theme
         * touches no other rule. Warnings (amber) and errors (red) do not change: the
         * colour means the same in every theme.
         */
        .panel, .panel[data-theme="carbon"] { color-scheme: dark; }
        .panel[data-theme="aurora"] {
          --acc: #2dd4bf;
          --acc-2: #a78bfa;
          --ink: #e8fbf7;
          --ink-2: #c3ece5;
          --dim: #7c9a98;
          --dim-2: #789693;
          --bg-hi: rgba(6, 22, 22, .985);
          --bg-lo: rgba(3, 12, 13, .995);
        }
        .panel[data-theme="sunset"] {
          --acc: #ff8a4c;
          --acc-2: #ff6fae;
          --ink: #fff3ea;
          --ink-2: #f6d8c7;
          --dim: #a08a80;
          --dim-2: #9c877d;
          --bg-hi: rgba(26, 13, 10, .985);
          --bg-lo: rgba(13, 7, 6, .995);
        }
        .panel[data-theme="ice"] {
          --acc: #5ad8ff;
          --acc-2: #d7f7ff;
          --ink: #eefaff;
          --ink-2: #c9e9f6;
          --dim: #7e97a4;
          --dim-2: #7a93a0;
          --bg-hi: rgba(7, 18, 28, .985);
          --bg-lo: rgba(3, 9, 15, .995);
        }
        .panel[data-theme="violet"] {
          --acc: #c08bff;
          --acc-2: #f0a9ff;
          --ink: #f7f0ff;
          --ink-2: #ddcbf2;
          --dim: #93849f;
          --dim-2: #8f809b;
          --bg-hi: rgba(18, 11, 27, .985);
          --bg-lo: rgba(8, 5, 14, .995);
        }
        /*
         * RGB: the accent is an HSL hue registered with @property, so the browser can
         * interpolate it. The conic border and title turn with it; without @property it
         * stays fixed red, still legible. Lightness is 72%, not 63%: accent text is 9-10
         * px and passing through blue fell to 3.37:1 on cards. At 72% the worst hue
         * measures 4.9:1 and the cycle stays alive end to end.
         */
        .panel[data-theme="rgb"] {
          --nt-hue: 0;
          --nt-angle: 0deg;
          --acc: hsl(var(--nt-hue) 92% 72%);
          --acc-2: hsl(calc(var(--nt-hue) + 70) 94% 76%);
          --ink: #f6f7ff;
          --ink-2: #d9dcf0;
          --dim: #8d90a6;
          --dim-2: #8a8da3;
          --bg-hi: rgba(10, 12, 22, .985);
          --bg-lo: rgba(5, 6, 12, .995);
          animation:
            nt-boot .42s cubic-bezier(.2, .9, .25, 1) both,
            nt-rgb-hue var(--nt-rgb-hue-duration, 16s) linear infinite;
        }
        @keyframes nt-rgb-hue { to { --nt-hue: 360; } }
        @keyframes nt-rgb-angle { to { --nt-angle: 360deg; } }

        /*
         * Race policy separates the tint, border and title. Static freezes everything;
         * border keeps only the perimeter rotation; full leaves all three layers active.
         * The user chooses the visual cost.
         */
        .panel[data-theme="rgb"][data-state="running"][data-rgb-race="static"],
        .panel[data-theme="rgb"][data-state="running"][data-rgb-race="static"]::after,
        .panel[data-theme="rgb"][data-state="running"][data-rgb-race="static"] .title,
        .panel[data-theme="rgb"][data-state="running"][data-rgb-race="border"],
        .panel[data-theme="rgb"][data-state="running"][data-rgb-race="border"] .title,
        .panel[data-theme="rgb"][data-collapsed="true"],
        .panel[data-theme="rgb"][data-collapsed="true"]::after,
        .panel[data-theme="rgb"][data-collapsed="true"] .title {
          animation-play-state: paused;
        }

        /*
         * Rainbow frame: a conic layer clipped to 1 px with mask. Only turns on in RGB;
         * elsewhere it is transparent and costs nothing.
         */
        .panel::after {
          content: '';
          position: absolute;
          inset: -1px;
          z-index: 3;
          border-radius: 14px;
          border: 1.5px solid transparent;
          background: none;
          display: none;
          opacity: var(--nt-rgb-border-opacity, .9);
          pointer-events: none;
        }
        /* Rainbow frame and title without a gradient: both read --nt-hue, the
         * same colour the hue loop on the panel animates. */
        .panel[data-theme="rgb"]::after {
          display: block;
          border-color: hsl(calc(var(--nt-hue) + 40) 92% 70%);
        }
        .panel[data-theme="rgb"] .title {
          color: hsl(var(--nt-hue) 92% 72%);
          background: none;
          -webkit-background-clip: border-box;
          background-clip: border-box;
          -webkit-text-fill-color: hsl(var(--nt-hue) 92% 72%);
        }

        /* ---------- motion --------------------------------------------------- */
        /*
         * Three levels in data-motion. full keeps the ambient loops that give the panel
         * life without touching layout: a faint scanner in the header while typing, a
         * ring pulsing at the status dot, the Live card equalizer, the race bar
         * reflection and the theme samples. standard keeps entrances and hovers but
         * turns those loops off; calm leaves only colour changes. Everything relies on
         * transform, opacity and background-position: no width/height/top.
         */
        @keyframes nt-scan {
          from { transform: translateX(-120%); }
          to   { transform: translateX(340%); }
        }
        @keyframes nt-ring {
          0%   { transform: scale(.55); opacity: .8; }
          70%, 100% { transform: scale(2.7); opacity: 0; }
        }
        @keyframes nt-glow {
          0%, 100% {  }
          50%      {  }
        }
        @keyframes nt-eq {
          0%, 100% { transform: scaleY(.3); }
          50%      { transform: scaleY(1); }
        }
        @keyframes nt-warm {
          0%, 100% {  }
          50%      {  }
        }
        /* Clean streak milestone: the number takes a short hop toward the accent. */
        @keyframes nt-streak {
          0%   { transform: scale(1); color: var(--acc-2); }
          35%  { transform: scale(1.28); color: var(--acc); }
          100% { transform: scale(1); color: var(--acc-2); }
        }
        /*
         * Close flash: the result row lights the accent for a moment when a finished
         * race arrives. Only transform and background.
         */
        @keyframes nt-flash {
          0%   { transform: translateY(2px); background: color-mix(in srgb, var(--acc) 0%, transparent); }
          40%  { transform: translateY(0); background: color-mix(in srgb, var(--acc) 24%, transparent); }
          100% { transform: translateY(0); background: color-mix(in srgb, var(--acc) 0%, transparent); }
        }

        /*
         * Scanner: a band of light crosses the header only while a race is running. It
         * lives in ::before (::after is already the divider) and does not capture
         * clicks.
         */
        .head::before {
          content: '';
          position: absolute;
          left: 0; top: 0; bottom: 0;
          width: 34%;
          background: var(--bg-hi);
          transform: translateX(-120%);
          opacity: 0;
          pointer-events: none;
        }
        .panel[data-state="running"] .head::before { opacity: 1; animation: nt-scan 3.4s ease-in-out infinite; }

        /* Status dot ring: pulses outward with the heartbeat. */
        .head .dot { position: relative; }
        .head .dot::after {
          content: '';
          position: absolute;
          inset: -3px;
          border-radius: 50%;
          border: 1px solid color-mix(in srgb, var(--acc) 70%, transparent);
          opacity: 0;
          pointer-events: none;
        }
        .panel[data-state="running"] .head .dot::after { animation: nt-ring 1.8s ease-out infinite; }

        /* The mark breathes: a halo that rises and falls very slowly. */
        .mark svg { animation: nt-glow 5.2s ease-in-out infinite; }

        /* Live card equalizer: five bars that follow the rhythm. */
        .livedots { display: inline-flex; align-items: flex-end; gap: 2px; height: 9px; margin-left: 2px; }
        .livedots i {
          width: 2px; height: 9px; border-radius: 1px;
          background: currentColor;
          transform: scaleY(.3);
          transform-origin: 50% 100%;
          opacity: .5;
        }
        .panel[data-state="running"] .livedots i { opacity: .95; animation: nt-eq 1s ease-in-out infinite; }
        .panel[data-state="running"] .livedots i:nth-child(2) { animation-delay: -.72s; }
        .panel[data-state="running"] .livedots i:nth-child(3) { animation-delay: -.38s; }
        .panel[data-state="running"] .livedots i:nth-child(4) { animation-delay: -.86s; }
        .panel[data-state="running"] .livedots i:nth-child(5) { animation-delay: -.18s; }
        .panel[data-state="paused"] .livedots i { color: var(--warn); }

        /* Race bar reflection: in addition to the Live view glow. */
        .race-line { position: relative; }
        .race-line::after {
          content: '';
          position: absolute;
          inset: 0;
          background: var(--bg-hi);
          transform: translateX(-100%);
          opacity: 0;
          pointer-events: none;
        }
        .panel[data-state="running"] .race-line::after { opacity: 1; animation: nt-sheen 1.9s ease-in-out infinite; }

        /*
         * Pointer micro-feedback: rises one pixel and returns. Only on real hover, so it
         * does not stick on touch.
         */
        @media (hover: hover) {
          .card:hover { transform: translateY(-1px); }
          .act:hover, .toggle:hover, .rail-btn:hover, .gear:hover, .iconbtn:hover { transform: translateY(-1px); }
          .gear svg { transition: transform .32s cubic-bezier(.34, 1.4, .5, 1); }
          .gear:hover svg { transform: rotate(14deg); }
          .log-item:hover, .hist-row:hover { transform: translateX(2px); }
          .theme[aria-pressed="true"] i { animation: nt-glow 3.6s ease-in-out infinite; }
        }
        .act:active, .toggle:active, .rail-btn:active, .gear:active { transform: translateY(0) scale(.97); }

        /* A version notice paints the Updates card border; the install counter lights it completely. */
        .panel[data-update="new"] .update-card { border-color: color-mix(in srgb, var(--acc) 40%, transparent); animation: nt-warm 2.4s ease-in-out infinite; }
        .panel[data-update="armed"] .update-card { border-color: var(--acc);  }
        .row.up-auto-row { display: none; }
        button.row.up-auto-row { appearance: none; width: 100%; margin: 0; border: 0; border-bottom: 1px solid rgba(255, 255, 255, .03); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        .panel[data-update="armed"] .row.up-auto-row,
        .panel[data-update="waiting"] .row.up-auto-row { display: flex; }
        .up-auto-row b { color: var(--acc); font-variant-numeric: tabular-nums; }
        .panel[data-update="waiting"] .up-auto-row b { color: var(--ink-warn); }
        .up-auto-row { cursor: pointer; }
        .up-auto-row:hover b { text-decoration: underline dotted; }

        /*
         * standard and calm turn off the ambient loops; calm also turns off entrances.
         * All three respect prefers-reduced-motion, which is handled separately.
         */
        .panel[data-motion="standard"] .head::before,
        .panel[data-motion="standard"] .head .dot::after,
        .panel[data-motion="standard"] .mark svg,
        .panel[data-motion="standard"] .livedots i,
        .panel[data-motion="standard"] .race-line::after,
        .panel[data-motion="standard"] .theme[aria-pressed="true"] i,
        .panel[data-motion="standard"][data-update="new"] .update-card,
        .panel[data-motion="standard"] .v-stats .hg-live span::before,
        .panel[data-motion="calm"] .head::before,
        .panel[data-motion="calm"] .head .dot::after,
        .panel[data-motion="calm"] .mark svg,
        .panel[data-motion="calm"] .livedots i,
        .panel[data-motion="calm"] .race-line::after,
        .panel[data-motion="calm"] .theme[aria-pressed="true"] i,
        .panel[data-motion="calm"][data-update="new"] .update-card,
        .panel[data-motion="calm"] .v-stats .hg-live span::before,
        .panel[data-motion="calm"] .views .card,
        .panel[data-motion="calm"] .views .view { animation: none; }

        /* ---------- header --------------------------------------------------- */
        .head { position: relative; display: flex; align-items: center; gap: 8px; padding: 10px 11px 8px; cursor: grab; touch-action: none; }
        .head::after {
          content: '';
          position: absolute;
          left: 11px; right: 11px; bottom: 0; height: 1px;
          background: var(--line);
          pointer-events: none;
        }
        .head:active { cursor: grabbing; }
        .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--dim-2);  transition: background .25s ease; }
        /*
         * The mark: the hero W in a glass square. The status dot stays inside, so the
         * LED is not lost when the icon changes.
         */
        .mark { position: relative; flex: none; display: grid; place-items: center; width: 25px; height: 25px; border-radius: 8px; color: var(--acc); background: var(--acc-dim); border: 1px solid var(--line-strong);  }
        .mark svg { width: 18px; height: 18px; display: block; filter: none; }
        .mark .dot { position: absolute; right: -2px; top: -2px; width: 5px; height: 5px;  }
        .panel[data-state="running"] .mark .dot { animation: nt-pulse 1.7s ease-in-out infinite; }
        .panel[data-collapsed="true"] .mark { width: 23px; height: 23px; border-radius: 7px; }
        .panel[data-state="running"] .dot { background: var(--acc);  animation: nt-pulse 1.7s ease-in-out infinite; }
        .panel[data-state="paused"] .dot { background: var(--warn);  }
        .panel[data-state="break"] .dot { background: var(--info);  }
        @keyframes nt-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .4; } }

        .brand { flex: 1 1 auto; min-width: 0; }
        .title { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 800 14px/1.15 var(--font-ui); letter-spacing: .13em; text-transform: lowercase; color: var(--ink);  }
        .sub { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 3px; font: 600 10.5px/1 var(--font-ui); letter-spacing: .13em; text-transform: lowercase; color: var(--dim-2); }
        .sub b { color: var(--acc); font-weight: 700; }
        /* Race number in the header: the same number as the Live fact, visible
           when the panel is folded. Flat fill, one pixel border. */
        .race-badge { flex: none; min-width: 42px; padding: 5px 6px; border: 1px solid var(--line-strong); border-radius: 6px; color: var(--ink); background: var(--bg-hi); font: 800 12px/1 var(--font-ui); letter-spacing: .03em; text-align: center; }
        .panel[data-collapsed="true"] .race-badge { padding: 4px 5px; font-size: 11px; }

        .who { display: none; }
        .ghlink { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 5px 8px; border-radius: 7px; text-decoration: none; font: 800 9px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; color: var(--acc-2); background: var(--acc-dim); border: 1px solid var(--line-strong); transition: color .15s ease, background .15s ease, border-color .15s ease; }
        .ghlink:hover { color: var(--ink); background: color-mix(in srgb, var(--acc) 20%, transparent); border-color: var(--acc); }
        .ghlink:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .ghlink[hidden] { display: none !important; }
        .ghlink svg { width: 10px; height: 10px; display: block; }
        /* Simple / Advanced: the header chip names the current mode. Simple hides
           the rail and the extra cards; Advanced opens every tab and control. */
        .uimode { flex: none; display: inline-flex; align-items: center; padding: 5px 8px; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--dim); font: 800 9px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; cursor: pointer; }
        .uimode:hover { color: var(--ink); background: color-mix(in srgb, var(--acc) 20%, transparent); border-color: var(--acc); }
        .uimode:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .panel[data-ui="advanced"] .uimode { color: var(--acc); border-color: var(--acc); }
        .panel[data-ui="simple"] .rail { display: none; }
        .panel[data-ui="simple"] .actions .gear { display: none; }
        .panel[data-ui="simple"] .v-tune,
        .panel[data-ui="simple"] .v-log,
        .panel[data-ui="simple"] .v-info { display: none !important; }
        .panel[data-ui="simple"] .v-stats .recap-card,
        .panel[data-ui="simple"] .v-stats .form-strip,
        .panel[data-ui="simple"] .v-stats .hist-swing,
        .panel[data-ui="simple"] .v-stats .race-strip { display: none; }
        .panel.ui-swap .views { animation: nt-ui-swap .18s ease both; }
        @keyframes nt-ui-swap { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
        .who i { width: 5px; height: 5px; border-radius: 50%; background: var(--acc);  }
        .iconbtn { all: unset; flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 7px; cursor: pointer; color: var(--dim); background: rgba(255, 255, 255, .04); border: 1px solid var(--line); transition: color .15s ease, background .15s ease, border-color .15s ease, transform .12s ease; }
        .iconbtn:hover { color: var(--acc-2); background: var(--acc-dim); border-color: var(--line-strong); }
        .iconbtn:active { transform: scale(.92); }
        .iconbtn:focus-visible, .pace:focus-visible, .toggle:focus-visible, .stop:focus-visible, .gear:focus-visible, .rail-btn:focus-visible, .act:focus-visible, .sw:focus-visible, .seg-btn:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .iconbtn svg { width: 13px; height: 13px; display: block; }

        /* ---------- chips strip ---------------------------------------------- */
        .chips-row { display: flex; align-items: center; gap: 6px; padding: 0 11px 9px; }
        /*
         * Race progress visible from any tab. It is a composited line: scaleX does not
         * touch layout or the text beside it.
         */
        .race-line { height: 2px; margin: 0 11px; border-radius: 99px; background: rgba(255, 255, 255, .05); overflow: hidden; opacity: 0; transition: opacity .2s ease; }
        .panel[data-state="running"] .race-line, .panel[data-state="paused"] .race-line { opacity: 1; }
        .race-line i { display: block; height: 100%; transform: scaleX(var(--race-fill, 0)); transform-origin: left center; background: var(--acc);  }
        .panel[data-collapsed="true"] .race-line { display: none; }
        .pace { all: unset; flex: none; padding: 4px 8px; border-radius: 999px; cursor: pointer; font: 700 9px/1 var(--font-ui); letter-spacing: .1em; color: var(--acc-2); background: color-mix(in srgb, var(--acc) 12%, transparent); border: 1px solid color-mix(in srgb, var(--acc) 32%, transparent); transition: filter .15s ease, transform .12s ease; }
        .pace:hover { filter: brightness(1.16);  }
        .pace:active { transform: scale(.96); }
        .panel[data-pace-profile="soft"] .pace { color: var(--info); background: color-mix(in srgb, var(--info) 12%, transparent); border-color: color-mix(in srgb, var(--info) 32%, transparent); }
        .panel[data-pace-profile="fast"] .pace { color: var(--ink-warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border-color: color-mix(in srgb, var(--warn) 32%, transparent); }
        /*
         * The chip is a STATUS, not a switch: the bot is always AUTO and the queue arms
         * itself. Stop (or Esc / Alt+N) stops it.
         */
        .mode { flex: none; padding: 4px 8px; border-radius: 999px; font: 700 9px/1 var(--font-ui); letter-spacing: .1em; color: var(--acc-2); background: var(--acc-dim); border: 1px solid color-mix(in srgb, var(--acc) 30%, transparent); cursor: default; }
        .cap { flex: 1 1 auto; padding: 4px 8px; border-radius: 999px; text-align: center; font: 700 9px/1 var(--font-ui); letter-spacing: .1em; color: var(--ink-warn); background: color-mix(in srgb, var(--warn) 10%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 26%, transparent); transition: color .2s ease, background .2s ease, border-color .2s ease; }
        .panel[data-cap-hit="1"] .cap { color: var(--ink-bad); background: color-mix(in srgb, var(--bad) 18%, transparent); border-color: color-mix(in srgb, var(--bad) 45%, transparent); }

        /* ---------- context and main action ---------------------------------- */
        .context-banner {
          --ctx: var(--acc);
          display: grid;
          grid-template-columns: 28px minmax(0, 1fr) auto;
          align-items: center;
          gap: 8px;
          margin: 0 11px 8px;
          padding: 8px 9px;
          border: 1px solid color-mix(in srgb, var(--ctx) 28%, transparent);
          border-radius: 9px;
          background: var(--bg-hi);
          
          transition: border-color .2s ease, background .2s ease;
        }
        .context-icon {
          display: grid;
          place-items: center;
          width: 28px;
          height: 28px;
          border-radius: 8px;
          color: var(--ctx);
          background: color-mix(in srgb, var(--ctx) 12%, transparent);
          border: 1px solid color-mix(in srgb, var(--ctx) 24%, transparent);
        }
        .context-icon svg { width: 15px; height: 15px; }
        .context-copy { min-width: 0; }
        .context-copy b {
          display: block;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font: 750 10px/1.25 var(--font-ui);
          letter-spacing: .02em;
          color: var(--ink);
        }
        .context-copy > span {
          display: block;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          margin-top: 2px;
          font: 500 9px/1.3 var(--font-ui);
          color: var(--dim);
        }
        .context-banner[data-context="running"] { --ctx: var(--acc); }
        .context-banner[data-context="paused"] { --ctx: var(--warn); }
        .context-banner[data-context="break"] { --ctx: var(--info); }
        .context-banner[data-context="stopped"] { --ctx: var(--warn); }
        .context-banner[data-context="error"],
        .context-banner[data-context="banned"] { --ctx: var(--bad); }
        .context-banner[data-context="blocked"] { --ctx: var(--warn); }
        .context-banner[data-context="loading"] { --ctx: var(--info); }
        .panel[data-collapsed="true"] .context-banner { display: none; }

        button:focus-visible, a:focus-visible, input:focus-visible,
        select:focus-visible, textarea:focus-visible, [tabindex]:focus-visible {
          outline: 2px solid var(--acc);
          outline-offset: 2px;
        }

        /* ---------- body: rail + views --------------------------------------- */
        .main { display: flex; flex: 1 1 auto; min-height: 0; align-items: stretch; gap: 0; border-top: 1px solid var(--line); }
        .head, .chips-row, .context-banner, .race-line, .foot, .actions { flex: none; }
        .rail { position: relative; flex: none; display: flex; flex-direction: column; gap: 2px; padding: 9px 6px; border-right: 1px solid var(--line); background: transparent; }
        .rail-btn { all: unset; position: relative; z-index: 1; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; cursor: pointer; color: var(--dim-2); transition: color .18s ease, transform .12s ease; }
        .rail-btn:hover { color: var(--acc-2); }
        .rail-btn:active { transform: scale(.9); }
        .rail-btn svg { width: 15px; height: 15px; display: block; }
        /* Rail tooltip: appears only on hover or focus, with transform and opacity (no width or filters). */
        .rail-btn::after { content: attr(data-label); position: absolute; left: calc(100% + 7px); top: 50%; z-index: 6; padding: 4px 7px; border-radius: 6px; white-space: nowrap; pointer-events: none; font: 700 9px/1 var(--font-ui); letter-spacing: .12em; text-transform: lowercase; color: var(--ink-2); background: var(--bg-hi); border: 1px solid var(--line-strong);  opacity: 0; transform: translate(-3px, -50%); transition: opacity .16s ease, transform .16s ease; }
        .rail-btn:hover::after, .rail-btn:focus-visible::after { opacity: 1; transform: translate(0, -50%); }
        /* The rail slider: a square with glow that travels on a spring. */
        .rail-glide { position: absolute; left: 6px; top: 9px; width: 30px; height: 30px; border-radius: 9px; background: var(--acc-dim); border: 1px solid var(--line-strong); transition: transform .2s linear; pointer-events: none; }
        .rail[data-index="1"] .rail-glide { transform: translateY(32px); }
        .rail[data-index="2"] .rail-glide { transform: translateY(64px); }
        .rail[data-index="3"] .rail-glide { transform: translateY(96px); }
        .rail[data-index="0"] .rail-btn[data-tab-btn="stats"],
        .rail[data-index="1"] .rail-btn[data-tab-btn="tune"],
        .rail[data-index="2"] .rail-btn[data-tab-btn="log"],
        .rail[data-index="3"] .rail-btn[data-tab-btn="info"] { color: var(--acc); }

        .views { flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 10px 11px 11px; }
        .views::-webkit-scrollbar { width: 6px; }
        .views::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--acc) 22%, transparent); border-radius: 99px; }
        .views::-webkit-scrollbar-track { background: transparent; }
        .views { scrollbar-gutter: stable; }
        .view { display: none; }
        /* Short header for each view: says where you are without taking a card. */
        .view-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 8px; margin: 0 1px 8px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
        .view-head span { display: inline-flex; align-items: center; gap: 6px; font: 800 9px/1 var(--font-ui); letter-spacing: .18em; text-transform: lowercase; color: var(--acc); }
        .view-head span::before { content: ''; width: 10px; height: 1px; border-radius: 99px; background: var(--acc);  }
        .view-head b { font: 600 9px/1.2 var(--font-ui); letter-spacing: .04em; color: var(--dim-2); text-align: right; }
        .panel[data-tab="stats"] .v-stats,
        .panel[data-tab="tune"] .v-tune,
        .panel[data-tab="log"] .v-log,
        .panel[data-tab="info"] .v-info { display: block; animation: nt-view .28s cubic-bezier(.2, .9, .25, 1) both; }
        @keyframes nt-view { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
        /*
         * TUNE reads in three blocks: rhythm, limits and automation. The header only
         * separates; cards and controls stay the same.
         */
        .tune-sec { margin: 0 0 11px; }
        .tune-sec:last-child { margin-bottom: 0; }
        /*
         * TUNE has many rows; the filter avoids walking all of them when the setting is
         * known. It lives outside the blocks so it stays visible even when no card
         * remains.
         */
        .tune-filter { display: flex; align-items: center; gap: 7px; margin: 0 1px 9px; }
        .tune-search { position: relative; display: flex; align-items: center; flex: 1 1 auto; min-width: 0; height: 28px; border: 1px solid var(--line); border-radius: 8px; background: rgba(0, 0, 0, .22); transition: border-color .18s ease; }
        .tune-search:focus-within { border-color: var(--acc); outline: 2px solid var(--acc); outline-offset: 1px; }
        .tune-search input:focus-visible { outline: none; }
        .tune-search > svg { flex: none; width: 12px; height: 12px; margin-left: 8px; color: var(--dim-2); }
        .tune-search input { all: unset; flex: 1 1 auto; min-width: 0; padding: 0 5px; font: 600 10px/1 var(--font-ui); color: var(--ink); }
        .tune-search input::placeholder { color: var(--dim-2); }
        .tune-search input::-webkit-search-cancel-button { display: none; }
        .tune-clear { all: unset; flex: none; display: grid; place-items: center; width: 18px; height: 18px; margin-right: 4px; border-radius: 5px; cursor: pointer; font: 700 14px/1 var(--font-ui); color: var(--dim-2); }
        .tune-clear:hover { color: var(--acc); background: var(--acc-dim); }
        .tune-clear:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
        .tune-clear[hidden], .tune-empty[hidden] { display: none; }
        .tune-count { flex: none; font: 700 9px/1.2 var(--font-mono); letter-spacing: .06em; text-transform: lowercase; color: var(--dim-2); white-space: nowrap; }
        .tune-empty { margin: -2px 1px 10px; padding: 11px 8px; border: 1px dashed var(--line); border-radius: 8px; text-align: center; font: 500 9.5px/1.4 var(--font-ui); color: var(--dim); }
        .tune-sec-h {
          appearance: none;
          position: sticky;
          top: 0;
          z-index: 2;
          display: flex;
          align-items: baseline;
          flex-wrap: wrap;
          gap: 2px 8px;
          width: 100%;
          margin: 0 0 7px;
          padding: 7px 1px 6px;
          border: 0;
          border-bottom: 1px solid var(--line);
          background: var(--bg-hi);
          color: inherit;
          text-align: left;
          cursor: pointer;
        }
        .tune-sec-h span { display: inline-flex; align-items: center; gap: 6px; font: 800 9px/1 var(--font-ui); letter-spacing: .16em; text-transform: lowercase; color: var(--acc); }
        .tune-sec-h span::before { content: ''; width: 12px; height: 1px; border-radius: 99px; background: var(--acc);  }
        .tune-sec-h b { font: 600 9px/1.2 var(--font-ui); letter-spacing: .04em; color: var(--dim-2); }
        .tune-sec-h i { margin-left: auto; font: 700 12px/1 var(--font-ui); color: var(--dim-2); transition: transform .2s ease; }
        .tune-sec-h:hover span { color: var(--acc-2); }
        .tune-sec-h:focus-visible { outline: 2px solid var(--acc); outline-offset: 3px; border-radius: 5px; }
        .tune-sec[data-open="false"] .tune-sec-h i { transform: rotate(-90deg); }
        .tune-sec[data-open="false"] .tune-sec-body { display: none; }
        .tune-sec-body { display: block; }

        /* ---------- cards ---------------------------------------------------- */
        .card { position: relative; contain: layout style; margin-bottom: 9px; padding: 10px 11px; border-radius: 10px; background: var(--card); border: 1px solid var(--line); }
        .card:last-child { margin-bottom: 2px; }
        .card.live-card { --live-age-w: 72px; border-color: color-mix(in srgb, var(--acc) 22%, transparent); }
        /*
         * Watermark: shows behind the top rows, like the ghost icon in the reference
         * panel. Very faint on purpose.
         */
        /*
         * The LIVE card also carries the watermark, but away from the age: in the corner
         * the thin stroke was lost under text. In the header gap it reads like the other
         * cards.
         */
        .card > .ghost { position: absolute; right: 7px; top: 6px; width: 26px; height: 26px; color: var(--acc); opacity: .07; pointer-events: none; z-index: 0; }
        .card > .ghost svg { width: 100%; height: 100%; }
        /*
         * The LIVE card age reserves its column and the watermark gap stays to its left:
         * the ornament does not depend on the text at each moment. 72px covers "stalled
         * 1234s" (70.2px measured with the 9px mono); longer text only pushes the ink.
         */
        .card.live-card > .ghost { right: calc(10px + var(--live-age-w) + 8px); }
        /* What is read always comes before the ornament. */
        .card > *:not(.ghost) { position: relative; z-index: 1; }
        /*
         * The title leads and the subtitle sits next to it; the right corner stays free
         * for the ghost icon, which otherwise falls under the text.
         */
        .card-h { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 7px; margin-bottom: 7px; }
        .card-t { font: 800 9px/1 var(--font-ui); letter-spacing: .19em; text-transform: lowercase; color: var(--ink-2); }
        .card-s { font: 600 9px/1.2 var(--font-ui); letter-spacing: .05em; color: var(--dim-2); }
        /*
         * Live data age: updates four times per second and turns amber when the race has
         * gone a while without accepting a key.
         */
        .card-age { margin-left: auto; min-width: var(--live-age-w, 0); text-align: right; font: 600 9px/1.2 var(--font-mono); font-variant-numeric: tabular-nums; letter-spacing: 0; color: var(--dim-2); }
        .card-age[data-good="0"] { color: var(--warn); }
        .card-h .sess-age { font-variant-numeric: tabular-nums; }
        .card-h .sess-age[hidden] { display: none; }
        /* The live tag dot says whether telemetry is moving. */
        .v-stats .live-card .card-s[data-field="liveTag"] { display: inline-flex; align-items: center; gap: 5px; }
        .v-stats .live-card .card-s[data-field="liveTag"]::before { content: ''; width: 5px; height: 5px; flex: none; border-radius: 50%; background: currentColor; opacity: .8; }
        .panel[data-state="running"] .v-stats .live-card .card-s[data-field="liveTag"] { color: var(--acc); }
        .panel[data-state="running"] .v-stats .live-card .card-s[data-field="liveTag"]::before {  animation: nt-pulse 1.7s ease-in-out infinite; }
        .panel[data-state="paused"] .v-stats .live-card .card-s[data-field="liveTag"] { color: var(--warn); }
        .panel[data-state="break"] .v-stats .live-card .card-s[data-field="liveTag"] { color: var(--info); }

        /* They appear one after another, as if the panel were assembling in front of you. */
        .panel[data-fresh="1"] .card { animation: nt-card .40s cubic-bezier(.2, .9, .25, 1) both; }
        .panel[data-fresh="1"] .card:nth-child(2) { animation-delay: .05s; }
        .panel[data-fresh="1"] .card:nth-child(3) { animation-delay: .1s; }
        .panel[data-fresh="1"] .card:nth-child(4) { animation-delay: .15s; }
        @keyframes nt-card { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

        /* ---------- large scoreboard ----------------------------------------- */
        .hero { display: grid; grid-template-columns: 1fr 1px 1fr; align-items: center; padding: 8px 2px 9px; }
        .stat { text-align: center; }
        .stat b { display: block; font: 600 34px/1 var(--font-ui); letter-spacing: -.02em; font-variant-numeric: tabular-nums; color: var(--ink); }
        .stat b[data-good="1"] { color: var(--acc); }
        .stat b[data-good="0"] { color: var(--warn); }
        .stat b.bump { animation: nt-bump .32s cubic-bezier(.34, 1.4, .5, 1); }
        @keyframes nt-bump { 0% { transform: scale(1); } 35% { transform: scale(1.11); } 100% { transform: scale(1); } }
        .stat span { display: block; margin-top: 6px; font: 400 10px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; color: var(--dim); }
        .sep { display: block; width: 1px; height: 42px; background: var(--line); }

        .prog { position: relative; height: 4px; margin: 2px 2px 0; border-radius: 99px; background: rgba(255, 255, 255, .06); overflow: hidden; opacity: 0; transition: opacity .25s ease; }
        .panel[data-state="running"] .prog, .panel[data-state="paused"] .prog { opacity: 1; }
        .prog i { display: block; width: 100%; height: 100%; border-radius: 99px; background: var(--acc);  transform: scaleX(0); transform-origin: 0 50%; transition: transform .18s linear; }
        .season-card .season-prog { opacity: 1; margin: 0 2px 2px; }
        .season-card .season-name { margin: 1px 0 8px; font: 700 13px/1.25 var(--font-ui); color: var(--ink-2); }
        .season-card.is-empty .season-name { color: var(--dim-2); }
        .season-card .season-alert { margin: 8px 2px 0; padding: 6px 8px; border-radius: 7px; font: 600 11px/1.35 var(--font-ui); color: var(--warn); background: color-mix(in srgb, var(--warn) 8%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 28%, transparent); }
        .season-card .season-actions { display: flex; gap: 6px; margin-top: 8px; }
        .season-card .season-actions .act { flex: 0 1 auto; padding: 5px 10px; }
        .league-wrap[hidden] { display: none !important; }
        .league-card .league-name { margin: 1px 0 8px; font: 700 13px/1.25 var(--font-ui); color: var(--ink-2); }
        .league-card .league-alert { margin: 8px 2px 0; padding: 6px 8px; border-radius: 7px; font: 600 11px/1.35 var(--font-ui); color: var(--warn); background: color-mix(in srgb, var(--warn) 8%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 28%, transparent); }
        .league-card b[data-zone="promote"] { color: var(--acc-2); }
        .league-card b[data-zone="demote"] { color: var(--warn); }
        .league-card .league-actions { display: flex; gap: 6px; margin-top: 8px; }
        .league-card .league-actions .act { flex: 0 1 auto; padding: 5px 10px; font-size: 9px; }
        /* Reflection that sweeps the bar while typing: life without noise. */
        .prog::after { content: ''; position: absolute; inset: 0; background: transparent; transform: translateX(-100%); opacity: 0; }
        .panel[data-state="running"] .prog::after { opacity: 1; animation: nt-sheen 2.1s ease-in-out infinite; }
        @keyframes nt-sheen { 0% { transform: translateX(-100%); } 60%, 100% { transform: translateX(100%); } }

        /* ---------- rows ----------------------------------------------------- */
        .auto-pace {
          display: flex; align-items: center; justify-content: center; gap: 6px;
          width: max-content; max-width: 100%; margin: 5px auto 0; padding: 3px 8px;
          border: 1px solid var(--line); border-radius: 999px;
          background: color-mix(in srgb, var(--acc) 7%, transparent);
          color: var(--acc-2); font: 600 9px/1 var(--font-mono);
          letter-spacing: .08em; text-transform: lowercase; white-space: nowrap;
        }
        .auto-pace::before {
          content: ''; width: 5px; height: 5px; flex: none; border-radius: 50%;
          background: var(--acc); 
        }
        .rows { display: grid; gap: 1px; margin-top: 8px; }
        /*
         * The Live view teaches what is actually watched. The rest stays in the DOM (and
         * tooltips) to keep the panel contract, but does not turn the card into a
         * telemetry list.
         */
        .v-stats .live-card .rows .row.secondary { display: none; }
        .row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 2.5px 0; font: 500 10.5px/1.45 var(--font-ui); color: var(--dim); border-bottom: 1px solid rgba(255, 255, 255, .03); }
        .row:last-child { border-bottom: 0; }
        .row span { letter-spacing: .05em; }
        .row b { font: 600 11px/1.45 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--ink-2); }
        .row b[data-good="1"] { color: var(--acc); }
        .row b[data-good="0"] { color: var(--warn); }
        .recent-pair { display: inline-flex; align-items: baseline; }
        .recent-pair i { font-style: normal; }
        .recent-pair .recent-acc::before { content: '·'; margin: 0 5px; color: var(--dim-2); }
        .recent-pair i[data-good="1"] { color: var(--acc); }
        .recent-pair i[data-good="0"] { color: var(--warn); }
        .recent-pair i.bump { animation: nt-bump .32s cubic-bezier(.34, 1.4, .5, 1); }
        /*
         * Clean streak: ordinary numbers in soft accent; the 25 milestone only pulses in
         * standard and full, and calm keeps the colour.
         */
        .row.streak-row b { color: var(--acc-2); }
        .row.miss-row b { color: var(--warn); }
        .panel[data-motion="standard"] .row.streak-row b.nt-pulse,
        .panel[data-motion="full"] .row.streak-row b.nt-pulse { animation: nt-streak .24s cubic-bezier(.34, 1.4, .5, 1); }
        /* Race close: the result blinks once on entry. */
        .panel[data-motion="standard"] .result-row.nt-flash,
        .panel[data-motion="full"] .result-row.nt-flash { animation: nt-flash .24s ease-out; }
        .row .num { width: 58px; flex: none; padding: 2px 5px; border-radius: 6px; border: 1px solid var(--line); background: rgba(0, 0, 0, .24); color: var(--ink-2); font: 600 10px/1.4 var(--font-mono); font-variant-numeric: tabular-nums; text-align: right; color-scheme: dark; }
        .row .num:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; border-color: var(--acc); }
        .row .num::placeholder { color: var(--dim-2); }
        .row .num::-webkit-inner-spin-button, .row .num::-webkit-outer-spin-button { opacity: .35; }
        .row .cmp-select { flex: 1 1 auto; min-width: 0; max-width: 100%; padding: 3px 6px; border-radius: 6px; border: 1px solid var(--line); background: rgba(255, 255, 255, .04); color: var(--acc-2); font: 600 9.5px/1.4 var(--font-mono); letter-spacing: 0; text-transform: none; color-scheme: dark; cursor: pointer; }
        .row .cmp-select:focus-visible { outline: 2px solid color-mix(in srgb, var(--acc) 70%, transparent); outline-offset: 1px; }
        .row .cmp-select option { background: var(--bg-lo); color: var(--ink); }
        .cmp-row { gap: 8px; }
        .break-row { display: flex; }
        .panel[data-state="break"] .break-row b { color: var(--info); }
        .dq-row b { color: var(--warn); }
        .limit-row, .prev-row {
          appearance: none;
          display: flex;
          width: 100%;
          margin: 0;
          padding: 2.5px 0;
          border: 0;
          background: none;
          color: inherit;
          font: inherit;
          text-align: left;
          cursor: pointer;
          box-sizing: border-box;
        }
        .limit-row b { color: var(--acc); }
        .limit-row:hover b { text-decoration: underline dotted; }
        .panel[data-limit="on"] .limit-row b { color: var(--acc); }
        .prev-row b { color: var(--ink-2); }
        .prev-row:hover b { text-decoration: underline dotted; }
        .hud-row b, .box-row b { color: var(--acc-2); }
        .guard-row b { color: var(--warn); }
        .panel[data-standby="1"] .guard-row b { color: var(--info); }
        .panel[data-box="ready"] .box-row b { color: var(--acc); }
        .panel[data-box="waiting"] .box-row b { color: var(--dim); }
        .panel[data-box="claiming"] .box-row b { color: var(--info); }
        .today-row b { color: var(--acc); }
        .today-row b[data-good="0"] { color: var(--warn); }

        /* ---------- history -------------------------------------------------- */
        .hist { margin-top: 8px; }
        .hist-chart { display: block; width: 100%; height: 104px; margin: 2px 0 4px; border-top: 1px solid rgba(255, 255, 255, .10); border-bottom: 1px solid rgba(255, 255, 255, .10); }
        .hist-chart-key { display: flex; gap: 12px; justify-content: flex-end; margin-bottom: 5px; font: 700 9px/1.4 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; color: var(--dim-2); }
        .hist-chart-key span::before { content: ''; display: inline-block; width: 14px; height: 2px; margin-right: 5px; vertical-align: 3px; background: var(--dim); }
        .hist-chart-key .is-wpm::before { background: var(--acc); }
        .hist-chart-key .is-target::before { height: 0; border-top: 1px dashed var(--dim); background: none; }
        .hist-target-summary { margin: 2px 0 5px; font: 500 9.5px/1.4 var(--font-ui); color: var(--dim-2); }
        .hist-swing { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hist-compare { display: grid; gap: 1px; margin: 0 0 6px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
        .hist-compare-row { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; font: 600 9.5px/1.45 var(--font-mono); color: var(--ink-2); }
        .hist-compare-row b { font-weight: 700; color: var(--dim); }
        .hist-compare-row[data-state="on"] b { color: var(--acc); }
        .hist-compare-row[data-state="below"] b { color: var(--warn); }
        .hist-compare-row[data-state="above"] b { color: var(--info); }
        .hist-compare-empty { padding: 2px 0; font: 500 9.5px/1.4 var(--font-ui); color: var(--dim-2); }
        .hist-head, .hist-row { display: grid; grid-template-columns: 32px 28px 38px 1fr 30px 38px; gap: 4px; align-items: center; }
        .hist-head { padding-bottom: 3px; font: 700 9px/1.4 var(--font-ui); letter-spacing: .16em; text-transform: lowercase; color: var(--dim-2); }
        .hist-head span:not(:first-child), .hist-row b { text-align: right; }
        .hist-row { padding: 3px 0; border-radius: 6px; font-variant-numeric: tabular-nums; transition: background .2s ease, transform .2s ease; }
        .hist-row:hover { background: rgba(255, 255, 255, .035); transform: translateX(1px); }
        .hist-row span { font-size: 9.5px; color: var(--dim); }
        .hist-row b { font-size: 11px; font-weight: 600; color: var(--ink-2); }
        .hist-row:first-child b { color: var(--ink); }
        .hist-row:first-child span { color: var(--acc); }
        .hist-row .dev { font-size: 10px; color: var(--dim-2); }
        .hist-row .acc { font-size: 10px; color: var(--dim); }
        .hist-row:first-child .acc { color: var(--acc); }
        .hist-report { margin-top: 5px; font: 600 9.5px/1.4 var(--font-mono); color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .week-recap { margin-top: 5px; font: 600 9.5px/1.5 var(--font-mono); color: var(--ink-2); overflow-wrap: anywhere; }
        .week-recap:empty { display: none; }
        .records-line { color: var(--ink-3); animation: records-in 160ms ease both; }
        @keyframes records-in { from { opacity: 0; transform: translateY(-2px); } to { opacity: 1; transform: none; } }
        .clock-line { color: var(--ink-3); animation: clock-in 180ms ease both; }
        @keyframes clock-in { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
        .days-line { color: var(--ink-3); animation: days-in 180ms ease both; }
        @keyframes days-in { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
        .milestone-line { color: var(--ink-3); animation: milestone-in 180ms ease both; }
        @keyframes milestone-in { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .records-line { animation: none; } .clock-line { animation: none; } .days-line { animation: none; } }
        @media (prefers-reduced-motion: reduce) { .milestone-line { animation: none; } }
        .pace-line { color: var(--ink-3); animation: pace-in 180ms ease both; }
        @keyframes pace-in { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .pace-line { animation: none; } }
        .day-goal-line { color: var(--ink-3); animation: pace-in 180ms ease both; }
        .day-goal-bar { height: 4px; margin: 2px 0 3px; border-radius: 2px; background: var(--line); overflow: hidden; }
        .day-goal-fill { display: block; width: 100%; height: 100%; border-radius: 2px; background: var(--acc); transform-origin: left center; transform: scaleX(0); transition: transform 180ms ease; }
        @media (prefers-reduced-motion: reduce) { .day-goal-line { animation: none; } .day-goal-fill { transition: none; } }
        .day-chart { animation: pace-in 180ms ease both; }
        .day-chart svg { display: block; width: 100%; height: 28px; margin: 2px 0 1px; }
        .day-chart polyline { fill: none; stroke: var(--acc); stroke-width: 1.6; vector-effect: non-scaling-stroke; stroke-linejoin: round; stroke-linecap: round; }
        .day-chart span { font-size: 10px; color: var(--ink-3); }
        .reward-log-line { color: var(--ink-3); animation: pace-in 180ms ease both; }
        @media (prefers-reduced-motion: reduce) { .day-chart { animation: none; } .reward-log-line { animation: none; } }
        .hist-row .dev[data-good="1"] { color: var(--acc); }
        .hist-row .dev[data-good="0"] { color: var(--warn); }
        /*
         * Official WPM from the meta package, with the stacked model's below. It only
         * appears in races that carry it; old races do not invent the value. Beside it
         * the label pushed the deviation off the card, so it takes its own line inside
         * the cell.
         */
        .hist-row .wpm { display: flex; flex-direction: column; align-items: flex-end; white-space: nowrap; }
        .hist-row .wpm .model { margin-top: 1px; font: 700 9px/1.2 var(--font-ui); letter-spacing: .04em; text-transform: lowercase; color: var(--dim-2); }
        .hist-row:first-child .wpm .model { color: var(--acc-2); }
        .hist-row .nitro-tag { margin-right: 4px; padding: 0 3px; border-radius: 3px; background: color-mix(in srgb, var(--acc) 18%, transparent); color: var(--acc); font-style: normal; font-size: 9px; letter-spacing: .06em; vertical-align: 1px; }
        .hist-row .place { color: var(--dim); }
        .hist-row .place[data-medal="1"] { color: var(--medal-1); }
        .hist-row .place[data-medal="2"] { color: var(--medal-2); }
        .hist-row .place[data-medal="3"] { color: var(--medal-3); }
        .hist-row .xp { color: var(--acc-2); }
        .hist-consistency { padding-top: 1px; }
        .hist-consistency[data-tone="good"] { color: var(--acc); }
        .hist-consistency[data-tone="bad"] { color: var(--warn); }
        .hist-tools { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 5px 0 3px; }
        .hist-tool { display: inline-flex; align-items: center; gap: 4px; font: 700 9px/1.4 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; color: var(--dim-2); }
        .hist-select { height: 23px; padding: 1px 4px; border: 1px solid var(--line); border-radius: 5px; background: var(--bg-2, transparent); color: var(--ink-2); font: 600 9.5px/1.3 var(--font-mono); letter-spacing: 0; transition: border-color .16s ease, color .16s ease, opacity .16s ease; }
        .hist-select:hover, .hist-select:focus-visible { border-color: var(--acc); color: var(--ink); }
        .hist-filter-note { margin: 0 0 4px; font: 600 9px/1.45 var(--font-mono); color: var(--dim-2); overflow-wrap: anywhere; }
        .hist-row { cursor: pointer; }
        .hist-row:focus-visible { outline: 1px solid var(--acc); outline-offset: 1px; }
        .hist-row[aria-pressed="true"] { background: color-mix(in srgb, var(--acc) 9%, transparent); }
        .hist-detail { margin-top: 6px; padding: 7px 8px; border: 1px solid var(--line); border-radius: 7px; background: color-mix(in srgb, var(--bg-2, #111) 70%, transparent); animation: histDetailIn .17s ease both; }
        .hist-detail[hidden] { display: none !important; }
        .hist-detail-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 5px; }
        .hist-detail-head b { font: 700 9.5px/1.4 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; color: var(--acc); }
        .hist-detail-close { width: auto; padding: 3px 7px; }
        .hist-detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(86px, 1fr)); gap: 3px 8px; }
        .hist-detail-cell { display: flex; justify-content: space-between; gap: 5px; font: 600 9px/1.45 var(--font-mono); color: var(--dim); }
        .hist-detail-cell b { font-weight: 600; color: var(--ink-2); white-space: nowrap; }
        .hist-acc-trend { margin: 4px 0 2px; padding-top: 5px; border-top: 1px dashed var(--line); }
        .hist-acc-trend[hidden] { display: none !important; }
        .acc-head { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 2px 8px; font: 600 9px/1.45 var(--font-mono); color: var(--dim); }
        .acc-head b { font-weight: 600; color: var(--acc-2); }
        .acc-svg { display: block; width: 100%; height: 28px; margin-top: 3px; overflow: visible; }
        .acc-line { fill: none; stroke: var(--acc-2); stroke-width: 1.5; animation: accLineIn .18s ease both; }
        .acc-avg-line { stroke: var(--dim-2); stroke-width: 1; stroke-dasharray: 3 3; }
        .hist-acc-trend[data-tone="good"] .acc-line { stroke: var(--good, var(--acc-2)); }
        .hist-acc-trend[data-tone="bad"] .acc-line { stroke: var(--bad, #ef7d7d); }
        .acc-foot { margin-top: 1px; font: 500 9px/1.4 var(--font-mono); color: var(--dim-2); }
        .hist-empty { padding-top: 2px; font: italic 500 10px/1.4 var(--font-ui); color: var(--dim-2); }
        .hist-foot { display: flex; justify-content: space-between; gap: 8px; margin-top: 6px; padding-top: 6px; border-top: 1px dashed color-mix(in srgb, var(--acc) 14%, transparent); font: 700 9px/1.4 var(--font-ui); letter-spacing: .13em; text-transform: lowercase; color: var(--dim); }
        .hist-foot b { font: 600 10px/1.4 var(--font-mono); font-variant-numeric: tabular-nums; letter-spacing: 0; color: var(--acc-2); }
        /* Last races against the average: flat bars, dashed average line and
           three metric rows. Short height/opacity transitions only; the global
           reduced-motion rule turns them off. */
        .vsavg { margin: 4px 0 7px; padding-top: 6px; border-top: 1px dashed var(--line); }
        .vsavg[hidden] { display: none !important; }
        .vsavg-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; margin-bottom: 4px; }
        .vsavg-title { font: 700 9.5px/1.4 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; color: var(--dim); }
        .vsavg-tools { display: flex; align-items: center; flex: 0 0 auto; gap: 4px; }
        .vsavg-win { display: inline-flex; gap: 2px; }
        .vsavg-win-btn, .vsavg-export { flex: 0 0 auto; width: auto; padding: 4px 7px; transition: color .16s ease, border-color .16s ease, background-color .16s ease, opacity .16s ease; }
        .vsavg-win-btn[aria-pressed="true"] { border-color: var(--acc); color: var(--acc); background: transparent; }
        .goal-row { align-items: center; gap: 8px; margin: 2px 0 6px; }
        .goal-val { display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
        .goal-row .num { width: 52px; }
        .goal-note { font: 600 9.5px/1.45 var(--font-mono); color: var(--dim-2); overflow-wrap: anywhere; text-align: right; }
        .goal-note[data-tone="good"] { color: var(--acc); }
        .goal-note[data-tone="bad"] { color: var(--warn); }
        .points-box { margin: 5px 0 8px; padding-top: 6px; border-top: 1px dashed var(--line); }
        .points-box .goal-row { margin: 0 0 5px; }
        .points-goal > span:first-child { white-space: nowrap; }
        .whatif-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; margin-bottom: 4px; font: 700 9.5px/1.4 var(--font-ui); letter-spacing: .06em; text-transform: lowercase; color: var(--dim); }
        .whatif-head span { font: 600 9px/1.3 var(--font-mono); letter-spacing: 0; color: var(--dim-2); }
        .whatif-controls { display: flex; gap: 6px; margin-bottom: 5px; }
        .whatif-field { display: flex; align-items: center; gap: 4px; flex: 1 1 0; min-width: 0; font: 600 9px/1.3 var(--font-ui); color: var(--dim-2); }
        .whatif-field .num { width: 100%; min-width: 0; height: 24px; padding: 0 5px; border: 1px solid var(--line); border-radius: 6px; background: rgba(0, 0, 0, .20); color: var(--ink); font: 600 10px/1 var(--font-mono); }
        .whatif-field .num:focus { border-color: var(--acc); }
        .whatif-field .num:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
        .whatif-out { display: grid; gap: 2px; padding: 5px 6px; border: 1px solid var(--line); border-radius: 7px; background: rgba(0, 0, 0, .16); transition: border-color .16s ease, background-color .16s ease; }
        .whatif-main { display: flex; align-items: baseline; gap: 6px; }
        .whatif-main b { font: 800 15px/1 var(--font-mono); color: var(--acc-2); font-variant-numeric: tabular-nums; }
        .whatif-main span { font: 600 9px/1.3 var(--font-ui); color: var(--dim); }
        .whatif-line { font: 600 9px/1.45 var(--font-mono); color: var(--dim-2); overflow-wrap: anywhere; }
        .whatif-out[data-tone="good"] { border-color: color-mix(in srgb, var(--acc) 42%, var(--line)); }
        .whatif-out[data-tone="good"] .whatif-main b { color: var(--acc); }
        .whatif-out[data-tone="bad"] .whatif-main b { color: var(--warn); }
        .vsavg-chart { position: relative; display: flex; align-items: flex-end; gap: 3px; height: 44px; padding: 0 2px 1px; border-bottom: 1px solid var(--line); }
        .vsavg-bar { flex: 1 1 0; height: 100%; transform-origin: bottom; border-radius: 3px 3px 0 0; background: var(--dim-2); opacity: .75; transition: transform .18s ease, opacity .18s ease; }
        .vsavg-bar[data-tone="good"] { background: var(--acc); opacity: 1; }
        .vsavg-bar[data-tone="bad"] { background: var(--warn); opacity: .9; }
        .vsavg-avg { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--ink-2); opacity: .55; pointer-events: none; }
        .vsavg-rows { display: grid; gap: 1px; margin: 4px 0 3px; }
        .vsavg-row { display: grid; grid-template-columns: 42px 1fr auto; align-items: center; gap: 6px; font: 600 9.5px/1.5 var(--font-mono); color: var(--dim); }
        .vsavg-row b { font-weight: 600; color: var(--ink-2); white-space: nowrap; }
        .vsavg-row i { font-style: normal; font-weight: 700; color: var(--dim); white-space: nowrap; }
        .vsavg-row[data-tone="good"] i { color: var(--acc); }
        .vsavg-row[data-tone="bad"] i { color: var(--warn); }
        .vsavg-summary { font: 500 9.5px/1.45 var(--font-ui); color: var(--dim-2); overflow-wrap: anywhere; }

        /* ---------- log lists ------------------------------------------------ */
        .log-toolbar { display: flex; align-items: center; gap: 7px; margin: 0 1px 9px; }
        .log-search { position: relative; display: flex; align-items: center; flex: 1 1 auto; min-width: 0; height: 28px;
                      border: 1px solid var(--line); border-radius: 8px; background: rgba(0, 0, 0, .22); }
        .log-search:focus-within { border-color: var(--acc); outline: 2px solid var(--acc); outline-offset: 1px; }
        .log-search input:focus-visible { outline: none; }
        .log-search > svg { flex: none; width: 12px; height: 12px; margin-left: 8px; color: var(--dim-2); }
        .log-search input { all: unset; flex: 1 1 auto; min-width: 0; padding: 0 5px;
                           font: 600 10px/1 var(--font-ui); color: var(--ink); }
        .log-search input::placeholder { color: var(--dim-2); }
        .log-search input::-webkit-search-cancel-button { display: none; }
        .log-clear { all: unset; flex: none; display: grid; place-items: center; width: 18px; height: 18px; margin-right: 4px;
                     border-radius: 5px; cursor: pointer; font: 700 14px/1 var(--font-ui); color: var(--dim-2); }
        .log-clear:hover { color: var(--acc); background: var(--acc-dim); }
        .log-clear:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
        .log-clear[hidden], .log-empty[hidden] { display: none; }
        .log-filter-count { flex: none; font: 700 9px/1.2 var(--font-mono); letter-spacing: .06em;
                            text-transform: lowercase; color: var(--dim-2); white-space: nowrap; }
        .log-empty { margin: 0 1px 9px; padding: 10px 8px; border: 1px dashed var(--line); border-radius: 8px;
                     text-align: center; font: 500 9.5px/1.4 var(--font-ui); color: var(--dim); }
        .log-sec-h { display: flex; align-items: center; gap: 7px; margin: 11px 1px 7px; font: 800 9px/1 var(--font-ui); letter-spacing: .16em; text-transform: lowercase; color: var(--acc); }
        .log-sec-h::before { content: ''; width: 12px; height: 1px; border-radius: 99px; background: var(--acc); }
        .log-sec-h[data-first="1"] { margin-top: 1px; }
        .log-list { display: grid; gap: 4px; }
        .log-item { display: grid; grid-template-columns: 46px 1fr auto; gap: 7px; align-items: baseline; padding: 4px 6px; border-radius: 7px; background: rgba(255, 255, 255, .022); border: 1px solid rgba(255, 255, 255, .045); font-variant-numeric: tabular-nums; transition: border-color .2s ease, transform .18s ease; }
        .log-item:hover { border-color: var(--line-strong); transform: translateX(1px); }
        .log-item i { font: 600 9px/1.4 var(--font-mono); color: var(--dim-2); font-style: normal; }
        .log-item span { font: 500 10px/1.35 var(--font-ui); color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .log-item b { font: 600 10.5px/1.35 var(--font-mono); color: var(--acc-2); }
        .log-item b[data-good="0"] { color: var(--warn); }
        .log-item.ch-item { grid-template-columns: minmax(0, 1fr) auto; }
        .log-item.ch-item b { text-align: right; white-space: nowrap; }
        .log-empty { font: italic 500 10px/1.4 var(--font-ui); color: var(--dim-2); }
        .notice-item { display: grid; grid-template-columns: 44px 1fr; gap: 7px; padding: 3px 0; font: 500 10px/1.4 var(--font-ui); color: var(--ink-2); border-bottom: 1px solid rgba(255, 255, 255, .03); }
        .notice-item:last-child { border-bottom: 0; }
        .notice-item i { font: 600 9px/1.4 var(--font-mono); color: var(--dim-2); font-style: normal; }
        .notice-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        /* ---------- switches and settings ------------------------------------ */
        .set-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 5px 0; border-bottom: 1px solid rgba(255, 255, 255, .03); }
        .set-row:last-child { border-bottom: 0; }
        .set-lbl { font: 600 10.5px/1.3 var(--font-ui); letter-spacing: .03em; color: var(--ink-2); }
        .set-lbl i { display: block; margin-top: 2px; font: 500 9px/1.25 var(--font-ui); font-style: normal; letter-spacing: .04em; color: var(--dim-2); }
        .set-val { display: inline-flex; align-items: center; gap: 8px; }
        .set-val b { font: 600 9px/1 var(--font-mono); letter-spacing: .06em; text-transform: lowercase; color: var(--dim); }
        .set-val b[data-on="1"] { color: var(--acc); }
        .set-val b[data-state="on"] { color: var(--acc); }
        .set-val b[data-state="blocked"] { color: var(--warn); }
        .set-val b[data-state="ready"], .set-val b[data-state="waiting"] { color: var(--dim); }
        .set-val b[data-state="n/a"] { color: var(--warn); }
        .set-row.afk-health-row .set-val { min-width: 0; max-width: 58%; }
        .set-row.afk-health-row .set-val b { white-space: normal; text-align: right; line-height: 1.35; }
        .afk-health-reset { all: unset; flex: none; padding: 2px 5px; border-radius: 5px; cursor: pointer; color: var(--dim); border: 1px solid var(--line); font: 700 9px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; }
        .afk-health-reset:hover, .afk-health-reset:focus-visible { color: var(--acc-2); border-color: var(--line-strong); }
        .afk-health-reset:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
        .set-val b[data-field="nitroPreview"] { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-transform: none; letter-spacing: 0; color: var(--ink); }
        .set-val b[data-field="nitroPreview"][data-good="1"] { color: var(--acc); }
        .set-val b[data-field="nitroPreview"][data-good="0"] { color: var(--warn); }
        /*
         * At 320 px the rail leaves the row too narrow for the label and the word at
         * once: the value drops to the second line and aligns right instead of pushing
         * the panel off the viewport.
         */
        .set-row.nitro-target-row { flex-wrap: wrap; }
        .set-row.nitro-target-row .set-val { min-width: 0; max-width: 100%; margin-left: auto; }
        .set-row.nitro-strategy-row { flex-wrap: wrap; }
        .set-row.nitro-strategy-row .set-val { min-width: 0; max-width: 100%; margin-left: auto; }
        .nitro-strategy { max-width: 100%; padding: 4px 6px; border-radius: 7px; cursor: pointer; color: var(--ink-2); background: rgba(0, 0, 0, .32); border: 1px solid var(--line); font: 700 9px/1.2 var(--font-mono); letter-spacing: .03em; text-transform: lowercase; }
        .nitro-strategy:hover { color: var(--acc-2); border-color: var(--line-strong); }
        .nitro-strategy:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .nitro-strategy option { color: var(--ink); background: var(--bg-lo); }
        .row.nitro-delta-row b[data-good="1"] { color: var(--acc); }
        .row.nitro-delta-row b[data-good="0"] { color: var(--warn); }

        /*
         * iOS-style switch with spring: the spring is in linear() and cubic-bezier is
         * the fallback for old browsers.
         */
        .sw { all: unset; position: relative; flex: none; width: 34px; height: 18px; border-radius: 999px; cursor: pointer; background: rgba(255, 255, 255, .09); border: 1px solid rgba(255, 255, 255, .12); transition: background .25s ease, border-color .25s ease; }
        .sw::after { content: ''; position: absolute; top: 1px; left: 1px; width: 14px; height: 14px; border-radius: 50%; background: var(--ink);  transition: transform .32s cubic-bezier(.34, 1.4, .5, 1); transition: transform .32s linear(0, 0.3 14%, 0.84 30%, 1.07 46%, 1.02 60%, 0.998 74%, 1); }
        .sw[data-on="1"] { background: var(--acc); border-color: color-mix(in srgb, var(--acc) 55%, transparent);  }
        .sw[data-on="1"]::after { transform: translateX(16px); }
        .sw:hover { border-color: var(--line-strong); }
        .sw:active::after { width: 17px; }

        .seg { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; padding: 3px; border-radius: 9px; background: rgba(0, 0, 0, .32); border: 1px solid var(--line); }
        .seg-glide { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / 3); border-radius: 7px; background: var(--acc-dim); border: 1px solid var(--line-strong);  transition: transform .32s cubic-bezier(.34, 1.4, .5, 1); transition: transform .32s linear(0, 0.3 14%, 0.84 30%, 1.07 46%, 1.02 60%, .998 74%, 1); }
        .seg[data-index="1"] .seg-glide { transform: translateX(100%); }
        .seg[data-index="2"] .seg-glide { transform: translateX(200%); }
        .seg-btn { all: unset; position: relative; z-index: 1; padding: 5px 0; text-align: center; border-radius: 7px; cursor: pointer; font: 700 9px/1 var(--font-ui); letter-spacing: .12em; text-transform: lowercase; color: var(--dim); transition: color .2s ease; }
        .seg-btn:hover { color: var(--acc-2); }
        .seg[data-index="0"] .seg-btn[data-pace="soft"], .seg[data-index="1"] .seg-btn[data-pace="balanced"], .seg[data-index="2"] .seg-btn[data-pace="fast"] { color: var(--acc); }
        /*
         * Same segmented control for the motion level; the index moves the slider and
         * colour marks the choice.
         */
        .seg.motion-seg { margin-top: 6px; }
        .set-lbl.motion-lbl { margin-top: 9px; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, .03); }
        .seg.motion-seg[data-index="0"] .seg-btn[data-motion-btn="calm"],
        .seg.motion-seg[data-index="1"] .seg-btn[data-motion-btn="standard"],
        .seg.motion-seg[data-index="2"] .seg-btn[data-motion-btn="full"] { color: var(--acc); }

        .sld { -webkit-appearance: none; appearance: none; width: 100%; height: 22px; margin: 2px 0 0; background: transparent; cursor: pointer; }
        .sld::-webkit-slider-runnable-track { height: 4px; border-radius: 99px; background: var(--acc-dim); }
        .sld::-webkit-slider-thumb { -webkit-appearance: none; width: 13px; height: 13px; margin-top: -4.5px; border-radius: 50%; background: var(--ink); border: 1px solid color-mix(in srgb, var(--acc) 80%, transparent);  transition: transform .16s cubic-bezier(.34, 1.5, .5, 1); }
        .sld:active::-webkit-slider-thumb { transform: scale(1.25); }
        .sld:focus-visible { outline: 2px solid var(--acc); outline-offset: 3px; border-radius: 99px; }
        .sld-ends { display: flex; justify-content: space-between; font: 600 9px/1.2 var(--font-mono); letter-spacing: .08em; color: var(--dim-2); }
        .active-days-row b { color: var(--acc-2); }
        .day-picks { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin: 5px 0 3px; }
        .day-btn { all: unset; padding: 5px 0; text-align: center; border-radius: 6px; cursor: pointer; font: 700 9.5px/1 var(--font-mono); color: var(--dim); background: rgba(255, 255, 255, .04); border: 1px solid var(--line); transition: color .16s ease, background .16s ease, border-color .16s ease; }
        .day-btn:hover { color: var(--acc-2); border-color: var(--line-strong); }
        .day-btn[data-on="1"] { color: var(--acc); background: var(--acc-dim); border-color: var(--line-strong); }
        .day-btn:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }

        .act { all: unset; flex: 1 1 0; padding: 6px 0; text-align: center; border-radius: 8px; cursor: pointer; font: 700 9px/1 var(--font-ui); letter-spacing: .12em; text-transform: lowercase; color: var(--ink-2); background: rgba(255, 255, 255, .045); border: 1px solid var(--line); transition: color .18s ease, background .18s ease, border-color .18s ease, transform .12s ease; }
        .cfg-actions { flex-wrap: wrap; }
        .cfg-actions .act { box-sizing: border-box; flex: 1 1 calc(33.333% - 4px); }
        .act:hover { color: var(--acc); background: var(--acc-dim); border-color: var(--line-strong); }
        .act:active { transform: translateY(1px); }
        .act:disabled { opacity: .38; cursor: not-allowed; color: var(--dim-2); background: transparent; border-color: var(--line); }
        .act[data-copied="1"], .act[data-copied="1"]:hover { color: var(--acc); border-color: var(--acc); background: var(--acc-dim); }
        .act[data-act="report"] { color: var(--ink-warn); border-color: color-mix(in srgb, var(--warn) 26%, transparent); }
        .act[data-act="report"]:hover { color: var(--ink-warn-hi); background: color-mix(in srgb, var(--warn) 12%, transparent); border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
        .cfg-text { display: block; width: 100%; height: 46px; margin-top: 7px; padding: 6px 7px; resize: vertical; color: var(--ink); background: rgba(0, 0, 0, .35); border: 1px solid var(--line); border-radius: 8px; font: 500 9.5px/1.35 var(--font-mono); }
        .cfg-text:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; border-color: var(--line-strong); }
        .cfg-note { margin-top: 6px; font: 500 9px/1.35 var(--font-ui); color: var(--dim); }

        .keys { display: grid; gap: 3px; }
        .key-row { display: grid; grid-template-columns: auto 1fr; gap: 8px; align-items: baseline; font: 500 10px/1.4 var(--font-ui); color: var(--ink-2); }
        .key-row kbd { padding: 2px 6px; border-radius: 5px; font: 600 9px/1.2 var(--font-mono); color: var(--acc); background: color-mix(in srgb, var(--acc) 10%, transparent); border: 1px solid color-mix(in srgb, var(--acc) 24%, transparent); white-space: nowrap; }
        .about { font: 500 10px/1.5 var(--font-ui); color: var(--dim); }
        .about b { color: var(--acc-2); font-weight: 700; }

        /* ---------- status bar and actions ----------------------------------- */
        .foot { padding: 7px 11px 8px; border-top: 1px solid var(--line); background: transparent; }
        .status { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 26px; margin-bottom: 6px; font: 500 9.5px/1.35 var(--font-ui); color: var(--dim); }
        /* Repo agent line: one flat rule with a left mark, monospace numbers. */
        .agent-line { display: flex; align-items: center; gap: 7px; min-width: 0; margin: 0 0 6px; padding: 5px 8px; border: 1px solid var(--line); border-left: 2px solid var(--acc); border-radius: 6px; background: var(--card); font: 600 9.5px/1.35 var(--font-mono); color: var(--dim); letter-spacing: .01em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
        .agent-line::before { content: ""; flex: 0 0 auto; width: 6px; height: 6px; border-radius: 50%; background: var(--acc); }
        .agent-line[data-agent="idle"]::before { background: var(--dim-2); }
        .agent-line[data-blocked]:not([data-blocked="0"]) { border-left-color: var(--warn); }
        .agent-line[data-blocked]:not([data-blocked="0"])::before { background: var(--warn); }
        .foot-bar { display: flex; align-items: center; flex-wrap: nowrap; min-width: 0; gap: 5px; overflow: hidden; white-space: nowrap; font: 600 9px/1 var(--font-mono); font-variant-numeric: tabular-nums; letter-spacing: .05em; text-transform: lowercase; color: var(--dim-2); }
        .led { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dim-2);  transition: background .25s ease; }
        .panel[data-state="running"] .led { background: var(--acc);  animation: nt-pulse 1.9s ease-in-out infinite; }
        .panel[data-state="paused"] .led { background: var(--warn);  }
        .panel[data-state="break"] .led { background: var(--info);  }
        .foot-bar b { color: color-mix(in srgb, var(--ink) 88%, var(--dim)); font-weight: 700; }
        .foot-bar [data-field="footAcc"] { color: var(--acc-2); }
        .foot-bar .fsep { opacity: .35; }
        .foot-bar .hint { margin-left: auto; color: var(--dim-2); }
        .panel[data-foot="compact"] .foot-bar { gap: 7px; }
        .panel[data-foot="compact"] .foot-bar [data-field="footMode"],
        .panel[data-foot="compact"] .foot-bar [data-field="footCap"],
        .panel[data-foot="compact"] .foot-bar .hint,
        .panel[data-foot="compact"] .foot-bar .fsep { display: none; }
        .panel[data-foot="hidden"] .foot-bar { display: none; }
        .panel[data-standby="1"] .foot-bar .led { background: var(--info);  }
        /*
         * Stopped (no NORMAL mode): amber in the bar and on the live card label. It is a
         * state, and it must be visible at a glance.
         */
        .panel[data-stopped="1"][data-mode="auto"] .foot-bar .led { background: var(--warn);  }
        .panel[data-stopped="1"][data-mode="auto"] .foot-bar b[data-field="footState"] { color: var(--ink-warn-hi); }
        .panel[data-stopped="1"][data-mode="auto"] .card-s[data-field="liveTag"] { color: var(--warn); }

        /*
         * model Δ mini-chart: the dotted line is zero; area and line use the theme
         * accent and need no canvas.
         */
        .spark { display: block; width: calc(100% - 22px); height: 24px; margin: 0 11px 6px; overflow: visible; }
        .spark-line { fill: none; stroke: var(--acc); stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; transition: opacity .2s ease; }
        .spark-area { fill: color-mix(in srgb, var(--acc) 16%, transparent); stroke: none; }
        .spark-zero { stroke: color-mix(in srgb, var(--acc) 22%, transparent); stroke-width: .6; stroke-dasharray: 2 3; }
        .spark[data-empty="1"] { display: none; }

        .actions { display: flex; gap: 6px; padding: 0 11px 11px; }
        .toggle { all: unset; flex: 1 1 auto; padding: 9px 0; text-align: center; border-radius: 9px; cursor: pointer; font: 800 9.5px/1 var(--font-ui); letter-spacing: .16em; text-transform: lowercase; color: var(--ink); background: var(--acc-dim); border: 1px solid color-mix(in srgb, var(--acc) 34%, transparent); transition: filter .15s ease, transform .1s ease; }
        .toggle:hover { filter: brightness(1.16);  }
        .toggle:active { transform: translateY(1px); }
        .panel[data-state="paused"] .toggle { color: var(--ink); background: var(--acc-dim); border-color: color-mix(in srgb, var(--acc) 50%, transparent); }
        .stop { all: unset; flex: none; display: grid; place-items: center; padding: 9px 14px; border-radius: 9px; cursor: pointer; font: 800 9.5px/1 var(--font-ui); letter-spacing: .14em; text-transform: lowercase; color: var(--ink-bad); background: color-mix(in srgb, var(--bad) 12%, transparent); border: 1px solid color-mix(in srgb, var(--bad) 32%, transparent); transition: filter .15s ease, transform .1s ease, color .2s ease, background .2s ease, border-color .2s ease; }
        .stop:hover { filter: brightness(1.16);  }
        .stop:active { transform: translateY(1px); }
        .stop[data-pending="true"] { color: var(--ink-warn); background: color-mix(in srgb, var(--warn) 18%, transparent); border-color: color-mix(in srgb, var(--warn) 42%, transparent); }
        /* Stopped has nothing to stop: the button dims instead of closing an already closed session. */
        .stop:disabled { opacity: .42; cursor: not-allowed; color: var(--dim); background: rgba(255, 255, 255, .03); border-color: var(--line); }
        .stop:disabled:hover, .stop:disabled:active { filter: none;  transform: none; }
        .gear { all: unset; flex: none; display: grid; place-items: center; width: 32px; border-radius: 9px; cursor: pointer; color: var(--dim); background: rgba(255, 255, 255, .04); border: 1px solid var(--line); transition: filter .15s ease, color .18s ease, background .18s ease, border-color .18s ease, transform .12s ease; }
        .gear:hover { color: var(--acc); background: var(--acc-dim); border-color: var(--line-strong); }
        .gear:active { transform: scale(.94); }
        .gear[data-open="1"] { color: var(--acc); background: var(--acc-dim); border-color: var(--line-strong);  }
        .gear svg { width: 14px; height: 14px; display: block; }

        /* ---------- simple finish -------------------------------------------- */
        /*
         * A second pass, flat and quiet: fewer ornaments, more air and one hierarchy.
         * The views stay the same; only the skin around them changes.
         */
        .panel {
          width: 356px;
          background: var(--bg-hi);
          border-radius: 12px;
          
          font-family: var(--font-ui);
        }
        .head { gap: 7px; padding: 10px 11px 8px; }
        .mark { width: 27px; height: 27px; border-radius: 8px;  }
        .mark svg { width: 19px; height: 19px; filter: none; }
        .title { font-size: 15px; letter-spacing: .1em;  }
        .sub { margin-top: 3px; font-size: 11px; letter-spacing: .08em; color: var(--dim); }
        .chips-row { flex-wrap: wrap; row-gap: 5px; padding: 0 11px 9px; }
        .pace, .mode, .cap { padding: 4px 7px; border-radius: 6px; font-size: 9px; letter-spacing: .08em; }
        .cap { flex: 0 1 auto; }

        .main { border-top-color: var(--line); }
        .rail { padding: 8px 5px; background: transparent; }
        .rail-glide { left: 5px; top: 8px; width: 30px; height: 30px; border-radius: 7px; background: var(--acc-dim);  }
        .rail-btn { width: 30px; height: 30px; border-radius: 7px; }
        .views { padding: 10px 11px 11px; }
        .view-head { align-items: center; margin-bottom: 9px; padding-bottom: 7px; border-bottom-color: var(--line); }
        .view-head span { gap: 6px; font-size: 9px; letter-spacing: .13em; color: var(--dim); }
        .view-head span::before { width: 5px; height: 5px; border-radius: 2px;  }
        .view-head b { font-size: 9px; color: var(--dim-2); }

        .card { margin-bottom: 8px; padding: 10px; border-radius: 9px; background: rgba(255, 255, 255, .03); border-color: var(--line);  transition: border-color .2s ease; }
        .card:hover { border-color: var(--line-strong);  }
        .card-h { align-items: center; margin-bottom: 7px; padding-bottom: 6px; border-bottom: 1px solid var(--card-rule); }
        .card-t { font-size: 9px; letter-spacing: .13em; color: var(--ink-2); }
        .card-s { font-size: 9px; color: var(--dim); }
        .hero { padding: 10px 0 9px; }
        .stat b { font-size: 28px;  }
        .stat b[data-good="1"] {  }
        .stat b[data-good="0"] {  }
        .stat span { margin-top: 5px; font-size: 9px; letter-spacing: .13em; color: var(--dim); }
        .auto-pace { margin-top: 3px; padding: 3px 7px; border-color: var(--line); background: transparent; color: var(--dim); font-size: 9px; letter-spacing: .05em; }
        .auto-pace::before { width: 4px; height: 4px;  }

        /*
         * Live and Season metrics read as a grid, not a long list: two columns, label
         * above and value below.
         */
        .v-stats .live-card .rows,
        .v-stats .season-card .rows { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; margin-top: 8px; border: 1px solid var(--line); border-radius: 7px; overflow: hidden; background: var(--line); }
        .v-stats .season-card .rows { grid-template-columns: .9fr 1.1fr; }
        .v-stats .live-card .rows .row,
        .v-stats .season-card .rows .row { display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start; gap: 2px; min-width: 0; padding: 7px 8px; border: 0; background: rgba(0, 0, 0, .16); }
        .v-stats .live-card .rows .row > span,
        .v-stats .season-card .rows .row > span { font-size: 9px; letter-spacing: .08em; color: var(--dim-2); }
        .v-stats .live-card .rows .row b,
        .v-stats .season-card .rows .row b { width: 100%; text-align: left; white-space: normal; overflow-wrap: anywhere; font-size: 10.5px; line-height: 1.3; color: var(--ink-2); }
        .v-stats .live-card .rows .result-row,
        .v-stats .live-card .rows .tanda-row,
        .v-stats .live-card .rows .watch-row { grid-column: 1 / -1; }
        .v-stats .season-card .rows .row b { font-size: 9.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .v-stats .live-card .rows .row.secondary { display: none; }

        /* ---------- account -------------------------------------------------- */
        /*
         * The Live view no longer only says the target: it shows the account that was
         * read, the history used and when the last read happened.
         */
        .account-card .acct-top { display: flex; align-items: center; justify-content: space-between; gap: 7px; margin: -1px 0 6px; }
        .account-card .acct-id { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 10px/1.2 var(--font-mono); color: var(--acc-2); }
        .account-card .acct-refresh { flex: 0 0 auto; padding: 4px 8px; font-size: 9px; }
        .account-card .acct-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; overflow: hidden; border: 1px solid var(--line); border-radius: 7px; background: var(--line); }
        .account-card .acct-metrics > div { min-width: 0; padding: 6px 7px; background: rgba(0, 0, 0, .16);  }
        .account-card .acct-metrics b { display: block; font: 700 15px/1.1 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--ink); }
        .account-card .acct-metrics span { display: block; margin-top: 2px; font: 700 9px/1.2 var(--font-ui); letter-spacing: .1em; text-transform: lowercase; color: var(--dim-2); }
        .account-card .rows { margin-top: 7px; }
        .account-card .acct-state { font-weight: 700; letter-spacing: .08em; text-transform: lowercase; }
        .account-card .acct-state[data-state="ready"] { color: var(--acc); }
        .account-card .acct-state[data-state="reading"] { color: var(--info); }
        .account-card .acct-state[data-state="warn"] { color: var(--warn); }
        .account-card .acct-state[data-state="idle"] { color: var(--dim-2); }
        .season-card .season-name { margin: 1px 0 7px; font-size: 13px; }
        .season-card .season-actions { margin-top: 7px; }
        .season-card .season-actions .act { font-size: 9px; padding: 5px 9px; }
        .update-card .season-actions .act { flex: 0 1 auto; }

        .foot { padding: 7px 11px 8px; background: transparent; }
        .status { min-height: 0; margin-bottom: 6px; font-size: 9px; color: var(--dim); }
        .foot-bar { font-size: 9px; letter-spacing: .03em; }
        .actions { padding: 0 11px 11px; }
        .toggle { padding: 9px 0; border-radius: 8px; background: var(--acc-dim); border-color: var(--line-strong);  }
        .toggle:hover {  }
        .stop { border-radius: 8px; background: color-mix(in srgb, var(--bad) 12%, transparent); border-color: color-mix(in srgb, var(--bad) 28%, transparent); }
        .stop:hover {  }
        .gear { border-radius: 8px; }
        .act { border-radius: 7px; text-decoration: none; }
        .theme { border-radius: 7px; }

        /* ---------- theme selector ------------------------------------------- */
        .themes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; margin-top: 2px; }
        .theme { all: unset; display: flex; flex-direction: column; gap: 4px; padding: 5px 5px 4px; border-radius: 8px; cursor: pointer; border: 1px solid var(--line); background: rgba(255, 255, 255, .022); transition: border-color .18s ease, background .18s ease, transform .12s ease; }
        .theme:hover { border-color: var(--line-strong); transform: translateY(-1px); }
        .theme:active { transform: translateY(0) scale(.97); }
        .theme:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .theme i { position: relative; display: block; height: 18px; border-radius: 5px; border: 1px solid rgba(255, 255, 255, .08); overflow: hidden; }
        .theme i::after { content: ''; position: absolute; left: 4px; right: 4px; bottom: 3px; height: 3px; border-radius: 0; background: var(--sw, #ff6b35); }
        .theme span { text-align: center; font: 700 9px/1 var(--font-ui); letter-spacing: .12em; text-transform: lowercase; color: var(--dim-2); }
        .theme[aria-pressed="true"] { border-color: var(--line-strong); background: var(--acc-dim);  }
        .theme[aria-pressed="true"] span { color: var(--acc); }
        .theme[aria-pressed="true"] i {  }
        /* Samples do not inherit the active theme: each tile shows its own. */
        .theme i.sw-paper { background: #f7f5ef; --sw: #b4400f; }
        .theme i.sw-carbon { background: #07121b; --sw: #ff6b35; }
        .theme i.sw-aurora { background: #061616; --sw: #2dd4bf; }
        .theme i.sw-sunset { background: #1a0d0a; --sw: #ff8a4c; }
        .theme i.sw-ice { background: #07121c; --sw: #5ad8ff; }
        .theme i.sw-violet { background: #120b1b; --sw: #c08bff; }
        .theme i.sw-rgb { background: #ff5f6d; --sw: #b06bff; }

        .rgb-lab { display: grid; gap: 7px; margin-top: 8px; padding: 8px; border: 1px solid var(--line); border-radius: 9px; background: rgba(0, 0, 0, .2); }
        .rgb-lab-h { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
        .rgb-lab-h span { color: var(--ink-2); font: 800 9px/1 var(--font-ui); letter-spacing: .14em; text-transform: lowercase; }
        .rgb-lab-h b { color: var(--dim); font: 600 9px/1 var(--font-ui); }
        .rgb-colors { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
        .rgb-colors label { display: grid; gap: 4px; color: var(--dim); font: 600 9px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; }
        .rgb-colors input { width: 100%; height: 24px; padding: 2px; border: 1px solid var(--line); border-radius: 6px; background: rgba(255, 255, 255, .03); cursor: pointer; }
        .rgb-speed { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
        .rgb-speed button { all: unset; padding: 5px 0; border: 1px solid var(--line); border-radius: 6px; background: rgba(255, 255, 255, .025); color: var(--dim); text-align: center; cursor: pointer; font: 700 9px/1 var(--font-mono); transition: color .16s ease, border-color .16s ease, background .16s ease; }
        .rgb-speed button[aria-pressed="true"] { color: var(--acc); border-color: var(--line-strong); background: var(--acc-dim); }
        .rgb-range { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 5px; color: var(--dim); font: 600 9px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; }
        .rgb-range output { color: var(--ink-2); font-family: var(--font-mono); }
        .rgb-range input { grid-column: 1 / -1; width: 100%; height: 14px; margin: 0; accent-color: var(--acc); cursor: pointer; }
        .rgb-mode { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--dim); font: 600 9px/1 var(--font-ui); letter-spacing: .08em; text-transform: lowercase; }
        .rgb-mode select { min-width: 0; max-width: 58%; padding: 4px 6px; border: 1px solid var(--line); border-radius: 6px; background: rgba(255, 255, 255, .04); color: var(--ink-2); font: 600 9px/1 var(--font-ui); cursor: pointer; }
        .rgb-lab input:focus-visible, .rgb-lab button:focus-visible, .rgb-lab select:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }

        /* ---------- screen --------------------------------------------------- */
        /*
         * Density, scale, contrast and race focus are root-node attributes; the model
         * lives in visualPrefs and CSS does the rest.
         */
        .focus-strip { display: none; align-items: center; gap: 7px; margin: 3px 0 7px; padding: 5px 7px; border: 1px solid var(--line); border-radius: 7px; background: color-mix(in srgb, var(--acc) 8%, transparent);  }
        .panel[data-state="running"][data-focus="on"] .focus-strip { display: flex; }
        .panel[data-state="running"][data-focus="on"] .account-card { display: none; }
        .focus-strip b { min-width: 0; flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 9.5px/1.2 var(--font-ui); color: var(--ink-2); }
        .focus-state { flex: none; padding: 2px 6px; border-radius: 999px; background: var(--acc); color: var(--ink-on-acc); font: 800 9px/1 var(--font-ui); letter-spacing: .1em; }
        .sr-only { position: absolute !important; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

        .rhythm { margin: 5px 2px 2px; }
        .rhythm[data-ready="0"] { display: none; }
        .rhythm-chart { display: block; width: 100%; height: 34px; overflow: visible; }
        .rhythm-band { fill: color-mix(in srgb, var(--acc) 13%, transparent); }
        .rhythm-target { stroke: color-mix(in srgb, var(--acc) 50%, transparent); stroke-width: .8; stroke-dasharray: 2 2; }
        .rhythm-line { fill: none; stroke: var(--acc); stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; }
        .rhythm-note { margin-top: 2px; font: 600 9px/1.25 var(--font-ui); letter-spacing: .03em; color: var(--dim); }

        .panel[data-density="compact"] .card { margin-bottom: 6px; padding: 8px; }
        .panel[data-density="compact"] .views { padding: 8px 9px 9px; }
        .panel[data-density="compact"] .hero { padding: 7px 0; }
        .panel[data-density="compact"] .stat b { font-size: 24px; }
        .panel[data-density="compact"] .v-stats .live-card .rows .row,
        .panel[data-density="compact"] .v-stats .season-card .rows .row { padding: 5px 7px; }

        @media (min-width: 361px) {
          .panel[data-scale="115"]:not([data-collapsed="true"]) { width: 380px; }
        }

        .panel[data-contrast="high"] {
          --ink: #ffffff;
          --ink-2: #eef6f1;
          --dim: #bdcbc3;
          --dim-2: #b7c6be;
          --line: rgba(255, 255, 255, .22);
          --line-strong: rgba(255, 255, 255, .4);
          --card-rule: rgba(255, 255, 255, .14);
        }
        .panel[data-contrast="high"] .card-s,
        .panel[data-contrast="high"] .row > span { color: var(--ink-2); }

        /* ---------- collapsed ------------------------------------------------ */
        /*
         * Collapsed: header with the LED and name, and the three buttons. Everything
         * else is gone; that is what the button is for.
         */
        .panel[data-collapsed="true"] { width: auto; min-width: 210px; }
        .panel[data-collapsed="true"] .main,
        .panel[data-collapsed="true"] .foot,
        .panel[data-collapsed="true"] .chips-row { display: none; }
        .panel[data-collapsed="true"] .head { padding-bottom: 9px; }
        .panel[data-collapsed="true"] .actions { padding-top: 0; }

        /*
         * In a narrow window the account takes the name's place. It is removed before
         * the title starts to clip.
         */
        @media (max-width: 360px) {
          :host { left: 12px !important; }
          .panel {
            width: calc(100vw - 24px);
            max-width: calc(100vw - 24px);
          }
          .views { padding-inline: 9px; }
          .context-banner { margin-inline: 9px; }
          .context-copy > span { white-space: normal; }
          .who { display: none; }
        /*
         * With the narrow column the LIVE header can wrap the age: the ornament is
         * removed before it floats above the dots.
         */
          .card.live-card > .ghost { display: none; }
        }

        /*
         * Below 330 px the last-races card is too short for five columns: the DEV title
         * was clipped against the card edge. The header now announces only place, xp and
         * wpm.
         */
        @media (max-width: 330px) {
          .hist-head, .hist-row { grid-template-columns: 34px 34px 46px 1fr; }
          .hist-head > :nth-child(5), .hist-row > .dev { display: none; }
        }

        /*
         * On short screens the whole panel scrolls internally: the header and actions
         * never leave the viewport.
         */
        @media (max-height: 420px) {
          :host { bottom: 8px !important; }
          .panel { max-height: calc(100vh - 16px); }
          .head { padding-top: 7px; padding-bottom: 6px; }
          .chips-row { padding-bottom: 6px; }
          .context-banner { padding-block: 6px; margin-bottom: 6px; }
          .foot { padding-block: 5px; }
          .actions { padding-bottom: 8px; }
        }

        /*
         * 160 CSS px (320 physical px at 200%): the side rail and the button column no
         * longer fit. The panel becomes one column, the rail moves to the top and views
         * scroll inside a maximum height.
         */
        @media (max-width: 200px) {
          :host { left: 8px !important; }
          .panel {
            display: flex;
            flex-direction: column;
            width: calc(100vw - 16px);
            max-width: calc(100vw - 16px);
            max-height: calc(100vh - 32px);
          }
          .panel[data-collapsed="true"] { min-width: 0; }
          .head { flex: none; gap: 6px; padding: 8px 8px 6px; }
          .head::after { left: 8px; right: 8px; }
          .head .dot,
          .head .who,
          .head .sub { display: none; }
          .head .ghlink { display: grid; place-items: center; width: 22px; height: 22px; padding: 0; }
          .head .uimode { display: none; }
          .head .ghlink span { display: none; }
          .title { font-size: 11px; letter-spacing: .08em; }
          .chips-row { flex: none; flex-wrap: wrap; row-gap: 5px; padding: 0 8px 7px; }
          .chips-row > * { flex: 0 1 auto; white-space: nowrap; }
          .set-row { flex-direction: column; align-items: stretch; gap: 4px; }
          .set-row .set-val { justify-content: flex-end; margin-left: auto; }
          .main { flex: 1 1 auto; min-height: 0; flex-direction: column; }
          .rail {
            flex: none;
            flex-direction: row;
            justify-content: space-around;
            padding: 4px;
            border-right: 0;
            border-bottom: 1px solid var(--line);
          }
          .rail-glide { display: none; }
          .rail-btn { width: 24px; height: 24px; border-radius: 7px; }
          .rail-btn svg { width: 13px; height: 13px; }
          .rail-btn::after { display: none; }
          .views { flex: 1 1 auto; min-height: 0; max-height: none; padding: 8px; }
          .foot { display: none; }
          .actions { flex: none; gap: 5px; padding: 0 8px 8px; }
          .actions .gear,
          .actions .sess-copy { display: none; }
          .actions .stop { padding-left: 10px; padding-right: 10px; }
        }


        /* ---------- Live: five decisions, nothing else ---------------------- */
        /* The Live view answers only: how fast the site says I am, accuracy,
           target, race number and state. Account, season, history, charts,
           ghosts and secondary telemetry stay in their own views or hidden. */
        .v-stats .account-card,
        .v-stats .season-card,
        .v-stats .card:not(.live-card) { display: none; }
        .v-stats .live-card > .ghost,
        .v-stats .live-card .livedots,
        .v-stats .live-card .rhythm,
        .v-stats .live-card .spark,
        .v-stats .live-card .prog,
        .v-stats .live-card .auto-pace,
        .v-stats .live-card .rows,
        .v-stats .live-card .focus-strip,
        .v-stats .live-card .card-h,
        .v-stats .context-banner,
        .v-stats .race-line { display: none; }
        .panel[data-tab="stats"] .context-banner,
        .panel[data-tab="stats"] .chips-row,
        .panel[data-tab="stats"] .foot,
        .panel[data-tab="stats"] .v-stats .live-card .focus-strip,
        .v-stats .live-card .live-tag { display: none; }
        .panel[data-tab="stats"] .title,
        .panel[data-tab="stats"] .actions .act,
        .panel[data-tab="stats"] .actions .toggle,
        .panel[data-tab="stats"] .actions .stop { font-weight: 600; }
        .panel[data-tab="stats"] .sub { font-weight: 400; }
        .panel[data-tab="stats"] .title {  }
        .panel[data-tab="stats"] .rail { background: transparent; }
        .panel[data-tab="stats"] .rail-glide {  }
        .panel[data-tab="stats"] .actions .toggle,
        .panel[data-tab="stats"] .actions .toggle:hover,
        .panel[data-tab="stats"] .actions .toggle:active,
        .panel[data-tab="stats"] .actions .stop,
        .panel[data-tab="stats"] .actions .stop:hover,
        .panel[data-tab="stats"] .actions .stop:active {
          background: color-mix(in srgb, var(--acc) 16%, transparent);
          
        }
        .panel[data-tab="stats"] .actions .stop,
        .panel[data-tab="stats"] .actions .stop:hover,
        .panel[data-tab="stats"] .actions .stop:active {
          background: color-mix(in srgb, var(--bad) 14%, transparent);
        }
        .v-stats .live-card { border-color: var(--line); }
        .panel[data-state="running"] .v-stats .live-card { border-color: color-mix(in srgb, var(--acc) 30%, transparent); }
        .panel[data-state="running"] .v-stats .hg-live span::before {
          content: ''; display: inline-block; width: 5px; height: 5px; margin-right: 5px;
          border-radius: 50%; background: var(--acc); vertical-align: 1px;
          animation: nt-pulse 1.7s ease-in-out infinite;
        }
        .v-stats .hero { padding: 4px 2px 12px; grid-template-columns: 1fr 1px 1fr; }
        .live-facts {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          border-top: 1px solid var(--line);
          padding-top: 10px;
          gap: 8px;
        }
        .fact { min-width: 0; }
        .fact b {
          display: block;
          font: 600 15px/1.2 var(--font-ui);
          font-variant-numeric: tabular-nums;
          color: var(--ink);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .fact span {
          display: block;
          margin-top: 3px;
          font: 400 12px/1.2 var(--font-ui);
          letter-spacing: .07em;
          text-transform: lowercase;
          color: var(--dim);
        }
        .v-stats .views { padding: 8px; }
        .v-stats .view-head { display: none; }
        .v-stats .live-card { margin: 0; }
        .v-stats .main { align-items: stretch; }
        .head::before, .head .dot::after { display: none; }
        .card > .ghost { display: none; }

        /*
         * When the system asks for less animation, entrance animations (large and
         * decorative) are removed but short state changes remain: the switch and slider
         * spring is information (it says whether something is on), not ornament.
         */
        @media (prefers-reduced-motion: reduce) {
          .panel, .panel[data-fresh="1"] .card, .view, .stat b.bump, .recent-pair i.bump, .prog::after,
          .panel .dot, .panel .led, .theme i.sw-rgb, .panel[data-theme="rgb"] .title,
          .panel .head::before, .panel .head .dot::after, .panel .mark svg, .panel .livedots i,
          .panel .race-line::after, .panel .theme[aria-pressed="true"] i, .panel .update-card,
          .panel .row.streak-row b, .panel .result-row,
          .panel .v-stats .hg-live span::before,
          .panel[data-theme="rgb"], .panel[data-theme="rgb"]::after { animation: none !important; }
        }

        /* ---------- paper: the light, calm default --------------------------- */
        /*
         * Warm white, one green ink, no glow, no gradient, no shadow. Five
         * numbers and the race counts are the whole first screen.
         */
        .panel[data-theme="paper"] {
          color-scheme: light;
          --acc: #b4400f;
          --acc-2: #8f330c;
          --acc-dim: #f3e5d8;
          --line: #e7e4db;
          --line-strong: #d9d5c9;
          --card-rule: #efede6;
          --ink: #1d1f1c;
          --ink-2: #333730;
          --dim: #5e655b;
          --dim-2: #666d62;
          --warn: #8a5200;
          --bad: #a12a2a;
          --info: #245d78;
          --ink-warn: #6d4100;
          --ink-warn-hi: #5a3600;
          --ink-bad: #8c2323;
          --ink-on-acc: #ffffff;
          --card: #ffffff;
          --bg-hi: #fbfaf6;
          --bg-lo: #f2f0e8;
          background: #f4efe5;
          border-color: #d9d5c9;
        }
        /*
         * No glow, no gradient and no shadow in Paper. Motion stays on the
         * panel's own three levels, so a milestone still pulses in full.
         */
        .panel[data-theme="paper"] *,
        .panel[data-theme="paper"] *::before,
        .panel[data-theme="paper"] *::after {
          
          
          filter: none !important;
        }
        .panel[data-theme="paper"] .head::before,
        .panel[data-theme="paper"] .head .dot::after,
        .panel[data-theme="paper"] .ghost,
        .panel[data-theme="paper"] .prog::after,
        .panel[data-theme="paper"] .race-line::after { display: none; }
        /* No gradient anywhere in the chrome: the mark, the grip, the context
         * banner and the two progress bars fall back to one solid colour. */
        .panel[data-theme="paper"] .mark,
        .panel[data-theme="paper"] .grip,
        .panel[data-theme="paper"] .context-banner,
        .panel[data-theme="paper"] .prog i,
        .panel[data-theme="paper"] .race-line i { background-image: none !important; }
        .panel[data-theme="paper"] .mark { background: var(--acc-dim); }
        .panel[data-theme="paper"] .grip { background: var(--line-strong); }
        .panel[data-theme="paper"] .context-banner { background: #f4f2eb; }
        .panel[data-theme="paper"] .prog i,
        .panel[data-theme="paper"] .race-line i { background: var(--acc); }
        .panel[data-theme="paper"] .card { background: #fff; border-color: var(--line); }
        .panel[data-theme="paper"] .rail { background: #faf9f4; }
        .panel[data-theme="paper"] .row .num,
        .panel[data-theme="paper"] .tune-search { background: #f5f3ec; }
        .panel[data-theme="paper"] .theme i.sw-paper { background: #f7f5ef; }

        /* ---------- first screen: five numbers ------------------------------- */
        .hero-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
          margin: 2px 0 7px;
        }
        .hg {
          min-width: 0;
          padding: 10px 12px 11px;
          border: 1px solid rgba(255, 255, 255, .2);
          border-radius: 2px;
          background: #0a1722;
        }
        .hg b {
          display: block;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font: 650 26px/1.05 var(--font-ui);
          letter-spacing: -.02em;
          font-variant-numeric: tabular-nums;
          color: var(--ink);
        }
        .hg span {
          display: block;
          margin-top: 5px;
          font: 700 13px/1.1 var(--font-ui);
          letter-spacing: .08em;
          text-transform: lowercase;
          color: var(--dim);
        }
        .hg-live { grid-column: 1 / -1; }
        .hg-live b { font-size: 44px; line-height: 1; font-weight: 800; color: var(--ink); }
        /* Four counts, one row: the numbers share a baseline and the labels
         * sit under them. A 300 px panel still gives each cell about 68 px. */
        .races-line {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 1px;
          margin: 0 2px 8px;
          border: 1px solid var(--line);
          border-radius: 6px;
          background: var(--line);
          overflow: hidden;
        }
        .race-cell {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
          padding: 8px 9px;
          background: var(--bg-hi);
        }
        .race-cell b { font: 800 18px/1 var(--font-ui); font-variant-numeric: tabular-nums; color: var(--ink); }
        .race-cell span {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font: 700 11px/1.2 var(--font-ui);
          letter-spacing: .04em;
          text-transform: lowercase;
          color: var(--dim);
        }
        /* The saved daily goal: one flat bar, no gradient and no shadow. It is
         * hidden until the garage sets a goal. */
        .goal-strip { margin: -2px 2px 9px; }
        .goal-strip[hidden] { display: none !important; }
        .goal-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 5px; }
        .goal-head span { font: 700 9px/1 var(--font-ui); letter-spacing: .1em; text-transform: uppercase; color: var(--dim); }
        .goal-head b { font: 700 11px/1 var(--font-ui); font-variant-numeric: tabular-nums; color: var(--ink); }
        .goal-track { height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
        .goal-fill { display: block; width: 100%; height: 100%; background: var(--acc); transform: scaleX(0); transform-origin: 0 50%; transition: transform .2s linear; }
        .goal-note { margin-top: 4px; font: 500 9.5px/1.2 var(--font-ui); color: var(--dim); }
        .goal-strip[data-done="1"] .goal-note { color: var(--acc-2); }
        /* Best race of the local day: one flat row, direct labels, no colour
         * as the only signal. It is hidden until the day has a race. */
        .form-lines { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; margin: -3px 2px 9px; }
        .form-lines > div:only-child { grid-column: 1 / -1; }
        .best-line, .target-line, .target-run { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; min-width: 0; padding-top: 7px; border-top: 1px solid var(--line); }
        .best-line[hidden], .target-line[hidden], .target-run[hidden] { display: none !important; }
        /* The run is the third line: when the row count is odd it takes the
         * whole width instead of leaving an empty cell beside it. */
        .target-run[data-span="1"] { grid-column: 1 / -1; }
        .best-k { flex: 0 0 100%; font: 700 9px/1.2 var(--font-ui); letter-spacing: .1em; text-transform: uppercase; color: var(--dim); white-space: nowrap; }
        .best-line b { font: 700 15px/1 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--ink); }
        .target-line b, .target-run b { font: 700 15px/1 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--ink); }
        .best-n { font: 500 9.5px/1.2 var(--font-ui); color: var(--dim); }

        /* One screen, one card: the rest of the old telemetry is for the tabs. */
        .v-stats .view-head,
                .v-stats .hero, .v-stats .focus-strip,
        .v-stats .auto-pace,
        .v-stats .prog,
        .v-stats .rhythm,
        .v-stats .spark,
        .v-stats .ghost,
        .v-stats .live-card .rows { display: none; }
        /* Simple, hand-made layout: one race block and one account block. */
        .v-stats .live-card,
        .v-stats .account-card {
          background: var(--card);
          border: 1px solid var(--line);
          
          border-radius: 6px;
        }
        .v-stats .hero-grid { grid-template-columns: 1.1fr .9fr; gap: 10px; }
        .v-stats .hero-grid .hg-avg,
        .v-stats .hero-grid .hg-target,
        .v-stats .hero-grid .hg-band { display: none; }
        .v-stats .hg { border-color: var(--line); background: var(--bg-hi); }
        .v-stats .hg-live { grid-column: auto; }
        .v-stats .hg-live b { font-size: 40px; font-weight: 800; color: var(--ink); line-height: 1; }
        .v-stats .hg-acc b { font-size: 32px; font-weight: 800; color: var(--ink); line-height: 1.1; }
        .v-stats .live-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 8px; padding-top: 9px; border-top: 1px solid var(--line); }
        .v-stats .live-facts .fact b { font-size: 18px; }
        .v-stats .live-facts .fact span { font-size: 13px; }
        .v-stats .live-facts .fact b[data-state="racing"] { color: var(--acc); }
        .v-stats .live-facts .fact b[data-state="paused"],
        .v-stats .live-facts .fact b[data-state="stopped"] { color: var(--warn); }
        .v-stats .live-facts .fact b[data-state="break"] { color: var(--info); }
        .v-stats .race-note {
          margin: 6px 2px 2px;
          font: 500 12px/1.4 var(--font-ui);
          color: var(--dim);
        }
        .v-stats .race-note[data-state="warn"] { color: #e0a33a; }
        .v-stats .race-note[data-state="ok"] { color: #74b87a; }
        .v-stats .account-card .acct-metrics { grid-template-columns: repeat(5, minmax(0, 1fr)); }
        .v-stats .account-card .acct-metrics > div {  }

        /* Last-ten form strip: one bar per saved race, one dashed target line.
         * Flat marks only. The bar colour comes from the theme, so the chart
         * works on paper and on the dark garage panels. */
        .form-strip { margin: 0 2px 8px; }
        .form-strip[hidden] { display: none !important; }
        .form-strip svg { display: block; width: 100%; height: 44px; overflow: visible; }
        .form-bar { fill: var(--line-strong); }
        .form-bar[data-state="on"] { fill: var(--acc); }
        .form-bar[data-state="above"] { fill: var(--warn); }
        .form-bar[data-state="below"] { fill: var(--bad); }
        .form-target { fill: none; stroke: var(--dim); stroke-width: 1.2; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
        .form-note { margin-top: 2px; font: 500 9.5px/1.3 var(--font-ui); color: var(--dim); }

        /* Live race strip: current word with the typed part in accent and the
         * next words in dim. One line, flat, monospace so the caret does not
         * jump between keys. */
        .race-strip { display: flex; align-items: baseline; gap: 8px; margin: 6px 0 2px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 7px; background: var(--bg-hi); }
        .race-strip[hidden] { display: none !important; }
        .rs-now { flex: 0 1 auto; max-width: 58%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 11px/1.2 var(--font-mono); color: var(--ink); }
        .rs-now i { font-style: normal; color: var(--acc); }
        .rs-ahead { min-width: 0; flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 500 10px/1.2 var(--font-mono); color: var(--dim); }

        /* Last session recap: same flat card language as the goal strip. It is
         * hidden until a session closes and shows only text and numbers. */
        .recap-card { margin: -2px 2px 9px; padding-top: 7px; border-top: 1px solid var(--line); }
        .recap-card[hidden] { display: none !important; }
        .recap-cells { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 6px; }
        .recap-cells > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 5px 7px; background: var(--bg-hi); }
        .recap-cells b { font: 800 14px/1 var(--font-ui); font-variant-numeric: tabular-nums; color: var(--ink); }
        .recap-cells span { font: 700 10px/1.2 var(--font-ui); letter-spacing: .04em; text-transform: lowercase; color: var(--dim); }
        .recap-copy { width: 100%; }

        /* Copy stats: a small chip on the right of the Live header. It never
         * wraps under the title and stays out of the compact large layout. */
        .actions .sess-copy { flex: none; padding: 9px 10px; font-size: 9px; }

        /* Dry run row in TUNE: the button and the result line share one row. */
        .dry-row { display: flex; align-items: center; gap: 8px; }
        .dry-row b { min-width: 0; flex: 1 1 auto; font: 500 9.5px/1.35 var(--font-ui); color: var(--dim); }

        /* Setup score: one flat strip on Live and one score line in Health.
         * The strip carries text as well as the square mark, so a failed row is
         * never color-only. It is hidden in the folded header at 360 px. */
        .setup-strip { display: flex; align-items: center; gap: 7px; width: calc(100% - 28px); margin: 2px 14px 0; padding: 7px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); color: var(--dim); font: 600 10px/1.2 var(--font-ui); letter-spacing: .1em; text-transform: uppercase; cursor: pointer; text-align: left; }
        .setup-strip:hover { color: var(--ink-2); border-color: var(--line-strong); }
        .setup-strip:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .setup-strip .setup-dot { flex: none; width: 6px; height: 6px; border-radius: 1px; background: var(--warn); }
        .setup-strip[data-state="ok"] .setup-dot { background: var(--acc); }
        .setup-strip b { color: var(--ink); font: 800 13px/1 var(--font-mono); letter-spacing: 0; font-variant-numeric: tabular-nums; }
        .setup-strip .setup-word { color: var(--dim); }
        .setup-strip .setup-note { min-width: 0; margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dim); font-size: 10px; letter-spacing: .02em; text-transform: none; }
        .panel[data-collapsed="true"] .setup-strip { display: none; }
        .setup-scoreline { display: flex; align-items: baseline; gap: 7px; margin: 2px 0 7px; }
        .setup-scoreline b { font: 800 20px/1 var(--font-mono); color: var(--ink); font-variant-numeric: tabular-nums; }
        .setup-scoreline span { font: 600 10px/1.2 var(--font-ui); letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }

        /* Race skin: the race panel keeps the theme the user picked (carbon by
         * default) in every state of the race frame: waiting, paused, stopped
         * and folded. It only stops the ambient filters and gradients so the
         * race stays calm, and it stays flat: no gradient, glow or shadow. */
        .panel[data-race="1"] *,
        .panel[data-race="1"] *::before,
        .panel[data-race="1"] *::after {
          filter: none !important;
        }
        .panel[data-race="1"]::after,
        .panel[data-race="1"] .head::before,
        .panel[data-race="1"] .head .dot::after,
        .panel[data-race="1"] .ghost,
        .panel[data-race="1"] .prog::after,
        .panel[data-race="1"] .race-line::after { display: none !important; }
        .panel[data-race="1"] .mark,
        .panel[data-race="1"] .grip,
        .panel[data-race="1"] .context-banner,
        .panel[data-race="1"] .prog i,
        .panel[data-race="1"] .race-line i { background-image: none !important; }
        .panel[data-race="1"] .mark { background: var(--acc-dim); }
        .panel[data-race="1"] .grip { background: var(--line-strong); }
        .panel[data-race="1"] .prog i,
        .panel[data-race="1"] .race-line i { background: var(--acc); }
        /* 8.24.0: race history summary line under the WPM chart. */
        .week-recap.day-summary { display: block; margin-top: 2px; font-size: 11px; color: var(--muted); }
        /* 8.25.0: WPM consistency line (spread of the last measured races). */
        .week-recap.consistency-line { display: block; margin-top: 2px; font-size: 11px; color: var(--muted); }
        .week-recap.consistency-line[data-label="steady"] { color: var(--good, var(--acc)); }
        .week-recap.consistency-line[data-label="erratic"] { color: var(--warn, var(--amber, var(--muted))); }
        /* 8.26.0: trouble keys line (expected characters missed most). */
        .week-recap.trouble-line { display: block; margin-top: 2px; font-size: 11px; color: var(--amber, var(--muted)); }

        /* Narrow screens: keep the big numbers whole and stack the small stats. */
        @media (max-width: 330px) {
          .head .mark { display: none; }
          .title { font-size: 12.5px; letter-spacing: .05em; }
          .sub { font-size: 9px; letter-spacing: .02em; }
          .race-badge { min-width: 36px; padding: 4px 5px; font-size: 11px; }
          .v-stats .hero-grid { gap: 6px; }
          .v-stats .hg { padding: 8px 9px 9px; }
          .v-stats .hg-live b { font-size: 34px; }
          .v-stats .hg-acc b { font-size: 26px; }
          .races-line { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .race-cell { padding: 7px 8px; }
          .hist-swing { white-space: normal; overflow: visible; }
          .form-lines { grid-template-columns: 1fr; }
          .v-stats .live-facts { gap: 6px; }
          .v-stats .live-facts .fact b { font-size: 16px; }
          .v-stats .live-facts .fact span { font-size: 11px; }
        }

        /* ---------- 8.52.0: calmer, clearer, easier to read ------------------ */
        /* One step up in size and space: the panel is small, so every label
           and number must read without zooming. Flat design stays flat. */
        .panel { font-size: 13px; }
        .head { gap: 9px; padding: 12px 13px 10px; }
        .title { font-size: 16px; letter-spacing: .09em; }
        .sub { font-size: 11px; letter-spacing: .06em; }
        .race-badge { min-width: 42px; padding: 5px 7px; font-size: 12px; }
        .uimode { padding: 6px 9px; font-size: 10px; letter-spacing: .06em; text-transform: capitalize; }
        .iconbtn { width: 26px; height: 26px; font-size: 15px; }
        .chips-row { gap: 6px; padding: 0 13px 9px; }
        .chips-row .pace, .chips-row .mode, .chips-row .cap { padding: 5px 9px; font-size: 10px; }
        .setup-strip { width: calc(100% - 26px); margin: 2px 13px 0; padding: 8px 10px; font-size: 10.5px; }
        .context-banner { margin: 0 13px 9px; padding: 10px 11px; gap: 9px; grid-template-columns: 32px minmax(0, 1fr) auto; }
        .context-icon { width: 32px; height: 32px; border-radius: 9px; }
        .context-icon svg { width: 17px; height: 17px; }
        .context-copy b { font-size: 12px; }
        .context-copy > span { font-size: 11px; margin-top: 3px; }
        .context-pill { align-self: center; padding: 4px 7px; border-radius: 999px; font: 800 9.5px/1 var(--font-ui); letter-spacing: .08em; text-transform: uppercase; color: var(--ctx); background: color-mix(in srgb, var(--ctx) 10%, transparent); border: 1px solid color-mix(in srgb, var(--ctx) 24%, transparent); white-space: nowrap; }
        .views { padding: 12px 13px 13px; }
        .view-head { margin: 0 1px 9px; padding-bottom: 7px; }
        .view-head span, .view-head b { font-size: 10px; }
        .card { margin-bottom: 10px; padding: 12px 13px; border-radius: 11px; }
        .card-t { font-size: 10px; }
        .card-s { font-size: 10px; }
        .card-age { font-size: 10px; }
        .row { padding: 4px 0; font-size: 12px; }
        .row b { font-size: 12.5px; min-width: 0; text-align: right; overflow-wrap: anywhere; }
        .row .num { width: 62px; padding: 3px 6px; font-size: 11px; }
        .set-row { padding: 7px 0; }
        .set-lbl { font-size: 12px; }
        .set-lbl i { font-size: 10.5px; margin-top: 3px; }
        .tune-sec-h { padding: 8px 1px 7px; }
        .tune-sec-h span, .tune-sec-h b { font-size: 10px; }
        .tune-search { height: 32px; }
        .tune-search input { font-size: 11px; }
        .tune-count { font-size: 10px; }
        .log-sec-h { font-size: 10px; }
        .log-item { padding: 7px 9px; }
        .log-item span { font-size: 11px; }
        .log-item b { font-size: 11.5px; }
        .log-item i { font-size: 10px; }
        .act { padding: 8px 10px; font-size: 10.5px; }
        .cfg-actions .act { padding: 8px 0; }
        .actions { gap: 7px; padding: 0 13px 12px; }
        .toggle { padding: 11px 0; font-size: 11px; }
        .stop { padding: 11px 16px; font-size: 11px; }
        .gear { width: 36px; }
        .foot { padding: 8px 13px 9px; }
        .foot-bar { font-size: 10px; }
        .rail { padding: 9px 6px; }
        .rail-btn { width: 34px; height: 34px; border-radius: 10px; }
        .rail-btn svg { width: 17px; height: 17px; }
        .rail-glide { left: 6px; top: 9px; width: 34px; height: 34px; border-radius: 10px; }
        .rail[data-index="1"] .rail-glide { transform: translateY(36px); }
        .rail[data-index="2"] .rail-glide { transform: translateY(72px); }
        .rail[data-index="3"] .rail-glide { transform: translateY(108px); }
        .v-stats .hg { padding: 12px 14px 13px; }
        .v-stats .hg span { font-size: 13px; }
        .v-stats .hg-live b { font-size: 40px; }
        .v-stats .hg-acc b { font-size: 34px; }
        .v-stats .race-note { font-size: 12.5px; }
        .race-cell { padding: 9px 10px; }
        .race-cell b { font-size: 19px; }
        .race-cell span { font-size: 11.5px; }
        .v-stats .live-facts { gap: 9px; padding-top: 10px; }
        .v-stats .live-facts .fact b { font-size: 19px; }
        .v-stats .live-facts .fact span { font-size: 13px; }
        .best-k { font-size: 10px; }
        .best-line b, .target-line b, .target-run b { font-size: 16px; }
        .best-n { font-size: 10.5px; }
        .goal-head span { font-size: 10px; }
        .goal-head b { font-size: 12px; }
        .goal-note { font-size: 10.5px; }
        .panel[data-density="compact"] .card { padding: 9px 10px; }
        .panel[data-density="compact"] .row { padding: 2.5px 0; }
        .panel[data-density="compact"] .set-row { padding: 4px 0; }

        /* ---------- 8.52.0: Simple is truly simple --------------------------- */
        /* Simple shows one calm card: what is happening, how fast, today's
           numbers and the two buttons. Everything else waits in Advanced. */
        .panel[data-ui="simple"][data-tab="stats"] .context-banner { display: grid; }
        .panel[data-ui="simple"][data-tab="stats"] .chips-row { display: flex; }
        .panel[data-ui="simple"] .context-copy > span { white-space: normal; overflow: visible; text-overflow: clip; }
        .panel[data-ui="simple"] .chips-row .mode,
        .panel[data-ui="simple"] .chips-row .cap { display: none; }
        .panel[data-ui="simple"][data-setup="ok"] .setup-strip { display: none; }
        .panel[data-ui="simple"] .actions .sess-copy { display: none; }
        .panel[data-ui="simple"] .v-stats .live-card .prog { display: block; opacity: 1; margin: 9px 2px 0; }
        .panel[data-ui="simple"] .v-stats .live-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .panel[data-ui="simple"] .v-stats .live-facts .fact:nth-child(3) { display: none; }
        .panel[data-ui="simple"] .races-line { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .panel[data-ui="simple"] .races-line .race-cell:nth-child(2),
        .panel[data-ui="simple"] .races-line .race-cell:nth-child(4) { display: none; }
        .panel[data-ui="simple"] .form-lines .target-line,
        .panel[data-ui="simple"] .form-lines .target-run { display: none; }
        .panel[data-ui="simple"] .v-stats .live-card .form-lines { grid-template-columns: 1fr; }
        .panel[data-ui="simple"] .v-stats .live-card .form-lines > div { grid-column: 1 / -1; }
        .panel[data-ui="simple"] .v-stats .live-card .goal-strip { margin-top: 0; }
        .panel[data-ui="simple"] .v-stats .live-card .hero-grid { gap: 9px; margin-bottom: 8px; }
        .panel[data-ui="simple"] .v-stats .live-card .hg { padding: 12px 13px 12px; }
        .panel[data-ui="simple"] .v-stats .live-card .hg-live b { font-size: 42px; }
        .panel[data-ui="simple"] .v-stats .live-card .hg-acc b { font-size: 36px; }
        .panel[data-ui="simple"] .v-stats .live-card .hg span { font-size: 12px; }
        .panel[data-ui="simple"] .v-stats .live-card .race-cell b { font-size: 20px; }
        .panel[data-ui="simple"] .v-stats .live-card .race-cell span { font-size: 12px; }
        .panel[data-ui="simple"] .v-stats .live-card .best-line b { font-size: 16px; }
        .panel[data-ui="simple"] .v-stats .live-card .best-n { font-size: 11px; }
        .panel[data-ui="simple"] .v-stats .live-card .live-facts .fact b { font-size: 20px; }
        .panel[data-ui="simple"] .v-stats .live-card .live-facts .fact span { font-size: 12px; }
        .panel[data-ui="simple"] .v-stats .live-card .race-note { font-size: 13px; margin-top: 8px; }
        .panel[data-ui="simple"] .v-stats .live-card .goal-head b { font-size: 12.5px; }
        .panel[data-ui="simple"] .v-stats .live-card .goal-note { font-size: 11px; }
        .panel[data-ui="simple"] .actions .toggle { flex: 1 1 auto; }
        .panel[data-ui="simple"] .actions .stop { flex: 0 0 auto; }

        /* ---------- 8.52.0: narrow screens keep every number whole ---------- */
        @media (max-width: 330px) {
          .head { gap: 6px; padding: 10px 10px 8px; }
          .title { font-size: 13px; letter-spacing: .05em; }
          .sub { font-size: 10px; letter-spacing: .02em; }
          .race-badge { min-width: 36px; padding: 4px 5px; font-size: 11px; }
          .uimode { padding: 5px 7px; font-size: 9px; }
          .chips-row { gap: 5px; padding: 0 10px 8px; }
          .chips-row .pace, .chips-row .mode, .chips-row .cap { padding: 4px 7px; font-size: 9.5px; }
          .setup-strip { width: calc(100% - 20px); margin: 2px 10px 0; padding: 7px 8px; font-size: 9.5px; }
          .context-banner { margin: 0 10px 8px; padding: 8px 9px; gap: 7px; grid-template-columns: 28px minmax(0, 1fr) auto; }
          .context-icon { width: 28px; height: 28px; }
          .context-copy b { font-size: 11px; }
          .context-copy > span { font-size: 10px; }
          .context-pill { padding: 3px 6px; font-size: 9px; }
          .views { padding: 10px 10px 11px; }
          .card { padding: 10px 11px; }
          .row { font-size: 11.5px; }
          .row b { font-size: 12px; }
          .set-lbl { font-size: 11.5px; }
          .set-lbl i { font-size: 10px; }
          .act { padding: 7px 8px; font-size: 10px; }
          .actions { gap: 5px; padding: 0 10px 10px; }
          .toggle { padding: 10px 0; font-size: 10.5px; }
          .stop { padding: 10px 12px; font-size: 10.5px; }
          .v-stats .hero-grid { gap: 6px; }
          .v-stats .hg { padding: 8px 9px 9px; }
          .v-stats .hg-live b { font-size: 34px; }
          .v-stats .hg-acc b { font-size: 26px; }
          .races-line { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .race-cell { padding: 7px 8px; }
          .hist-swing { white-space: normal; overflow: visible; }
          .form-lines { grid-template-columns: 1fr; }
          .v-stats .live-facts { gap: 6px; }
          .v-stats .live-facts .fact b { font-size: 16px; }
          .v-stats .live-facts .fact span { font-size: 11px; }
          .panel[data-ui="simple"] .v-stats .live-card .hg { padding: 9px 10px 10px; }
          .panel[data-ui="simple"] .v-stats .live-card .hg-live b { font-size: 34px; }
          .panel[data-ui="simple"] .v-stats .live-card .hg-acc b { font-size: 26px; }
          .panel[data-ui="simple"] .v-stats .live-card .hg span { font-size: 11px; }
          .panel[data-ui="simple"] .v-stats .live-card .race-cell b { font-size: 17px; }
          .panel[data-ui="simple"] .v-stats .live-card .race-cell span { font-size: 11px; }
          .panel[data-ui="simple"] .v-stats .live-card .live-facts .fact b { font-size: 16px; }
          .panel[data-ui="simple"] .v-stats .live-card .live-facts .fact span { font-size: 11px; }
          .panel[data-ui="simple"] .v-stats .live-card .race-note { font-size: 11.5px; }
        }

        /* ---------- 8.52.0: short windows keep the actions on screen --------- */
        @media (max-height: 420px) {
          .head { padding-top: 6px; padding-bottom: 5px; }
          .chips-row { padding-bottom: 6px; }
          .context-banner { padding-block: 4px; margin-bottom: 4px; }
          .foot { padding-block: 4px; }
          .status { -webkit-line-clamp: 1; min-height: 0; margin-bottom: 3px; }
          .agent-line { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 4px; padding: 3px 7px; font-size: 9px; line-height: 1.25; }
          .agent-line::before { display: inline-block; vertical-align: middle; margin-right: 6px; }
          .made { display: none; }
          .actions { padding-bottom: 6px; }
          .setup-strip { padding: 5px 8px; }
          .views { padding-top: 8px; padding-bottom: 9px; }
        }

        /* ---------- 8.52.0: 160 CSS px stays one clean column ---------------- */
        @media (max-width: 200px) {
          :host { left: 8px !important; }
          .panel {
            display: flex;
            flex-direction: column;
            width: calc(100vw - 16px);
            max-width: calc(100vw - 16px);
            max-height: calc(100vh - 32px);
          }
          .panel[data-collapsed="true"] { min-width: 0; }
          .head { flex: none; gap: 6px; padding: 8px 8px 6px; }
          .head::after { left: 8px; right: 8px; }
          .head .dot, .head .who, .head .sub { display: none; }
          .head .ghlink { display: grid; place-items: center; width: 22px; height: 22px; padding: 0; }
          .head .uimode { display: none; }
          .head .ghlink span { display: none; }
          .title { font-size: 11px; letter-spacing: .08em; }
          .race-badge { min-width: 32px; padding: 3px 4px; font-size: 10px; }
          .chips-row { flex: none; flex-wrap: wrap; row-gap: 5px; padding: 0 8px 7px; }
          .chips-row > * { flex: 0 1 auto; white-space: nowrap; }
          .chips-row .pace, .chips-row .mode, .chips-row .cap { padding: 4px 7px; font-size: 9px; }
          .setup-strip { width: calc(100% - 16px); margin: 2px 8px 0; padding: 5px 7px; font-size: 9px; }
          .context-banner { margin: 0 8px 6px; padding: 6px 7px; gap: 6px; grid-template-columns: 24px minmax(0, 1fr) auto; }
          .context-icon { width: 24px; height: 24px; border-radius: 7px; }
          .context-icon svg { width: 13px; height: 13px; }
          .context-copy b { font-size: 10px; }
          .context-copy > span { font-size: 9px; }
          .context-pill { padding: 3px 5px; font-size: 9px; }
          .set-row { flex-direction: column; align-items: stretch; gap: 4px; padding: 4px 0; }
          .set-row .set-val { justify-content: flex-end; margin-left: auto; }
          .set-lbl { font-size: 10.5px; }
          .set-lbl i { font-size: 9px; }
          .main { flex: 1 1 auto; min-height: 0; flex-direction: column; }
          .rail {
            flex: none;
            flex-direction: row;
            justify-content: space-around;
            padding: 4px;
            border-right: 0;
            border-bottom: 1px solid var(--line);
          }
          .rail-glide { display: none; }
          .rail-btn { width: 24px; height: 24px; border-radius: 7px; }
          .rail-btn svg { width: 13px; height: 13px; }
          .rail-btn::after { display: none; }
          .views { flex: 1 1 auto; min-height: 0; max-height: none; padding: 8px; }
          .card { padding: 8px 9px; }
          .row { padding: 2px 0; font-size: 10.5px; }
          .row b { font-size: 11px; }
          .act { padding: 6px 0; font-size: 9px; }
          .foot { display: none; }
          .actions { flex: none; gap: 5px; padding: 0 8px 8px; }
          .actions .gear,
          .actions .sess-copy { display: none; }
          .toggle { padding: 9px 0; font-size: 9.5px; }
          .actions .stop { padding: 9px 10px; font-size: 9.5px; }
        }

        /* ---------- 8.70.0: Pit Wall — race control identity ---------------- */
        /* Flat, angular and loud where it counts: a slanted orange number
           plate, a horizontal tab bar, a timing-board hero with an accuracy
           ring, and chamfered one-click presets. No gradients, no shadows. */
        .panel { border-radius: 4px; max-height: calc(100dvh - 32px); }
        .panel::after { border-radius: 4px; }
        .panel[data-theme="rgb"]::after { border-radius: 4px; }
        .panel .head { gap: 8px; padding: 12px 11px 10px; }
        .panel .head::after { left: 0; right: 0; height: 2px; background: var(--line-strong); }
        .panel .mark {
          width: 30px; height: 27px; border-radius: 0; border: 0;
          background: var(--acc); color: var(--ink-on-acc);
          clip-path: polygon(14% 0, 100% 0, 86% 100%, 0 100%);
        }
        .panel .mark svg { width: 21px; height: 21px; color: var(--ink-on-acc); }
        .panel .mark .dot {
          right: -3px; top: -3px; width: 7px; height: 7px;
          border: 1px solid var(--bg-hi); background: var(--dim-2);
        }
        .panel[data-state="running"] .mark .dot { background: var(--acc); }
        .panel[data-state="paused"] .mark .dot { background: var(--warn); }
        .panel[data-state="break"] .mark .dot { background: var(--info); }
        .panel[data-collapsed="true"] .mark { width: 26px; height: 24px; border-radius: 0; }
        .panel .title {
          font: 800 14px/1.05 var(--font-ui); letter-spacing: .05em;
          text-transform: uppercase; color: var(--ink);
        }
        .panel .sub {
          margin-top: 3px; font: 600 9px/1 var(--font-mono);
          letter-spacing: .02em; text-transform: uppercase;
        }
        .panel .sub b { color: var(--acc); }
        .panel .race-badge {
          border-radius: 2px; border-left: 3px solid var(--acc);
          font-family: var(--font-mono); letter-spacing: .02em;
          padding: 4px 6px;
        }
        .panel .uimode, .panel .ghlink { border-radius: 2px; font-family: var(--font-mono); text-transform: uppercase; letter-spacing: .06em; }
        .panel .uimode { padding: 4px 7px; }
        .panel .iconbtn { border-radius: 2px; }
        .panel .chips-row { padding: 0 13px 8px; }
        .panel .pace, .panel .mode, .panel .cap {
          border-radius: 2px; font-family: var(--font-mono); text-transform: uppercase;
          letter-spacing: .08em; font-size: 9.5px;
        }
        .panel .pace { border-left: 3px solid var(--acc); }
        .panel .presets {
          display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 4px; padding: 0 13px 9px;
        }
        .panel .preset {
          all: unset; min-width: 0; padding: 7px 2px; text-align: center; cursor: pointer;
          font: 800 9px/1 var(--font-ui); letter-spacing: .04em; text-transform: uppercase;
          color: var(--ink-2); background: rgba(255, 255, 255, .04);
          border: 1px solid var(--line); border-radius: 2px;
          clip-path: polygon(0 0, calc(100% - 5px) 0, 100% 5px, 100% 100%, 0 100%);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          transition: color .16s ease, background .16s ease, border-color .16s ease, transform .12s ease;
        }
        .panel .preset:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
        .panel .prog-ticks {
          position: absolute; inset: 0; display: flex; justify-content: space-evenly;
          pointer-events: none;
        }
        .panel .prog-ticks b { width: 1px; height: 100%; background: var(--bg-hi); }
        .panel button, .panel [role="button"], .panel .preset, .panel .act,
        .panel .rail-btn, .panel .gear, .panel .grip {
          touch-action: manipulation;
          -webkit-tap-highlight-color: transparent;
        }
        .panel .ramp-line {
          display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
          margin: 7px 2px 0; padding: 5px 8px; border-left: 2px solid var(--acc-2);
          background: rgba(255, 255, 255, .025);
          font: 600 9.5px/1.2 var(--font-ui); letter-spacing: .04em; text-transform: uppercase;
          color: var(--dim);
        }
        .panel .ramp-line b { color: var(--acc-2); font-variant-numeric: tabular-nums; letter-spacing: 0; }
        .panel .ramp-line[hidden] { display: none; }
        .panel .preset:hover { color: var(--acc-2); border-color: var(--acc); background: var(--acc-dim); }
        .panel .preset:active { transform: translateY(1px); }
        .panel .preset[aria-pressed="true"] { color: var(--ink-on-acc); background: var(--acc); border-color: var(--acc); }
        .panel .preset:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
        .panel .presets-tune { padding: 0 0 2px; }
        .panel .preset-card { border-left: 3px solid var(--acc); }
        .panel .context-banner {
          border-radius: 2px; border-left: 3px solid var(--ctx);
          background: var(--bg-hi);
        }
        .panel .context-icon { border-radius: 2px; }
        .panel .context-pill { border-radius: 2px; font-family: var(--font-mono); letter-spacing: .08em; }
        .panel .setup-strip { border-radius: 2px; }
        .panel .main { flex-direction: column; border-top: 1px solid var(--line); }
        .panel .rail {
          flex-direction: row; align-items: stretch; gap: 0; width: 100%;
          padding: 0 13px; border-right: 0; border-bottom: 1px solid var(--line);
          background: transparent;
        }
        .panel .rail-btn {
          display: flex; align-items: center; justify-content: center; gap: 6px;
          flex: 1 1 0; width: auto; height: 36px; border-radius: 0; color: var(--dim);
        }
        .panel .rail-btn::after {
          content: attr(data-label); position: static; opacity: 1; transform: none;
          padding: 0; border: 0; background: none; pointer-events: none;
          font: 800 10px/1 var(--font-ui); letter-spacing: .12em;
          text-transform: uppercase; color: inherit;
        }
        .panel .rail-btn:hover::after, .panel .rail-btn:focus-visible::after { opacity: 1; transform: none; }
        .panel .rail-btn svg { width: 15px; height: 15px; }
        .panel .rail-glide {
          left: 13px; top: auto; bottom: 0; width: calc((100% - 26px) / 4);
          height: 2px; border-radius: 0; background: var(--acc); border: 0;
          transition: transform .2s ease;
        }
        .panel .rail[data-index="1"] .rail-glide { transform: translateX(100%); }
        .panel .rail[data-index="2"] .rail-glide { transform: translateX(200%); }
        .panel .rail[data-index="3"] .rail-glide { transform: translateX(300%); }
        .panel .rail[data-index="0"] .rail-btn[data-tab-btn="stats"],
        .panel .rail[data-index="1"] .rail-btn[data-tab-btn="tune"],
        .panel .rail[data-index="2"] .rail-btn[data-tab-btn="log"],
        .panel .rail[data-index="3"] .rail-btn[data-tab-btn="info"] { color: var(--acc); }
        .panel .view-head { border-bottom: 2px solid var(--line-strong); }
        .panel .view-head span { font-family: var(--font-ui); letter-spacing: .2em; text-transform: uppercase; }
        .panel .view-head span::before { width: 14px; height: 2px; border-radius: 0; }
        .panel .card { border-radius: 2px; border-color: var(--line); }
        .panel .card.live-card { border-color: var(--line-strong); border-top: 3px solid var(--acc); }
        .panel .card-h .card-t { text-transform: uppercase; letter-spacing: .18em; font-weight: 800; }
        .panel .hero-grid { gap: 6px; }
        .panel .hg { border-radius: 2px; border-color: var(--line); background: #0a1722; padding: 12px 13px; }
        .panel .hg-live { border-left: 4px solid var(--acc); }
        .panel .hg b { font-family: var(--font-mono); }
        .panel .v-stats .hg-live b { font-size: 46px; line-height: 1; font-weight: 800; color: var(--ink); }
        .panel .hg-acc {
          display: grid; grid-template-columns: 38px minmax(0, 1fr);
          column-gap: 7px; align-items: center;
        }
        .panel .hg-acc .acc-ring { grid-row: 1 / span 2; width: 38px; height: 38px; display: block; }
        .panel .v-stats .hg-acc b { font-size: 30px; }
        .panel[data-ui="simple"] .v-stats .live-card .hg-acc b { font-size: 30px; }
        .panel .acc-ring-track { fill: none; stroke: color-mix(in srgb, var(--acc) 20%, transparent); stroke-width: 3; }
        .panel .acc-ring-fill { fill: none; stroke: var(--acc); stroke-width: 3; stroke-linecap: butt; transition: stroke-dasharray .35s ease; }
        .panel .hg-acc b { align-self: end; }
        .panel .hg-acc span { margin-top: 2px; align-self: start; }
        .panel .races-line { border-radius: 2px; }
        .panel .row { border-bottom-color: var(--line); }
        .panel .row .num, .panel .cmp-select, .panel .tune-search, .panel .log-search,
        .panel .seg, .panel .nitro-strategy, .panel .hist-select, .panel .rgb-lab,
        .panel .cfg-text, .panel .hist-detail, .panel .whatif-out, .panel .log-item { border-radius: 2px; }
        .panel .seg-glide { border-radius: 1px; }
        .panel .act, .panel .theme, .panel .day-btn, .panel .rgb-speed button, .panel .sw { border-radius: 2px; }
        .panel .sw::after { border-radius: 1px; }
        .panel .act { text-transform: uppercase; letter-spacing: .08em; font-family: var(--font-ui); }
        .panel .themes { gap: 4px; }
        .panel .theme { background: rgba(255, 255, 255, .03); }
        .panel .theme i { border-radius: 1px; height: 16px; }
        .panel .theme span { text-transform: uppercase; letter-spacing: .1em; font-family: var(--font-mono); }
        .panel .tune-sec-h span, .panel .log-sec-h { text-transform: uppercase; letter-spacing: .16em; }
        .panel .tune-sec-h span::before, .panel .log-sec-h::before { height: 2px; border-radius: 0; }
        .panel .actions { gap: 7px; padding: 0 13px 12px; }
        .panel .toggle {
          border-radius: 2px; background: var(--acc); color: var(--ink-on-acc);
          border-color: var(--acc); text-transform: uppercase; letter-spacing: .16em;
          clip-path: polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 0 100%);
        }
        .panel .toggle:hover { filter: brightness(1.08); }
        .panel[data-state="paused"] .toggle { color: var(--ink-on-acc); background: var(--acc); border-color: var(--acc); }
        .panel .stop {
          border-radius: 2px; text-transform: uppercase; letter-spacing: .14em;
          font-family: var(--font-ui);
        }
        .panel .gear { border-radius: 2px; }
        .panel .foot { padding: 8px 13px 9px; border-top: 1px solid var(--line-strong); }
        .panel .agent-line { border-radius: 2px; border-left: 3px solid var(--acc); font-family: var(--font-mono); }
        .panel .made {
          display: flex; align-items: center; justify-content: flex-end; gap: 7px;
          padding: 8px 0 0; font: 600 9px/1.2 var(--font-mono);
          letter-spacing: .12em; text-transform: uppercase; color: var(--dim-2);
        }
        .panel .made .checker { display: inline-flex; color: var(--acc); opacity: .85; }
        .panel .made .checker svg { display: block; width: 28px; height: 7px; }
        .panel .setup-steps {
          margin: 2px 0 0; padding: 0 0 0 18px; display: grid; gap: 6px;
          font: 500 10.5px/1.4 var(--font-ui); color: var(--dim);
        }
        .panel .setup-steps li::marker { color: var(--acc); font-family: var(--font-mono); font-weight: 700; }
        .panel .setup-steps b {
          display: block; color: var(--ink-2); font: 700 10px/1.2 var(--font-ui);
          letter-spacing: .06em; text-transform: uppercase;
        }
        .panel .setup-card { border-left: 3px solid var(--acc); }
        .panel[data-theme="paper"] .hg { background: #ffffff; border-color: var(--line-strong); }
        .panel[data-theme="paper"] .hg-live { border-left-color: var(--acc); }
        .panel[data-theme="paper"] .preset { background: #f5f3ec; }
        .panel[data-theme="paper"] .preset[aria-pressed="true"] { color: #ffffff; background: var(--acc); }
        .panel[data-theme="paper"] .toggle { color: #ffffff; }
        @media (max-width: 330px) {
          .panel .head { gap: 4px; padding: 10px 8px 8px; }
          .panel .title { font-size: 12px; letter-spacing: .03em; }
          .panel .sub { font-size: 9px; letter-spacing: 0; }
          .panel .presets { padding-inline: 4px; gap: 2px; }
          .panel .preset { font-size: 9px; letter-spacing: 0; padding: 6px 0; }
          .panel .v-stats .hg-live b { font-size: 34px; }
          .panel .v-stats .hg-acc b { font-size: 22px; }
          .panel[data-ui="simple"] .v-stats .live-card .hg-acc b { font-size: 22px; }
          .panel .hg-acc { grid-template-columns: 24px minmax(0, 1fr); column-gap: 4px; }
          .panel .hg-acc .acc-ring { width: 24px; height: 24px; }
          .panel .hg-acc span { font-size: 9px; letter-spacing: .02em; }
        }
        @media (max-height: 420px) {
          .panel { max-height: calc(100dvh - 16px); }
          .panel .foot { display: none; }
          .panel .made { display: none; }
          .panel .presets { padding-bottom: 5px; }
          .panel .ramp-line { display: none; }
        }
        @media (max-width: 200px) {
          .panel .presets { grid-template-columns: repeat(2, minmax(0, 1fr)); padding-inline: 8px; }
          .panel .rail { padding: 0 4px; }
        }
      `;
    perfCounters.panelCssBuilds += 1;
    return panelCssCache;
  }

