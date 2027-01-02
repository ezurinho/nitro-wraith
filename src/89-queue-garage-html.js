// The garage is a static HTML/CSS document with one interpolation: the saved
// theme. It lives in its own fragment, like the race panel in 83-panel-html.js,
// so runQueue() stays queue logic instead of 400 lines of markup.
function garagePanelHtml(panelTheme) {
  return `
        <style>
          * { box-sizing: border-box; }

          /* Same skin as the large panel: charcoal with a green base, one-pixel
             lines, mono numbers and a light edge on top. Both panels read as the
             same tool. */
          .p {
            --acc: #ff6b35;
            --acc-2: #ffc266;
            --acc-dim: color-mix(in srgb, var(--acc) 16%, transparent);
            --line: rgba(255, 255, 255, .09);
            --line-strong: rgba(255, 255, 255, .19);
            --ink: #f4efe2;
            --ink-2: #d7d2c4;
            --dim: #a3b0ba;
            --dim-2: #8c99a3;
            --warn: #ffd166;
            --bad: #ff5470;
            --info: #56d9e8;
            --ink-warn: color-mix(in srgb, var(--warn) 30%, var(--ink));
            --ink-bad: color-mix(in srgb, var(--bad) 25%, var(--ink));
            --bg-hi: rgba(8, 20, 30, .985);
            --bg-lo: rgba(4, 11, 17, .995);
            --font-ui: 'Bahnschrift', 'DIN Alternate', 'Aptos Display', 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif;
            --font-mono: var(--font-ui);
            position: relative;
            width: 356px;
            max-width: calc(100vw - 32px);
            /* Short windows: the sheet scrolls inside itself instead of
             * pushing its header out of the top edge of the viewport. */
            max-height: calc(100vh - 24px);
            overflow-x: hidden;
            overflow-y: auto;
            border-radius: 4px;
            background: var(--bg-hi);
            color: var(--ink);
            border: 1px solid var(--line-strong);
            font: 13px/1.45 var(--font-ui);
            font-variant-numeric: tabular-nums;
            color-scheme: dark;
            animation: nt-qp-boot .4s cubic-bezier(.2, .9, .25, 1) both;
          }
          @keyframes nt-qp-boot {
            from { opacity: 0; transform: translateY(8px) scale(.985); }
            to   { opacity: 1; transform: none; }
          }

          /* Corner grip: resizes the garage like a window. */
          .grip {
            position: absolute;
            right: 2px; bottom: 2px;
            width: 16px; height: 16px;
            cursor: nwse-resize;
            touch-action: none;
            border-radius: 0 0 13px 0;
            opacity: .7;
            background: transparent;
            border-right: 1px solid var(--dim);
            border-bottom: 1px solid var(--dim);
          }
          .grip:hover, .grip:focus-visible { opacity: 1; }
          .grip:focus-visible { outline: 1px solid var(--acc); outline-offset: 1px; }
          .p[data-fold="1"] .grip { display: none; }

          /* Live size while dragging: ASCII text beside the grip. */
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

          /* Sticky: on a short window the sheet scrolls inside itself and the
             header stays in view, so the drag handle never leaves the screen. */
          .h { position: sticky; top: 0; z-index: 3; display: flex; align-items: center; gap: 10px; padding: 13px 14px 11px;
               cursor: grab; user-select: none; touch-action: none;
               background: var(--bg-hi);
               border-bottom: 1px solid var(--line);
               transition: background .15s ease; }
          .h::after {
            content: '';
            position: absolute;
            left: 14px; right: 14px; bottom: -1px; height: 1px;
            pointer-events: none;
          }
          .h:hover { background: rgba(255, 255, 255, .035); }
          .h:active { cursor: grabbing; }
          /* Folded: the header becomes a pill and the garage gives the screen
             back. The state is saved and survives a reload. */
          .p[data-fold="1"] .rows,
          .p[data-fold="1"] .season,
          .p[data-fold="1"] .why,
          .p[data-fold="1"] .acts { display: none; }
          .p[data-fold="1"] .h { border-bottom-color: transparent; }
          /* Social view: no queue controls and no rows that suggest an action.
             The five read-only rows are the whole panel on /friends and /team. */
          .p[data-social="1"] .rows > .r:not(.social),
          .p[data-social="1"] .season,
          .p[data-social="1"] .why,
          .p[data-social="1"] .acts { display: none; }

          .dot { flex: none; width: 8px; height: 8px; border-radius: 50%;
                 background: var(--dim-2);
                 transition: background .25s ease; }
          .mark { position: relative; flex: none; display: grid; place-items: center;
                  width: 26px; height: 26px; border-radius: 8px; color: var(--acc);
                  background: var(--acc-dim);
                  border: 1px solid var(--line-strong); }
          .mark svg { width: 18px; height: 18px; display: block; }
          .mark .dot { position: absolute; right: -2px; top: -2px; width: 5px; height: 5px; }
          /* The LED shows running or waiting; the chip no longer has an OFF
             state. */
          .p[data-armed="1"] .dot { background: var(--acc); }
          .p[data-armed="0"] .dot { background: var(--warn); }

          .h > span:nth-child(2) { min-width: 0; flex: 1 1 auto; }
          .t { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
               font-weight: 800; font-size: 15px; line-height: 1.15;
               letter-spacing: .13em; text-transform: uppercase; color: var(--ink); }
          .s { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
               margin-top: 4px; font-weight: 600; font-size: 11px;
               line-height: 1; letter-spacing: .13em; text-transform: uppercase;
               color: var(--dim-2); }

          .mode { margin-left: auto; flex: none; padding: 6px 11px; border-radius: 999px;
                  cursor: default;
                  font: 800 10.5px/1 var(--font-ui);
                  letter-spacing: .1em; text-transform: uppercase;
                  color: var(--acc-2); background: var(--acc-dim);
                  border: 1px solid color-mix(in srgb, var(--acc) 30%, transparent);
                  transition: color .2s ease, background .2s ease, border-color .2s ease; }
          .fold { all: unset; flex: none; display: grid; place-items: center;
                  width: 26px; height: 26px; border-radius: 7px; cursor: pointer;
                  font: 800 15px/1 var(--font-mono); color: var(--dim);
                  background: rgba(255, 255, 255, .04); border: 1px solid var(--line);
                  transition: color .15s ease, background .15s ease, border-color .15s ease, transform .12s ease; }
          .fold:hover { color: var(--acc-2); background: var(--acc-dim); border-color: var(--line-strong); }
          .fold:active { transform: scale(.92); }
          .fold:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
          /* Compact update access while the panel is folded. It takes no space
             in the normal header because the large button owns that spot. */
          .hupd { all: unset; flex: none; display: none; place-items: center;
                  width: 22px; height: 22px; border-radius: 7px; cursor: pointer;
                  color: var(--acc-2); background: var(--acc-dim);
                  border: 1px solid color-mix(in srgb, var(--acc) 30%, transparent);
                  transition: color .15s ease, background .15s ease, border-color .15s ease, transform .12s ease; }
          .hupd[hidden] { display: none !important; }
          .p[data-fold="1"] .hupd:not([hidden]) { display: grid; }
          .hupd:hover { color: var(--ink); background: color-mix(in srgb, var(--acc) 20%, transparent); border-color: var(--acc); }
          .hupd:active { transform: scale(.92); }
          .hupd:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
          .hupd svg { width: 12px; height: 12px; display: block; }

          .garage-context {
            --ctx: var(--acc);
            display: grid;
            grid-template-columns: 30px minmax(0, 1fr) auto;
            align-items: center;
            gap: 10px;
            margin: 10px 14px 4px;
            padding: 9px 10px;
            border: 1px solid color-mix(in srgb, var(--ctx) 26%, transparent);
            border-radius: 9px;
          }
          .garage-context[data-context="stopped"],
          .garage-context[data-context="signin"],
          .garage-context[data-context="cleared"] { --ctx: var(--warn); }
          .garage-context[data-context="banned"],
          .garage-context[data-context="offline"] { --ctx: var(--bad); }
          .garage-context[data-context="gate"],
          .garage-context[data-context="retry"] { --ctx: var(--info); }
          .garage-context[data-context="reward"],
          .garage-context[data-context="ready"] { --ctx: var(--acc); }
          .gc-icon { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px;
                     color: var(--ctx); background: color-mix(in srgb, var(--ctx) 12%, transparent);
                     border: 1px solid color-mix(in srgb, var(--ctx) 24%, transparent); }
          .gc-icon svg { width: 16px; height: 16px; }
          .gc-copy { min-width: 0; }
          .gc-copy b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                       font: 750 13px/1.25 var(--font-ui); color: var(--ink); }
          .gc-copy > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                           margin-top: 3px; font: 500 12px/1.35 var(--font-ui); color: var(--dim); }
          .garage-context > i { padding: 4px 7px; border-radius: 999px; font: 800 10.5px/1 var(--font-ui);
                               letter-spacing: .1em; text-transform: uppercase; color: var(--ctx);
                               background: color-mix(in srgb, var(--ctx) 10%, transparent);
                               border: 1px solid color-mix(in srgb, var(--ctx) 24%, transparent); }
          .p[data-fold="1"] .garage-context,
          .p[data-social="1"] .garage-context { display: none; }

          /* Two large facts before the controls: the current pace and the work
             already done today. They are the first numbers a user reads, so they
             get the space; the detailed rows below keep the context. */
          .qhero { display: grid; grid-template-columns: 1fr 1fr; gap: 1px;
                   margin: 10px 14px 4px; border: 1px solid var(--line-strong);
                   border-radius: 10px; overflow: hidden; background: var(--line); }
          .qhero .qh { min-width: 0; padding: 12px 12px 11px; background: var(--bg-hi); }
          .qhero b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                     font: 800 38px/1 var(--font-ui); letter-spacing: -.03em;
                     font-variant-numeric: tabular-nums; color: var(--ink); }
          .qhero .qh-live b { color: var(--acc); }
          .qhero span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                        margin-top: 5px; font: 700 13px/1.15 var(--font-ui);
                        letter-spacing: .1em; text-transform: uppercase; color: var(--dim); }
          .qhero small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                         margin-top: 3px; font: 600 11px/1.3 var(--font-ui); color: var(--dim-2); }
          .p[data-fold="1"] .qhero,
          .p[data-social="1"] .qhero { display: none; }

          .rows { display: grid; padding: 10px 14px 8px; }
          .r { display: flex; align-items: baseline; justify-content: space-between; gap: 10px;
               padding: 5px 0; font-weight: 500; font-size: 13px; line-height: 1.45;
               color: var(--dim); border-bottom: 1px solid rgba(255, 255, 255, .03); }
          .r:last-child { border-bottom: 0; }
          .r > span { flex: 0 0 auto; letter-spacing: .05em; }
          /* The value can be long ("next check in 21 h"): it may shrink and
             wrap instead of running past the panel edge. */
          .r b { flex: 1 1 auto; min-width: 0; font: 600 13px/1.45 var(--font-mono);
                 font-variant-numeric: tabular-nums; color: var(--ink-2); text-align: right;
                 overflow-wrap: break-word; }
          .r b.race { cursor: pointer; }
          .r b.race[data-cancel="1"] { color: var(--warn); text-decoration: underline dotted; }
          /* The Race Now countdown drawn on the row border: it shows the wait
             without adding another bar or number. */
          .r[data-f="raceRow"] { position: relative; }
          .r[data-f="raceRow"]::after {
            content: '';
            position: absolute;
            left: 0; bottom: -1px; height: 1px;
            width: 100%;
            transform: scaleX(calc(var(--race-progress, 0) / 100));
            transform-origin: left center;
            pointer-events: none;
            transition: transform .2s linear;
          }
          .r[hidden] { display: none; }
          .r b[data-warn="1"] { color: var(--warn); }
          .r b[data-warn="2"] { color: var(--bad); }
          /* Group starts: a stronger rule separates queue, rewards, today and panel. */
          .r[data-f="boxRow"], .r[data-f="dayRow"], .r[data-f="themeRow"] {
            margin-top: 5px; padding-top: 9px; border-top: 1px solid var(--line-strong);
          }
          .r[data-f="dayRow"][hidden] + .r[data-f="goalRow"]:not([hidden]),
          .r[data-f="goalRow"][hidden] + .r[data-f="budgetRow"]:not([hidden]) {
            margin-top: 5px; padding-top: 9px; border-top: 1px solid var(--line-strong);
          }
          /* Setup health is a status row, not a command: the score names the
             first failed fact in the title and uses text as well as color. */
          .setup-row { border-top: 1px solid var(--line-strong); }
          .setup-row b { color: var(--warn); }
          .setup-row[data-state="ok"] b { color: var(--acc-2); }

          /* Season notice, the same as the Season card: a strip at the bottom
             so no race has to be opened to see it. */
          .season { margin: 2px 14px 9px; padding: 8px 10px; border-radius: 8px;
                    font-weight: 600; font-size: 12px; line-height: 1.4; color: var(--warn);
                    background: color-mix(in srgb, var(--warn) 8%, transparent);
                    border: 1px solid color-mix(in srgb, var(--warn) 22%, transparent); }
          .season[hidden] { display: none; }

          /* The theme row is a control, not a metric: it looks clickable and
             carries an accent dot to identify the active skin. */
          .r .theme { all: unset; flex: 1 1 auto; min-width: 0; cursor: pointer;
               font: 600 13px/1.45 var(--font-mono);
               font-variant-numeric: tabular-nums; color: var(--acc); text-align: right;
               border-radius: 5px; }
          .r .theme::before { content: ''; display: inline-block; width: 7px; height: 7px;
               margin-right: 6px; border-radius: 50%; vertical-align: 1px;
               background: var(--acc); }
          .r .theme:hover { text-decoration: underline dotted; }
          .r .theme:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }

          /* The same seven skins again: each shadow root has its own CSS and does
             not inherit the large panel's palette. */
          .p[data-theme="paper"] { --acc: #b4400f; --acc-2: #8f330c; --ink: #1d1f1c; --ink-2: #333730; --dim: #5e655b; --dim-2: #666d62; --bg-hi: #fbfaf6; --bg-lo: #f2f0e8;
            color-scheme: light; border-color: #d9d5c9; }
          /* The header and the small controls used white-on-dark fills. On the
             light skin they become solid warm fills, so the panel is readable
             in every row and the black card is gone. */
          .p[data-theme="paper"] .h { background: #f4f2eb; }
          .p[data-theme="paper"] .h:hover { background: #efede4; }
          .p[data-theme="paper"] .fold,
          .p[data-theme="paper"] .act.ghost { background: #efece3; }
          .p[data-theme="paper"] .r { border-bottom-color: #e7e4db; }
          .p[data-theme="paper"] .grip[data-size]::after { background: #fbfaf6; }
          .p[data-theme="aurora"] { --acc: #2dd4bf; --acc-2: #a78bfa; --ink: #e8fbf7; --ink-2: #c3ece5; --dim: #7c9a98; --dim-2: #789693; --bg-hi: rgba(6, 22, 22, .985); --bg-lo: rgba(3, 12, 13, .995); }
          .p[data-theme="sunset"] { --acc: #ff8a4c; --acc-2: #ff6fae; --ink: #fff3ea; --ink-2: #f6d8c7; --dim: #a08a80; --dim-2: #9c877d; --bg-hi: rgba(26, 13, 10, .985); --bg-lo: rgba(13, 7, 6, .995); }
          .p[data-theme="ice"] { --acc: #5ad8ff; --acc-2: #d7f7ff; --ink: #eefaff; --ink-2: #c9e9f6; --dim: #7e97a4; --dim-2: #7a93a0; --bg-hi: rgba(7, 18, 28, .985); --bg-lo: rgba(3, 9, 15, .995); }
          .p[data-theme="violet"] { --acc: #c08bff; --acc-2: #f0a9ff; --ink: #f7f0ff; --ink-2: #ddcbf2; --dim: #93849f; --dim-2: #8f809b; --bg-hi: rgba(18, 11, 27, .985); --bg-lo: rgba(8, 5, 14, .995); }
          .p[data-theme="rgb"] {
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
              nt-qp-boot .4s cubic-bezier(.2, .9, .25, 1) both,
              nt-rgb-hue var(--nt-rgb-hue-duration, 16s) linear infinite;
          }
          @keyframes nt-rgb-hue { to { --nt-hue: 360; } }

          /* The same rainbow title as the large panel, so the garage does not
             look like another tool in the RGB theme. */
          .p[data-theme="rgb"] .t { color: var(--acc); }

          .p[data-theme="rgb"][data-state="running"][data-rgb-race="static"],
          .p[data-theme="rgb"][data-state="running"][data-rgb-race="static"]::after,
          .p[data-theme="rgb"][data-state="running"][data-rgb-race="static"] .t,
          .p[data-theme="rgb"][data-state="running"][data-rgb-race="border"],
          .p[data-theme="rgb"][data-state="running"][data-rgb-race="border"] .t {
            animation-play-state: paused;
          }

          /* The wait is not a metric: it answers "why is it not racing". It is
             amber and separate from the list, not competing with it. */
          .r[data-f="waitRow"] { margin: 4px 0; padding: 5px 8px; border-radius: 8px;
               border: 1px solid color-mix(in srgb, var(--warn) 22%, transparent);
               background: color-mix(in srgb, var(--warn) 8%, transparent); color: var(--ink-warn); font-size: 10px; }
          .r[data-f="waitRow"] b { font-size: 10px; color: var(--warn); }

          /* Footer: the reason, with the same separator line the large panel
             uses for its status bar. */
          .why { margin-top: 2px; padding: 9px 14px 0; border-top: 1px solid var(--line);
                 font-weight: 500; font-size: 12px; line-height: 1.4; color: var(--dim); }
          .why b { font-weight: 500; color: color-mix(in srgb, var(--ink) 88%, var(--dim)); }
          .why[hidden] { display: none; }

          .acts { display: flex; flex-wrap: wrap; gap: 8px; padding: 11px 14px 12px; }
          .act { flex: 1 1 calc(50% - 4px); min-width: 0; padding: 11px 0; text-align: center;
                 border-radius: 9px; cursor: pointer;
                 font: 800 11.5px/1 var(--font-ui);
                 letter-spacing: .14em; text-transform: uppercase; color: var(--ink);
                 background: color-mix(in srgb, var(--acc) 16%, transparent);
                 border: 1px solid color-mix(in srgb, var(--acc) 34%, transparent);
                 transition: filter .15s ease, transform .1s ease; }
          .act:hover:not(:disabled) { filter: brightness(1.16); }
          .act.primary, .act.ghost.primary { flex-basis: 100%; color: var(--ink);
                         border-color: color-mix(in srgb, var(--acc) 58%, transparent);
                         background: color-mix(in srgb, var(--acc) 22%, transparent); }
          .act:active:not(:disabled) { transform: translateY(1px); }
          /* Disabled still reads: the button keeps its own color, drops weight
             and loses its glow. Gray text at .38 made "RACE NOW" look broken
             instead of waiting. */
          .act:disabled { opacity: .55; cursor: not-allowed;
                 background: rgba(255, 255, 255, .02); border-color: var(--line); }
          .act.ghost { color: var(--ink-2); background: rgba(255, 255, 255, .045);
                 border-color: var(--line); }
          .act.ghost:hover:not(:disabled) { color: var(--acc); background: var(--acc-dim);
                 border-color: var(--line-strong); }
          /* Stop shares space with normal actions, but its color does not invite
             a click: stopping is an exit, not the next step. */
          .act.danger { color: var(--ink-bad);
                 background: color-mix(in srgb, var(--bad) 12%, transparent);
                 border-color: color-mix(in srgb, var(--bad) 32%, transparent); }
          .act.danger:hover:not(:disabled) { color: var(--ink);
                 background: color-mix(in srgb, var(--bad) 22%, transparent);
                 border-color: color-mix(in srgb, var(--bad) 55%, transparent); }
          /* "Copy" is a tool, not a race action: it stays compact so it does not
             crowd the two buttons that are actually used. */
          .act.tool { flex: 0 1 calc(50% - 4px); padding: 11px 12px; color: var(--dim); }
          .act[data-copied="1"] { color: var(--acc); border-color: var(--acc); background: var(--acc-dim); }
          .made { padding: 6px 14px 11px; text-align: right;
                  font: 600 11px/1.2 var(--font-ui); letter-spacing: .04em; color: var(--dim-2); }
          .p[data-fold="1"] .made,
          .p[data-social="1"] .made { display: none; }
          .act.tool:hover:not(:disabled) { color: var(--acc); }
          /* Update has its own icon and version number: it stays on one line
             and does not wrap when the panel is narrow. */
          .act.update { display: inline-flex; align-items: center; justify-content: center;
                 gap: 6px; white-space: nowrap; }
          .act.update svg { width: 12px; height: 12px; flex: none; }
          .act.update[hidden] { display: none; }
          .act:focus-visible, .mode:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }

          /* Simple / Advanced: Simple keeps the context, today's numbers and the
             main buttons; Advanced opens every row, the reason line and Copy. */
          .uimode { flex: none; padding: 6px 9px; border-radius: 999px; cursor: pointer;
                    font: 800 10px/1 var(--font-ui); letter-spacing: .06em; text-transform: capitalize;
                    color: var(--dim); background: transparent; border: 1px solid var(--line);
                    transition: color .15s ease, background .15s ease, border-color .15s ease; }
          .uimode:hover { color: var(--ink); background: var(--acc-dim); border-color: var(--line-strong); }
          .uimode:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
          .p[data-ui="advanced"] .uimode { color: var(--acc); border-color: color-mix(in srgb, var(--acc) 40%, transparent); background: var(--acc-dim); }
          .p[data-ui="simple"] .mode { display: none; }
          .p .mode { display: none; }
          .p[data-ui="simple"]:not([data-social="1"]) .rows,
          .p[data-ui="simple"]:not([data-social="1"]) .why { display: none; }
          .p[data-ui="simple"] .act.tool { display: none; }
          .p[data-social="1"] .uimode { display: none; }

          @media (prefers-reduced-motion: reduce) {
            .p, .p *, .p::before, .p::after { animation: none !important; transition: none !important; }
          }

          /* At 300 px the status line no longer fits: it wraps to two lines
             rather than truncating the sentence. The header drops the mark so
             the title stays on one line. */
          @media (max-width: 360px) {
            .h { gap: 8px; padding: 11px 12px 10px; }
            .h .mark { display: none; }
            .uimode { padding: 5px 7px; font-size: 9px; }
            .t { font-size: 13px; letter-spacing: .08em; }
            .s { font-size: 10px; letter-spacing: .08em; }
            .gc-copy b { white-space: normal; }
            .gc-copy > span { white-space: normal; }
            .qhero .qh { padding: 10px 10px 9px; }
            .qhero b { font-size: 32px; }
            .qhero span { font-size: 11px; letter-spacing: .06em; }
          }

          /* ---------- 8.70.0: Pit Wall — race control identity -------------- */
          .p .h { padding: 12px 14px 10px; border-bottom: 2px solid var(--line-strong); }
          .p .mark {
            width: 30px; height: 27px; border-radius: 0; border: 0;
            background: var(--acc); color: #0a1014;
            clip-path: polygon(14% 0, 100% 0, 86% 100%, 0 100%);
          }
          .p .mark svg { width: 21px; height: 21px; color: inherit; }
          .p .mark .dot { right: -3px; top: -3px; width: 7px; height: 7px; border: 1px solid var(--bg-hi); background: var(--dim-2); }
          .p[data-armed="1"] .mark .dot { background: var(--acc); }
          .p[data-armed="0"] .mark .dot { background: var(--warn); }
          .p .t {
            font: 800 17px/1.05 var(--font-ui); letter-spacing: .15em;
            text-transform: uppercase; color: var(--ink);
          }
          .p .s { margin-top: 3px; font-family: var(--font-mono); letter-spacing: .1em; text-transform: uppercase; }
          .p .uimode, .p .fold, .p .hupd { border-radius: 2px; font-family: var(--font-mono); }
          .p .garage-context { border-radius: 2px; border-left: 3px solid var(--ctx); background: var(--bg-hi); }
          .p .gc-icon { border-radius: 2px; }
          .p .garage-context > i { border-radius: 2px; font-family: var(--font-mono); letter-spacing: .08em; }
          .p .qhero { border-radius: 2px; border-color: var(--line-strong); }
          .p .qhero .qh { background: #0a1722; }
          .p .qhero .qh-live { border-left: 4px solid var(--acc); }
          .p .qhero b { font-family: var(--font-mono); }
          .p .garage-presets {
            display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
            gap: 4px; margin: 8px 14px 4px;
          }
          .p .preset {
            all: unset; min-width: 0; padding: 7px 2px; text-align: center; cursor: pointer;
            font: 800 9px/1 var(--font-ui); letter-spacing: .04em; text-transform: uppercase;
            color: var(--ink-2); background: rgba(255, 255, 255, .04);
            border: 1px solid var(--line); border-radius: 2px;
            clip-path: polygon(0 0, calc(100% - 5px) 0, 100% 5px, 100% 100%, 0 100%);
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            transition: color .16s ease, background .16s ease, border-color .16s ease, transform .12s ease;
          }
          .p .preset:hover { color: var(--acc-2); border-color: var(--acc); background: var(--acc-dim); }
          .p .preset:active { transform: translateY(1px); }
          .p .preset[aria-pressed="true"] { color: #0a1014; background: var(--acc); border-color: var(--acc); }
          .p button, .p [role="button"], .p .preset, .p .act {
            touch-action: manipulation;
            -webkit-tap-highlight-color: transparent;
          }
          .p .preset:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
          .p .r { border-bottom-color: var(--line); }
          .p .r[data-f="presetRow"] { margin-top: 5px; padding-top: 9px; border-top: 1px solid var(--line-strong); }
          .p .r .theme { font-family: var(--font-mono); }
          .p .why { border-top: 1px solid var(--line-strong); }
          .p .act { border-radius: 2px; font-family: var(--font-ui); }
          .p .made {
            display: flex; align-items: center; justify-content: flex-end; gap: 7px;
            padding: 6px 14px 11px; font: 600 9px/1.2 var(--font-mono);
            letter-spacing: .12em; text-transform: uppercase; color: var(--dim-2);
          }
          .p .made .checker { display: inline-flex; color: var(--acc); opacity: .85; }
          .p .made .checker svg { display: block; width: 28px; height: 7px; }
          .p[data-theme="paper"] .mark { color: #ffffff; }
          .p[data-theme="paper"] .qhero .qh { background: #ffffff; }
          .p[data-theme="paper"] .preset { background: #f5f3ec; }
          .p[data-theme="paper"] .preset[aria-pressed="true"] { color: #ffffff; background: var(--acc); }
          @media (max-width: 360px) {
            .p .t { font-size: 13px; letter-spacing: .08em; }
            .p .s { font-size: 10px; letter-spacing: .08em; }
            .p .garage-presets { margin-inline: 4px; gap: 2px; }
            .p .preset { font-size: 9px; letter-spacing: 0; padding: 6px 0; }
          }
        </style>
        <div class="p" data-mode="auto" data-theme="${panelTheme}" data-ui="simple">
          <div class="h" tabindex="0" role="group" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home" aria-label="Garage panel header. Drag or use the arrow keys to move it; Home puts it back in the corner." title="Drag to move · arrow keys move · Home resets · double-click to put it back in the corner">
            <span class="mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="square" stroke-linejoin="miter"><path d="M5 8.5 10.4 24 16 13.5 21.6 24 27 8.5" stroke-width="3.4"/></svg>
              <i class="dot"></i>
            </span>
            <span><b class="t">NITRO WRAITH</b><span class="s" data-f="sub">garage · queue</span></span>
            <button class="uimode" type="button" data-f="uiMode" aria-pressed="false" title="Simple shows the queue status, today's numbers and the main buttons; Advanced shows every row and tool">simple</button>
            <span class="mode" role="status" aria-live="polite" title="Always AUTO: it starts and re-arms by itself. To stop it, use Stop / Esc in the race.">AUTO</span>
            <button class="hupd" type="button" data-f="updateCompact" hidden title="A newer NITRO WRAITH is available; click to check the SHA-256 and download the userscript" aria-label="Update available. Check the SHA-256 and download the new userscript.">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg>
            </button>
            <button class="fold" type="button" data-f="fold" aria-expanded="true" aria-label="Fold the garage panel" title="Fold the garage panel (Alt+G)">−</button>
          </div>
          <div class="garage-context" data-context="waiting" role="status" aria-live="polite" aria-atomic="true">
            <span class="gc-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h4l2-5 4 10 2-5h2"/></svg>
            </span>
            <span class="gc-copy">
              <b data-f="contextTitle">Queue ready</b>
              <span data-f="contextDetail">The next race will start automatically.</span>
            </span>
            <i data-f="contextPill">AUTO</i>
          </div>
          <div class="qhero" data-f="qhero">
            <div class="qh qh-live"><b data-f="heroWpm">—</b><span>wpm</span><small data-f="heroWpmNote">waiting for a race</small></div>
            <div class="qh qh-races"><b data-f="heroRaces">0</b><span>races today</span><small data-f="heroRacesNote">no goal</small></div>
          </div>
          <div class="presets garage-presets" data-f="presets" role="group" aria-label="One-click presets">${presetButtonsHtml()}</div>
          <div class="rows">
            <div class="r social" data-f="socialFriendsRow" hidden><span>friends</span><b data-f="socialFriends" aria-live="polite" aria-atomic="true">—</b></div>
            <div class="r social" data-f="socialOnlineRow" hidden><span>online</span><b data-f="socialOnline" aria-live="polite" aria-atomic="true">—</b></div>
            <div class="r social" data-f="socialRequestsRow" hidden><span>requests</span><b data-f="socialRequests" aria-live="polite" aria-atomic="true">—</b></div>
            <div class="r social" data-f="socialTeamRow" hidden><span>team</span><b data-f="socialTeam" aria-live="polite" aria-atomic="true">—</b></div>
            <div class="r social" data-f="socialUpdatedRow" hidden><span>updated</span><b data-f="socialUpdated">—</b></div>
            <div class="r"><span>state</span><b data-f="state">—</b></div>
            <div class="r setup-row" data-f="setupRow" data-state="warn" title="Setup health: account, update, AFK, storage, panel and box. The title names the first failed fact."><span>setup</span><b data-f="setupScore" role="status" aria-live="polite">—</b></div>
            <div class="r" data-f="afkRow"><span>afk</span><b data-f="afk">—</b></div>
            <div class="r" data-f="keepAliveRow"><span>keep-alive</span><b data-f="keepAlive">—</b></div>
            <div class="r" data-f="paceRow" hidden><span>pace</span><b data-f="pace">—</b></div>
            <div class="r" data-f="retryRow" hidden><span>login retry</span><b data-f="loginRetry">—</b></div>
            <div class="r"><span>login</span><b data-f="login">—</b></div>
            <div class="r"><span>session</span><b data-f="session">—</b></div>
            <div class="r" data-f="renewedRow" hidden><span>renewed</span><b data-f="renewed">—</b></div>
            <div class="r" data-f="raceRow"><span>next race</span><b class="race" data-f="race" title="Automatic start: click the value to cancel it (the bot stays armed and offers it again a little later)">—</b></div>
            <div class="r" data-f="waitRow" hidden><span>waiting on</span><b data-f="wait">—</b></div>
            <div class="r" data-f="stopRow" hidden><span data-f="stopLabel">last stop</span><b data-f="lastStop">—</b></div>
            <div class="r" data-f="stopHistoryRow" hidden><span>recent stops</span><b data-f="stopHistory">—</b></div>
            <div class="r" data-f="nextRow" hidden><span>next</span><b data-f="next">—</b></div>
            <div class="r" data-f="boxRow"><span>mystery box</span><b data-f="box">—</b></div>
            <div class="r" data-f="challengeRow" hidden><span>challenges</span><b data-f="challenges">—</b></div>
            <div class="r" data-f="leagueRow" hidden><span>league</span><b data-f="league" aria-live="polite" aria-atomic="true">—</b></div>
            <div class="r" data-f="boxesRow" hidden><span>boxes</span><b data-f="dayBoxes">—</b></div>
            <div class="r" data-f="dayRow" hidden><span>races</span><b data-f="dayRaces">—</b></div>
            <div class="r" data-f="goalRow" hidden><span>today</span><button class="theme" type="button" data-f="goal" aria-live="polite" aria-label="Daily race goal. Activate to cycle: off, 5, 10, 15, 20, 25.">—</button></div>
            <div class="r" data-f="budgetRow" hidden><span>day left</span><b data-f="dayBudget">—</b></div>
            <div class="r" data-f="alertsRow" hidden><span>alerts</span><b data-f="dayAlerts">—</b></div>
            <div class="r" data-f="presetRow"><span>preset</span><button class="theme" type="button" data-f="preset" aria-live="polite" aria-label="One-click preset: ${presetLabel(presetCurrentId())}. Activate to cycle." title="Preset: one click sets pace, limits, goal, nitro, breaks, alerts and motion. Click to cycle Warm-up, Daily, Ranked, Marathon, Low-end.">${presetLabel(presetCurrentId())}</button></div>
            <div class="r" data-f="themeRow"><span>theme</span><button class="theme" type="button" data-f="theme" aria-live="polite" aria-label="Panel theme: ${THEME_LABELS[panelTheme] || panelTheme}. Activate to cycle." title="Click to cycle the panel theme: carbon, aurora, sunset, ice, violet, rgb. The race panel follows it.">${THEME_LABELS[panelTheme] || panelTheme}</button></div>
          </div>
          <div class="season" data-f="seasonRow" hidden><b data-f="seasonAlert">—</b></div>
          <div class="why" data-f="whyRow" hidden><b data-f="why">—</b></div>
          <div class="acts">
            <button class="act ghost" type="button" data-act="race">Race now</button>
            <button class="act ghost" type="button" data-act="resume" title="Clear a stop and start now; with a live race this sends the same Alt+A">Resume</button>
            <button class="act" type="button" data-act="box">Claim box</button>
            <button class="act ghost" type="button" data-act="afk" data-f="afkBtn" title="AFK farming is off: races only start while this tab is visible. Turn it on to keep the queue running hidden; a frozen tab can still end a race in a DQ.">AFK off</button>
            <button class="act danger" type="button" data-act="stop" title="Stop the bot; mid-race it waits for the current race to end (same as Alt+S)">Stop</button>
            <button class="act ghost tool" type="button" data-act="diag" title="Copy a diagnostic of the queue: mode, state, active waits, last decision, last failure, today and budgets">Copy</button>
            <button class="act ghost" type="button" data-act="retry" hidden title="Advance the next sign-in retry without waiting for the countdown">Retry login</button>
            <button class="act update" type="button" data-act="update" data-f="update" hidden title="A newer NITRO WRAITH is available; click to download the userscript">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg><span>Update</span>
            </button>
          </div>
          <div class="made"><span class="checker" aria-hidden="true"><svg viewBox="0 0 32 8" width="32" height="8"><path d="M0 0h4v4H0zM8 0h4v4H8zM16 0h4v4h-4zM24 0h4v4h-4zM4 4h4v4H4zM12 4h4v4h-4zM20 4h4v4h-4zM28 4h4v4h-4z" fill="currentColor"/></svg></span>NITRO WRAITH · MIT</div>
          <div class="grip" data-f="grip" role="separator" tabindex="0" aria-label="Resize garage panel" title="Drag to resize; arrow keys resize; double-click resets the size"></div>
        </div>`;
}
