import { glyph, hold, pollDevice, onDevice, GLYPH_CSS } from './ui/device.js';

const CSS = `
.wl.wl-lite, .wl.wl-lite * { text-shadow: none !important; filter: none !important; transition: none !important; }
.wl.wl-lite *:not(.wl-cue):not(.wl-mk-a) { animation: none !important; }
.wl-hud > .readout, .wl-hud > #prox, .wl-hud > #gates, .wl-hud > #pointer, .wl-hud > #result { display: none !important; }
.wl { --u: clamp(0.8px, min(100vw / 1600, 100vh / 900), 1.7px); --edge: max(18px, calc(var(--u) * 30)); --ink: #f2efe8; --dim: rgba(242, 239, 232, 0.68); --faint: rgba(242, 239, 232, 0.32); --orange: #ff7a2e; --mint: #7cf0c8; --gold: #e9bd52; --silver: #c9d1d9; --bronze: #c98552; --red: #ff5a4f; --sky: #9fd3ff;
  --display: "Bahnschrift", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", ui-sans-serif, system-ui, sans-serif; --fs-xs: max(10.5px, calc(var(--u) * 12)); --fs-s: max(12px, calc(var(--u) * 14)); --ease: cubic-bezier(.16, 1, .3, 1);
  position: absolute; inset: 0; pointer-events: none; color: var(--ink); font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; line-height: 1.15; transition: opacity 160ms ease; contain: layout style; -webkit-font-smoothing: antialiased; }
.wl.wl-off { opacity: 0; visibility: hidden; }
.wl b, .wl i { font-style: normal; }
.wl .sh { text-shadow: 0 0 calc(var(--u) * 1.5) rgba(0, 0, 0, 0.7), 0 calc(var(--u) * 1) calc(var(--u) * 5) rgba(0, 0, 0, 0.55); }
.wl { --plate: 0.4; }
html[data-season="winter"] .wl { --plate: 0.56; }
html[data-season="spring"] .wl, html[data-season="autumn"] .wl { --plate: 0.46; }
.wl-plate { isolation: isolate; }
.wl-plate::before { content: ""; position: absolute; z-index: -1; inset: calc(var(--u) * -9) calc(var(--u) * -40); pointer-events: none; background: linear-gradient(90deg, rgba(6, 9, 13, 0) 0%, rgba(6, 9, 13, var(--plate)) 16%, rgba(6, 9, 13, var(--plate)) 84%, rgba(6, 9, 13, 0) 100%); -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 30%, #000 70%, transparent 100%); mask-image: linear-gradient(180deg, transparent 0%, #000 30%, #000 70%, transparent 100%); }
.wl-plate.pl-tr::before { inset: calc(-1 * var(--edge) - 2px) calc(-1 * var(--edge) - 2px) calc(var(--u) * -60) calc(var(--u) * -130); background: radial-gradient(farthest-side at 100% 0%, rgba(6, 9, 13, calc(var(--plate) * 1.05)) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.75)) 50%, rgba(6, 9, 13, 0) 100%); -webkit-mask-image: none; mask-image: none; }
.wl-plate.pl-tl::before { inset: calc(-1 * var(--edge) - 2px) calc(var(--u) * -130) calc(var(--u) * -60) calc(-1 * var(--edge) - 2px); background: radial-gradient(farthest-side at 0% 0%, rgba(6, 9, 13, calc(var(--plate) * 1.05)) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.75)) 50%, rgba(6, 9, 13, 0) 100%); -webkit-mask-image: none; mask-image: none; }
.wl-plate.pl-r::before { inset: calc(var(--u) * -30) calc(-1 * var(--edge) - var(--u) * 30 - 2px) calc(var(--u) * -30) calc(var(--u) * -80); background: linear-gradient(90deg, rgba(6, 9, 13, 0) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.8)) 45%, rgba(6, 9, 13, calc(var(--plate) * 0.8)) 100%); -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 78%, transparent 100%); mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 78%, transparent 100%); }
.wl-plate.pl-l::before { inset: calc(var(--u) * -18) calc(var(--u) * -70) calc(var(--u) * -18) calc(-1 * var(--edge) - var(--u) * 26 - 2px); background: linear-gradient(90deg, rgba(6, 9, 13, calc(var(--plate) * 0.8)) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.8)) 55%, rgba(6, 9, 13, 0) 100%); -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 78%, transparent 100%); mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 78%, transparent 100%); }
.wl-plate.pl-s::before { inset: calc(var(--u) * -6) calc(var(--u) * -26); }
.wl.wl-resmode .wl-cmp, .wl.wl-paused .wl-cmp, .wl.wl-resmode .wl-feed, .wl.wl-resmode .wl-disc, .wl.wl-resmode .wl-pm, .wl.wl-paused .wl-feed, .wl.wl-paused .wl-disc, .wl.wl-paused .wl-pm, .wl.wl-resmode .wl-rd, .wl.wl-resmode .wl-alt, .wl.wl-resmode .wl-sc, .wl.wl-resmode .wl-tl, .wl.wl-resmode .wl-cb, .wl.wl-resmode .wl-mk, .wl.wl-resmode .wl-tk, .wl.wl-resmode .wl-pops, .wl.wl-resmode .wl-loc, .wl.wl-resmode .wl-hint, .wl.wl-resmode .wl-coach, .wl.wl-resmode .wl-cue { opacity: 0 !important; animation: none; transition: opacity 160ms ease; }
.wl.wl-cine > :not(.wl-loc):not(.wl-toast) { opacity: 0 !important; transition: opacity 300ms ease; }
.wl.wl-paused .wl-tl, .wl.wl-paused .wl-hint, .wl.wl-paused .wl-pops, .wl.wl-paused .wl-mk, .wl.wl-paused .wl-toast, .wl.wl-paused .wl-coach, .wl.wl-paused .wl-cue { opacity: 0 !important; animation: none; }
.wl-hud.wl-cine-root #msg { opacity: 0; transition: opacity 300ms ease; }
html.wl-paused #msg, .wl-hud.wl-res-root #msg { visibility: hidden; }
.wl-lbl { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.16em; text-transform: uppercase; color: var(--dim); font-weight: 650; }
.wl-alt { position: absolute; right: var(--edge); top: 27%; bottom: 27%; width: calc(var(--u) * 16); transition: opacity 220ms ease; }
.wl-alt-tape { position: absolute; right: 0; top: 0; bottom: 0; width: max(2px, calc(var(--u) * 2)); background: rgba(242, 239, 232, 0.36); box-shadow: 0 0 calc(var(--u) * 5) rgba(0, 0, 0, 0.3); }
.wl-alt-red { position: absolute; right: 0; bottom: 0; width: max(3px, calc(var(--u) * 3.5)); height: 17.3%; background: var(--red); opacity: 0.85; box-shadow: 0 0 calc(var(--u) * 5) rgba(0, 0, 0, 0.3); }
.wl-alt-t { position: absolute; right: 0; width: calc(var(--u) * 7); height: max(1px, calc(var(--u) * 1.2)); background: rgba(242, 239, 232, 0.5); }
.wl-alt-t.major { width: calc(var(--u) * 11); }
.wl-alt-mk { position: absolute; right: calc(var(--u) * 6); top: 0; width: 0; height: 0; margin-top: calc(var(--u) * -5.5); border-top: calc(var(--u) * 5.5) solid transparent; border-bottom: calc(var(--u) * 5.5) solid transparent; border-left: calc(var(--u) * 9) solid var(--ink); filter: drop-shadow(0 0 calc(var(--u) * 2) rgba(0, 0, 0, 0.6)); will-change: transform; }
.wl-alt.low .wl-alt-mk { border-left-color: var(--gold); }
.wl-alt.danger .wl-alt-mk { border-left-color: var(--red); }
.wl-rd { position: absolute; right: calc(var(--edge) + var(--u) * 30); top: 50%; transform: translateY(-50%); display: grid; justify-items: end; gap: calc(var(--u) * 6); transition: opacity 220ms ease; }
.wl-big { display: flex; align-items: baseline; gap: calc(var(--u) * 7); }
.wl-big b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 38); font-weight: 650; letter-spacing: 0.01em; min-width: 3.2ch; text-align: right; line-height: 1; }
.wl-big .wl-lbl { min-width: 3.4em; text-align: left; }
.wl-big.alt.low b { color: var(--gold); }
.wl-big.alt.danger b { color: var(--red); }
.wl-big.alt b { display: inline-block; transform-origin: 100% 80%; transition: transform 160ms ease; }
.wl-big.alt.alarm b { color: var(--red); transform: scale(1.4); }
.wl-need .wl-k { font-size: max(11px, 0.95em); margin-left: 0.3em; }
.wl-gl { display: flex; align-items: baseline; gap: calc(var(--u) * 8); margin-top: calc(var(--u) * 4); min-height: 1.2em; }
.wl-gl b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 17); font-weight: 650; min-width: 2.6ch; text-align: right; }
.wl-need { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); min-width: 6.2em; text-align: left; }
.wl-need.ok { color: var(--mint); }
.wl-need.warn { color: var(--gold); }
.wl-need.bad { color: var(--red); }
.wl-wing { display: flex; align-items: center; gap: calc(var(--u) * 8); }
.wl-track { position: relative; width: calc(var(--u) * 96); height: max(3px, calc(var(--u) * 3.5)); background: rgba(255, 255, 255, 0.16); box-shadow: 0 0 calc(var(--u) * 5) rgba(0, 0, 0, 0.28); }
.wl-fill { position: absolute; inset: 0; background: var(--ink); transform-origin: 0 50%; transform: scaleX(0.75); }
.wl-tick { position: absolute; top: calc(var(--u) * -3); bottom: calc(var(--u) * -3); left: 75%; width: max(1.5px, calc(var(--u) * 1.5)); background: var(--orange); }
.wl-wing .wl-st { min-width: 3.6em; text-align: left; }
.wl-rd.canopy .wl-gl, .wl-rd.canopy .wl-wing { display: none; }
.wl-gl.tut { display: none; }
.wl-td { display: none; font-family: var(--display); font-stretch: 87.5%; font-size: max(13px, calc(var(--u) * 17)); font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); }
.wl-rd.canopy .wl-td.on { display: block; }
.wl-td.ok { color: var(--mint); }
.wl-rd.ready { opacity: 0; }
.wl-sc { position: absolute; right: var(--edge); top: var(--edge); text-align: right; display: grid; justify-items: end; gap: calc(var(--u) * 5); }
.wl-pts b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 32); font-weight: 700; letter-spacing: 0.01em; line-height: 1; }
.wl-meta { font-size: var(--fs-s); color: var(--dim); font-weight: 600; letter-spacing: 0.03em; }
.wl-meta b { color: var(--ink); font-weight: 700; }
.wl-gd { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); font-weight: 700; letter-spacing: 0.06em; min-height: 1.2em; }
.wl-gd.slow { color: #ffc58a; }
.wl-gd.fast { color: #a6f2c4; }
.wl-pips { display: flex; gap: calc(var(--u) * 5); margin-top: calc(var(--u) * 2); }
.wl-pip { width: calc(var(--u) * 9); height: calc(var(--u) * 9); border-radius: 50%; background: rgba(255, 255, 255, 0.22); box-shadow: 0 0 calc(var(--u) * 4) rgba(0, 0, 0, 0.35); }
.wl-pip.next { background: transparent; box-shadow: inset 0 0 0 max(1.5px, calc(var(--u) * 1.6)) var(--orange), 0 0 calc(var(--u) * 4) rgba(0, 0, 0, 0.35); }
.wl-pip.ok { background: var(--mint); }
.wl-pip.perfect { background: var(--gold); }
.wl-pip.miss { background: var(--red); opacity: 0.8; }
.wl-tl { position: absolute; left: var(--edge); top: var(--edge); display: grid; gap: calc(var(--u) * 6); max-width: min(calc(var(--u) * 400), 40vw); transition: opacity 260ms ease; }
.wl-tl .wl-name { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 17); font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; }
.wl-obj { display: grid; grid-template-columns: calc(var(--u) * 14) 1fr; gap: calc(var(--u) * 7); align-items: center; font-size: var(--fs-s); color: var(--dim); font-weight: 550; }
.wl-obj::before { content: ""; width: calc(var(--u) * 8); height: calc(var(--u) * 8); border-radius: 50%; box-shadow: inset 0 0 0 calc(var(--u) * 1.5) var(--faint); justify-self: center; }
.wl-obj.ever::before { box-shadow: inset 0 0 0 calc(var(--u) * 1.5) var(--mint); }
.wl-obj.done { color: var(--ink); }
.wl-obj.done::before { background: var(--mint); box-shadow: none; }
.wl-tl.quiet { opacity: 0; }
.wl-loc { position: absolute; left: calc(var(--edge) + var(--u) * 26); bottom: 27%; display: grid; justify-items: start; gap: calc(var(--u) * 8); opacity: 0; transition: opacity 400ms ease; white-space: nowrap; max-width: 46vw; }
.wl-loc.on { opacity: 1; transition: opacity 500ms ease; }
.wl-loc .k { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); font-weight: 650; letter-spacing: 0.26em; color: var(--dim); text-transform: uppercase; }
.wl-loc b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 54); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; line-height: 1; }
.wl-loc i { width: calc(var(--u) * 44); height: max(2px, calc(var(--u) * 2.5)); background: var(--orange); }
.wl-loc .s { font-family: var(--display); font-stretch: 87.5%; font-size: max(12.5px, calc(var(--u) * 16)); font-weight: 650; letter-spacing: 0.16em; color: rgba(242, 239, 232, 0.86); text-transform: uppercase; }
.wl-cb { position: absolute; left: 50%; top: calc(var(--u) * 50); transform: translateX(-50%); display: grid; justify-items: center; gap: calc(var(--u) * 5); opacity: 0; transition: opacity 160ms ease; }
.wl-cb.on { opacity: 1; }
.wl-cb-top { display: flex; align-items: baseline; gap: calc(var(--u) * 12); }
.wl-cb-x { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 34); font-weight: 700; color: var(--mint); line-height: 1; }
.wl-cb-p { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 20); font-weight: 650; min-width: 4ch; text-align: left; }
.wl-cb-bar { position: relative; width: calc(var(--u) * 190); height: max(2px, calc(var(--u) * 3)); background: rgba(255, 255, 255, 0.18); overflow: hidden; }
.wl-cb-fill { position: absolute; inset: 0; background: var(--mint); transform-origin: 0 50%; transform: scaleX(0); }
.wl-cb.grace .wl-cb-fill { background: var(--gold); }
.wl-cb.grace .wl-cb-x { color: var(--gold); }
.wl-cb-sub { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.18em; font-weight: 700; color: var(--dim); text-transform: uppercase; }
.wl-tk { position: absolute; left: 50%; top: calc(var(--u) * 136); transform: translateX(-50%); font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); letter-spacing: 0.16em; font-weight: 700; color: var(--sky); opacity: 0; transition: opacity 140ms ease; white-space: nowrap; }
.wl-tk.on { opacity: 1; }
.wl-tk.ready { color: var(--ink); }
.wl-pops { position: absolute; left: 50%; top: calc(var(--u) * 166); width: 0; height: 0; }
.wl-pop { position: absolute; left: 0; top: 0; transition: transform 160ms var(--ease); will-change: transform; }
.wl-pop .in { display: grid; justify-items: center; gap: calc(var(--u) * 3); white-space: nowrap; transform: translateX(-50%); }
.wl-pop .t { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 21); font-weight: 700; letter-spacing: 0.12em; text-shadow: 0 0 calc(var(--u) * 2) rgba(0, 0, 0, 0.6), 0 calc(var(--u) * 1) calc(var(--u) * 4) rgba(0, 0, 0, 0.5), 0 0 calc(var(--u) * 14) rgba(0, 0, 0, 0.3); }
.wl-pop .s { font-size: var(--fs-s); font-weight: 600; color: rgba(242, 239, 232, 0.9); letter-spacing: 0.04em; }
.wl-pop.k-prox .t, .wl-pop.k-near .t, .wl-pop.k-bank .t { color: var(--mint); }
.wl-pop.k-gate .t { color: #ffb184; }
.wl-pop.k-perfect .t, .wl-pop.k-obj .t, .wl-pop.k-best .t { color: var(--gold); }
.wl-pop.k-trick .t { color: var(--sky); }
.wl-pop.k-miss .t { color: var(--red); }
.wl-pop .s .fast { color: var(--mint); }
.wl-pop .s .slow { color: var(--red); }
.wl-hint { position: absolute; left: 50%; bottom: 8%; transform: translateX(-50%); display: flex; gap: calc(var(--u) * 20); align-items: center; font-size: var(--fs-s); font-weight: 600; letter-spacing: 0.03em; color: rgba(242, 239, 232, 0.9); white-space: nowrap; opacity: 0; transition: opacity 600ms ease; }
.wl-hint.on { opacity: 1; transition: opacity 220ms ease; }
.wl-hint > span { display: inline-flex; align-items: center; gap: calc(var(--u) * 5); }
.wl-cue { position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: calc(var(--u) * 12); font-family: var(--display); font-stretch: 87.5%; font-size: max(20px, calc(var(--u) * 30)); font-weight: 700; letter-spacing: 0.14em; white-space: nowrap; opacity: 0; transition: opacity 160ms ease; }
.wl-cue.on { opacity: 1; animation: wl-pulse 500ms ease-in-out infinite alternate; }
.wl-cue .wl-k { font-size: 0.62em; letter-spacing: 0.02em; }
.wl-warn { top: 30%; color: var(--red); }
.wl-cue.pre, .wl-warn.amber { color: var(--gold); }
.wl-cue.urgent { color: var(--red); }
.wl-cue.pre.on { animation: none; }
@keyframes wl-pulse { from { opacity: 1; } to { opacity: 0.55; } }
html.reduce-motion .wl-cue.on, html.reduce-motion .wl-mk.pulse .wl-mk-a { animation: none; }
.wl-coach { position: absolute; left: 50%; bottom: 14%; transform: translateX(-50%); display: grid; justify-items: center; gap: calc(var(--u) * 7); max-width: min(86vw, calc(var(--u) * 900)); text-align: center; opacity: 0; transition: opacity 220ms ease; }
.wl-coach.on { opacity: 1; }
.wl-coach .t { font-size: max(14px, calc(var(--u) * 19)); font-weight: 600; letter-spacing: 0.01em; line-height: 1.45; }
.wl-coach .n { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.18em; color: var(--dim); text-transform: uppercase; }
.wl-coach .p { width: calc(var(--u) * 180); height: max(2px, calc(var(--u) * 3)); background: rgba(255, 255, 255, 0.18); }
.wl-coach .p i { display: block; height: 100%; background: var(--orange); transform-origin: 0 50%; transform: scaleX(0); }
.wl-coach .t .ci { display: inline-flex; align-items: center; gap: calc(var(--u) * 6); }
.wl-coach .note { font-size: var(--fs-s); color: var(--gold); }
.wl-hud.wl-coach-root #msg, .wl-hud.wl-coach-root .wl-hint { opacity: 0; }
.wl-mk.pulse .wl-mk-a { animation: wl-pulse 600ms ease-in-out infinite alternate; }
.wl-mk.off .wl-mk-l { font-size: var(--fs-s); }
.wl-mk { position: absolute; left: 0; top: 0; width: 0; height: 0; display: none; will-change: transform; transition: opacity 160ms ease; }
.wl-mk.dim { opacity: 0.3; }
.wl-mk-l { transition: opacity 160ms ease; }
.wl-mk.hush .wl-mk-l { opacity: 0; }
.wl-mk.on { display: block; }
.wl-c { position: absolute; left: calc(var(--u) * -7); top: calc(var(--u) * -7); width: calc(var(--u) * 14); height: calc(var(--u) * 14); border: 0 solid var(--orange); filter: drop-shadow(0 0 calc(var(--u) * 2) rgba(0, 0, 0, 0.6)); }
.wl-c.a { border-top-width: max(1.5px, calc(var(--u) * 2)); border-left-width: max(1.5px, calc(var(--u) * 2)); }
.wl-c.b { border-top-width: max(1.5px, calc(var(--u) * 2)); border-right-width: max(1.5px, calc(var(--u) * 2)); }
.wl-c.c { border-bottom-width: max(1.5px, calc(var(--u) * 2)); border-left-width: max(1.5px, calc(var(--u) * 2)); }
.wl-c.d { border-bottom-width: max(1.5px, calc(var(--u) * 2)); border-right-width: max(1.5px, calc(var(--u) * 2)); }
.wl-mk.tgt .wl-c { border-color: var(--ink); }
.wl-mk-l { position: absolute; left: 0; top: 0; transform: translate(-50%, 0); white-space: nowrap; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.12em; }
.wl-mk-l b { color: var(--orange); margin-right: calc(var(--u) * 6); }
.wl-mk.tgt .wl-mk-l b { color: var(--ink); }
.wl-mk-a { position: absolute; left: calc(-1 * max(14px, calc(var(--u) * 14))); top: calc(-1 * max(17px, calc(var(--u) * 17))); width: 0; height: 0; border-left: max(14px, calc(var(--u) * 14)) solid transparent; border-right: max(14px, calc(var(--u) * 14)) solid transparent; border-bottom: max(26px, calc(var(--u) * 26)) solid var(--orange); filter: drop-shadow(0 calc(var(--u) * 1) calc(var(--u) * 3) rgba(0, 0, 0, 0.6)); transform-origin: 50% 64%; display: none; }
.wl-mk.tgt .wl-mk-a { border-bottom-color: var(--ink); }
.wl-mk.off .wl-mk-a { display: block; }
.wl-mk.off .wl-c { display: none; }
.wl-res { position: absolute; inset: 0; display: none; pointer-events: auto; background: linear-gradient(90deg, rgba(6, 9, 13, 0.84) 0%, rgba(6, 9, 13, 0.62) 34%, rgba(6, 9, 13, 0.14) 60%, rgba(6, 9, 13, 0) 74%); }
.wl-res.on { display: block; }
.wl-card { position: absolute; left: max(22px, 5vw); top: 50%; transform: translateY(-50%); width: min(calc(var(--u) * 860), 47vw); max-height: calc(100vh - 2 * max(12px, calc(var(--u) * 28))); overflow: auto; scrollbar-width: none; box-sizing: border-box; padding: calc(var(--u) * 4) 0; }
.wl-card::-webkit-scrollbar { display: none; }
.wl-head { display: flex; align-items: center; gap: calc(var(--u) * 18); margin-bottom: calc(var(--u) * 20); }
.wl-mdl { flex: none; width: calc(var(--u) * 64); height: calc(var(--u) * 64); color: var(--faint); }
.wl-mdl.gold { color: var(--gold); }
.wl-mdl.silver { color: var(--silver); }
.wl-mdl.bronze { color: var(--bronze); }
.wl-mdl.crash { color: var(--red); }
.wl-mdl.land { color: var(--ink); }
.wl-ht { display: grid; gap: calc(var(--u) * 5); min-width: 0; }
.wl-title { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 50); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; line-height: 1; }
.wl-sub { font-size: var(--fs-s); color: var(--dim); font-weight: 550; letter-spacing: 0.02em; }
.wl-tip { margin: calc(var(--u) * -6) 0 calc(var(--u) * 18); padding-left: calc(var(--u) * 12); border-left: max(2px, calc(var(--u) * 2)) solid var(--orange); font-size: max(13px, calc(var(--u) * 16)); line-height: 1.45; color: var(--ink); max-width: 60ch; }
.wl-far { display: flex; gap: calc(var(--u) * 10); align-items: baseline; font-size: var(--fs-s); color: var(--dim); margin-bottom: calc(var(--u) * 14); }
.wl-far b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 22); color: var(--ink); font-weight: 700; }
.wl-card.folded .wl-body { display: none; }
.wl-mdl.pre { opacity: 0.18; }
.wl-mdl.stamp { animation: wl-stamp 260ms cubic-bezier(.16, 1, .3, 1) both; }
@keyframes wl-stamp { from { transform: scale(1.25); opacity: 0.4; } to { transform: none; opacity: 1; } }
html.reduce-motion .wl-mdl.stamp { animation: none; }
.wl-mt-m i b { display: block; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.1em; text-transform: uppercase; font-weight: 700; color: var(--dim); text-align: center; }
.wl-body { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: calc(var(--u) * 34); }
.wl-rows { display: grid; align-content: start; }
.wl-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(var(--u) * 6); }
.wl-r { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto; column-gap: calc(var(--u) * 10); row-gap: calc(var(--u) * 1); align-items: center; padding: calc(var(--u) * 9) calc(var(--u) * 12) calc(var(--u) * 9) calc(var(--u) * 10); background: rgba(242, 239, 232, 0.055); border-left: max(2px, calc(var(--u) * 2)) solid rgba(242, 239, 232, 0.16); opacity: 0; min-width: 0; }
.wl-r .ic { grid-row: 1 / span 2; width: calc(var(--u) * 30); height: calc(var(--u) * 30); color: var(--ink); opacity: 0.88; }
.wl-r .ic svg { width: 100%; height: 100%; display: block; }
.wl-r b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 26); font-weight: 700; line-height: 1.1; }
.wl-r .lb { font-size: var(--fs-xs); color: var(--dim); font-weight: 500; line-height: 1.3; min-width: 0; }
.wl-r .lb i { font-style: normal; }
.wl-r .lb span { font-family: var(--display); font-stretch: 87.5%; letter-spacing: 0.12em; text-transform: uppercase; font-weight: 700; color: var(--ink); opacity: 0.82; margin-right: calc(var(--u) * 6); }
.wl-r.hot { border-left-color: var(--orange); }
.wl-r.zero { background: rgba(242, 239, 232, 0.025); }
.wl-r.zero b, .wl-r.zero .ic { color: var(--faint); }
.wl-r.neg { border-left-color: var(--red); }
.wl-r.neg b, .wl-r.neg .ic { color: var(--red); }
.wl-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(var(--u) * 12) calc(var(--u) * 14); }
.wl-st { display: grid; grid-template-columns: auto 1fr; column-gap: calc(var(--u) * 9); align-items: center; min-width: 0; }
.wl-st .ic { grid-row: 1 / span 2; width: calc(var(--u) * 26); height: calc(var(--u) * 26); color: var(--dim); }
.wl-st .ic svg { width: 100%; height: 100%; display: block; }
.wl-st b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 22); font-weight: 700; line-height: 1.15; }
.wl-st span { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.12em; text-transform: uppercase; font-weight: 700; color: var(--dim); line-height: 1.3; }
.wl-st.hl .ic { color: var(--mint); }
.wl-st.wide { grid-column: 1 / -1; }
.wl-total { display: flex; justify-content: space-between; align-items: baseline; margin-top: calc(var(--u) * 12); }
.wl-total span { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); letter-spacing: 0.18em; text-transform: uppercase; color: var(--dim); font-weight: 700; }
.wl-total b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 48); font-weight: 700; line-height: 1; }
.wl-total.void b { color: var(--faint); }
.wl-side { display: grid; align-content: start; gap: calc(var(--u) * 20); }
.wl-mt { display: grid; gap: calc(var(--u) * 9); }
.wl-mt-bar { position: relative; height: max(4px, calc(var(--u) * 5)); background: rgba(255, 255, 255, 0.12); margin: calc(var(--u) * 40) calc(var(--u) * 26) calc(var(--u) * 6) 0; }
.wl-mt-fill { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; background: var(--ink); transform-origin: 0 50%; transform: scaleX(0); }
.wl-mt-m { position: absolute; top: 50%; width: calc(var(--u) * 13); height: calc(var(--u) * 13); margin: calc(var(--u) * -6.5) 0 0 calc(var(--u) * -6.5); border-radius: 50%; background: rgb(28, 34, 40); box-shadow: inset 0 0 0 max(1.5px, calc(var(--u) * 2)) var(--c); transition: background 160ms ease; }
.wl-mt-m.hit { background: var(--c); }
.wl-mt-m i { position: absolute; bottom: calc(var(--u) * 15); left: 50%; transform: translateX(-50%); font-size: var(--fs-xs); color: var(--dim); white-space: nowrap; font-weight: 600; }
.wl-mt-hint { font-size: var(--fs-s); color: var(--dim); line-height: 1.35; }
.wl-best { display: flex; flex-wrap: wrap; align-items: baseline; gap: calc(var(--u) * 6) calc(var(--u) * 12); font-size: var(--fs-s); font-weight: 600; }
.wl-best b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 24); font-weight: 700; }
.wl-tag { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.14em; font-weight: 700; color: rgba(11, 16, 21, 0.95); background: var(--mint); padding: calc(var(--u) * 3) calc(var(--u) * 8); opacity: 0; transition: opacity 160ms ease; }
.wl-tag.gold { background: var(--gold); }
.wl-tag.on { opacity: 1; }
.wl-objs { display: grid; gap: calc(var(--u) * 8); }
.wl-objs .wl-obj { font-size: var(--fs-s); align-items: start; line-height: 1.3; grid-template-columns: calc(var(--u) * 14) auto 1fr; }
.wl-objs .wl-obj::before { margin-top: 0.3em; }
.wl-objs .wl-obj.done::after { content: "new"; }
.wl-objs .wl-obj.done.seen::after { content: ""; }
.wl-objs .wl-obj::after { grid-column: 3; justify-self: start; align-self: center; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.14em; color: var(--mint); text-transform: uppercase; font-weight: 700; }
.wl-btns { display: flex; flex-wrap: wrap; gap: calc(var(--u) * 6); margin-top: calc(var(--u) * 24); }
.wl-btn { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: calc(var(--u) * 9); min-height: max(34px, calc(var(--u) * 46)); padding: calc(var(--u) * 6) calc(var(--u) * 16) calc(var(--u) * 6) calc(var(--u) * 14); font-family: var(--display); font-stretch: 87.5%; font-size: max(14px, calc(var(--u) * 17)); font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: rgba(242, 239, 232, 0.88); background: rgba(9, 13, 18, 0.42); border-left: max(2px, calc(var(--u) * 3)) solid transparent; transition: background 120ms ease, border-color 120ms ease, color 120ms ease; white-space: nowrap; }
.wl-btn.focus, .wl-btn:hover { background: rgba(242, 239, 232, 0.13); border-left-color: var(--orange); color: var(--ink); }
.wl-btn[hidden] { display: none; }
.wl-btn small { font-family: ui-sans-serif, system-ui, sans-serif; font-size: var(--fs-xs); font-weight: 500; letter-spacing: 0.02em; text-transform: none; color: var(--dim); font-variant-numeric: tabular-nums; }
.wl-btn .wl-k { font-size: max(11px, calc(var(--u) * 12)); }
.wl-og { display: grid; gap: calc(var(--u) * 5); font-size: var(--fs-s); color: var(--dim); }
.wl-og b { color: var(--ink); font-weight: 650; }
.wl-link { all: unset; cursor: pointer; color: var(--ink); text-decoration: underline; text-underline-offset: 0.2em; text-decoration-color: rgba(242, 239, 232, 0.4); justify-self: start; }
.wl-link:hover { text-decoration-color: var(--orange); }
.wl-toast { position: absolute; left: var(--edge); bottom: var(--edge); display: grid; gap: calc(var(--u) * 3); padding: calc(var(--u) * 10) calc(var(--u) * 16) calc(var(--u) * 10) calc(var(--u) * 14); max-width: min(calc(var(--u) * 420), 40vw); background: rgba(9, 13, 18, 0.62); border-left: max(2px, calc(var(--u) * 3)) solid var(--gold); opacity: 0; transition: opacity 220ms ease; }
.wl-toast.on { opacity: 1; }
.wl-toast b { font-family: var(--display); font-stretch: 87.5%; font-size: max(14px, calc(var(--u) * 18)); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
.wl-toast span { font-size: var(--fs-s); color: var(--dim); }
.wl-cmp { position: absolute; left: 50%; top: calc(var(--u) * 12); width: min(34vw, calc(var(--u) * 560)); height: calc(var(--u) * 28); transform: translateX(-50%); overflow: hidden; display: none; background: linear-gradient(180deg, rgba(6, 9, 13, calc(var(--plate) * 0.85)) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.45)) 100%); -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 14%, #000 86%, transparent 100%); mask-image: linear-gradient(90deg, transparent 0%, #000 14%, #000 86%, transparent 100%); }
.wl-cmp.on { display: block; }
.wl-cmp-s { position: absolute; left: 0; top: 0; height: 100%; will-change: transform; }
.wl-cmp-s i { position: absolute; top: calc(var(--u) * 17); width: max(1px, calc(var(--u) * 1.2)); height: calc(var(--u) * 5); background: rgba(242, 239, 232, 0.7); box-shadow: 0 0 calc(var(--u) * 2) rgba(0, 0, 0, 0.6); }
.wl-cmp-s i.mj { height: calc(var(--u) * 8); top: calc(var(--u) * 16); background: var(--ink); }
.wl-cmp-s b { position: absolute; top: calc(var(--u) * 1); transform: translateX(-50%); font-family: var(--display); font-stretch: 87.5%; font-size: max(11px, calc(var(--u) * 13)); font-weight: 700; letter-spacing: 0.08em; color: var(--ink); text-shadow: 0 0 calc(var(--u) * 2) rgba(0, 0, 0, 0.7), 0 calc(var(--u) * 1) calc(var(--u) * 4) rgba(0, 0, 0, 0.5); }
.wl-cmp-s b::after { content: attr(data-n); }
.wl-cmp-s b.mn { font-size: max(10.5px, calc(var(--u) * 11)); color: rgba(242, 239, 232, 0.72); }
.wl-cmp-c { position: absolute; left: 50%; bottom: 0; width: 0; height: 0; margin-left: calc(var(--u) * -4); border-left: calc(var(--u) * 4) solid transparent; border-right: calc(var(--u) * 4) solid transparent; border-bottom: calc(var(--u) * 5) solid var(--ink); }
.wl-cmp-p { position: absolute; left: 0; top: calc(var(--u) * 14); width: calc(var(--u) * 9); height: calc(var(--u) * 9); margin: 0 0 0 calc(var(--u) * -4.5); transform-origin: 50% 50%; display: none; will-change: transform; }
.wl-cmp-p.on { display: block; }
.wl-cmp-p::after { content: ""; position: absolute; inset: 0; transform: rotate(45deg); background: var(--gold); box-shadow: 0 0 calc(var(--u) * 3) rgba(0, 0, 0, 0.7); }
.wl-cmp-p.known::after { background: rgba(242, 239, 232, 0.85); }
.wl-cmp-p.tgt::after { background: var(--orange); }
.wl-cmp-p.edge { opacity: 0.55; }
.wl-free-root .wl-cb { top: calc(var(--u) * 56); }
.wl-lift { display: none; align-items: baseline; gap: calc(var(--u) * 8); }
.wl-lift.on { display: flex; }
.wl-lift b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--u) * 17); font-weight: 650; min-width: 2.6ch; text-align: right; color: var(--mint); }
.wl-lift.sink b { color: var(--dim); }
.wl-lift i { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); min-width: 6.2em; text-align: left; }
.wl-chip { position: absolute; left: 50%; top: 35%; transform: translateX(-50%); display: grid; justify-items: center; gap: calc(var(--u) * 3); opacity: 0; transition: opacity 180ms ease; white-space: nowrap; text-align: center; }
.wl-chip.on { opacity: 1; transition: opacity 80ms ease; }
.wl-chip.tight > span { display: none; }
.wl-chip b { font-family: var(--display); font-stretch: 87.5%; font-size: max(15px, calc(var(--u) * 20)); font-weight: 700; letter-spacing: 0.16em; color: var(--gold); }
.wl-chip.tree b, .wl-chip.wall b { color: var(--gold); }
.wl-chip.tree.urgent b, .wl-chip.wall.urgent b { color: var(--red); }
.wl-chip.tree, .wl-chip.wall { animation: wl-pulse 420ms ease-in-out infinite alternate; }
html.reduce-motion .wl-chip.tree, html.reduce-motion .wl-chip.wall { animation: none; }
.wl-chip span { font-size: var(--fs-xs); font-weight: 600; color: rgba(242, 239, 232, 0.86); letter-spacing: 0.03em; }
.wl.wl-resmode .wl-chip, .wl.wl-paused .wl-chip { opacity: 0 !important; }
.wl-ffw { position: absolute; left: 50%; bottom: 22%; transform: translateX(-50%); display: flex; align-items: center; gap: calc(var(--u) * 8); font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--sky); opacity: 0; transition: opacity 250ms ease; white-space: nowrap; }
.wl-ffw.on { opacity: 1; }
.wl-ffw span { font-family: ui-sans-serif, system-ui, sans-serif; font-weight: 550; letter-spacing: 0.02em; text-transform: none; color: var(--dim); font-size: var(--fs-xs); }
.wl-door { position: absolute; left: 50%; top: 62%; transform: translateX(-50%); display: flex; align-items: center; gap: calc(var(--u) * 10); font-family: var(--display); font-stretch: 87.5%; font-size: max(18px, calc(var(--u) * 26)); font-weight: 700; letter-spacing: 0.14em; white-space: nowrap; opacity: 0; transition: opacity 200ms ease; }
.wl-door.on { opacity: 1; }
.wl-door .wl-k { font-size: 0.62em; letter-spacing: 0.02em; }
.wl.wl-resmode .wl-ffw, .wl.wl-paused .wl-ffw, .wl.wl-paused .wl-door { opacity: 0 !important; }
.wl-tc { position: absolute; left: var(--edge); bottom: 20%; display: grid; gap: calc(var(--u) * 6); padding: calc(var(--u) * 10) calc(var(--u) * 26) calc(var(--u) * 10) calc(var(--u) * 12); border-left: max(2px, calc(var(--u) * 2.5)) solid var(--sky); background: linear-gradient(90deg, rgba(6, 9, 13, calc(var(--plate) + 0.12)) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.6)) 70%, rgba(6, 9, 13, 0) 100%); opacity: 0; transition: opacity 300ms ease; font-size: var(--fs-s); font-weight: 600; white-space: nowrap; }
.wl-tc.on { opacity: 1; }
.wl-tc > span { display: flex; align-items: center; gap: calc(var(--u) * 6); }
.wl-tc .wl-lbl { color: var(--sky); }
.wl-tc em { font-style: normal; font-size: var(--fs-xs); color: var(--dim); font-weight: 550; }
.wl.wl-resmode .wl-tc, .wl.wl-paused .wl-tc { opacity: 0 !important; }
.wl-feed { position: absolute; left: var(--edge); top: 38%; display: grid; justify-items: start; gap: calc(var(--u) * 5); }
.wl-fr { display: flex; align-items: baseline; gap: calc(var(--u) * 9); padding: calc(var(--u) * 4) calc(var(--u) * 22) calc(var(--u) * 4) calc(var(--u) * 10); border-left: max(2px, calc(var(--u) * 2.5)) solid var(--sky); background: linear-gradient(90deg, rgba(6, 9, 13, calc(var(--plate) + 0.1)) 0%, rgba(6, 9, 13, calc(var(--plate) * 0.7)) 60%, rgba(6, 9, 13, 0) 100%); white-space: nowrap; will-change: transform, opacity; }
.wl-fr .t { font-family: var(--display); font-stretch: 87.5%; font-size: max(13px, calc(var(--u) * 17)); font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; }
.wl-fr b { font-family: var(--display); font-stretch: 87.5%; font-size: max(13px, calc(var(--u) * 17)); font-weight: 700; color: var(--mint); min-width: 3.4ch; }
.wl-fr i { font-size: var(--fs-xs); color: var(--dim); font-weight: 600; letter-spacing: 0.04em; }
.wl-fr.k-near, .wl-fr.k-prox, .wl-fr.k-bank { border-left-color: var(--mint); }
.wl-fr.k-pass, .wl-fr.k-poi { border-left-color: var(--gold); }
.wl-fr.k-pass b, .wl-fr.k-poi b { color: var(--gold); }
.wl-fr.k-gap { border-left-color: var(--gold); }
.wl-fr.k-gap b { color: var(--gold); }
.wl-fr.k-gapstale { border-left-color: rgba(233, 189, 82, 0.45); opacity: 0.62; }
.wl-fr.k-gapstale .t, .wl-fr.k-gapstale b { font-size: max(11.5px, calc(var(--u) * 14)); }
.wl-fr.k-gapstale b { color: rgba(233, 189, 82, 0.8); }
.wl-fr.k-miss { border-left-color: var(--red); }
.wl-fr.k-miss b { color: var(--red); }
.wl-disc { position: absolute; left: 50%; top: 20%; transform: translateX(-50%); display: grid; justify-items: center; gap: calc(var(--u) * 6); text-align: center; opacity: 0; transition: opacity 260ms ease; white-space: nowrap; }
.wl-disc.on { opacity: 1; transition: opacity 160ms ease; }
.wl-disc .k { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); font-weight: 700; letter-spacing: 0.28em; text-transform: uppercase; color: var(--mint); }
.wl-disc .n { font-family: var(--display); font-stretch: 87.5%; font-size: max(22px, calc(var(--u) * 36)); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; line-height: 1; }
.wl-disc .s { font-size: var(--fs-s); font-weight: 600; color: rgba(242, 239, 232, 0.9); letter-spacing: 0.04em; }
.wl-disc.gold .k { color: var(--gold); }
.wl-pm { position: absolute; left: 0; top: 0; width: 0; height: 0; display: none; will-change: transform; transition: opacity 200ms ease; }
.wl-pm.on { display: block; }
.wl-pm .d { position: absolute; left: calc(var(--u) * -6); top: calc(var(--u) * -6); width: calc(var(--u) * 12); height: calc(var(--u) * 12); transform: rotate(45deg); box-shadow: inset 0 0 0 max(1.5px, calc(var(--u) * 2)) var(--gold), 0 0 calc(var(--u) * 4) rgba(0, 0, 0, 0.55); }
.wl-pm .l { position: absolute; left: 0; top: calc(var(--u) * 11); transform: translateX(-50%); white-space: nowrap; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; text-align: center; }
.wl-pm .l b { display: block; color: var(--gold); }
.wl-pm.far { opacity: 0.55; }
.wl-pm.dim { opacity: 0; }
.wl-pm.er .l { transform: translateX(calc(-100% + var(--u) * 8)); text-align: right; }
.wl-pm.el .l { transform: translateX(calc(var(--u) * -8)); text-align: left; }
.wl-pm.far .l b { display: none; }
.wl-ch-row { display: grid; gap: calc(var(--u) * 5); font-size: var(--fs-s); font-weight: 600; color: var(--ink); }
.wl-ch-row .k { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.18em; color: var(--gold); text-transform: uppercase; font-weight: 700; }
.wl-ch-bar { width: min(calc(var(--u) * 220), 30vw); height: max(2px, calc(var(--u) * 3)); background: rgba(255, 255, 255, 0.18); }
.wl-ch-bar i { display: block; height: 100%; background: var(--gold); transform-origin: 0 50%; transform: scaleX(0); }
.wl-cb-name { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.24em; font-weight: 700; color: var(--mint); text-transform: uppercase; min-height: 1em; }
.wl-cb.free .wl-cb-bar { width: calc(var(--u) * 230); }
.wl-cb:not(.free) .wl-cb-name, .wl-cb:not(.free) .wl-cb-sty { display: none; }
.wl-cb-sty { position: relative; width: calc(var(--u) * 230); height: max(3px, calc(var(--u) * 4)); background: rgba(255, 255, 255, 0.16); margin-bottom: calc(var(--u) * 3); }
.wl-cb-sty i { position: absolute; inset: 0; background: linear-gradient(90deg, var(--mint), var(--gold)); transform-origin: 0 50%; transform: scaleX(0); transition: transform 200ms linear; }
.wl-cb-sty u { position: absolute; top: calc(var(--u) * -2); bottom: calc(var(--u) * -2); width: max(1px, calc(var(--u) * 1.2)); background: rgba(6, 9, 13, 0.7); }
.wl-cb.flow .wl-cb-name { color: var(--gold); }
.wl-cb-name { transition: transform 220ms var(--ease), color 220ms ease; transform-origin: 50% 100%; }
.wl-cb.rankup .wl-cb-name { color: var(--gold); transform: scale(1.35); }
html.reduce-motion .wl-cb.rankup .wl-cb-name { transform: none; }
.wl-cb.nocombo .wl-cb-top, .wl-cb.nocombo .wl-cb-bar, .wl-cb.nocombo .wl-cb-sub { display: none; }
.wl-pm.known .d { box-shadow: inset 0 0 0 max(1.5px, calc(var(--u) * 2)) rgba(242, 239, 232, 0.8), 0 0 calc(var(--u) * 4) rgba(0, 0, 0, 0.55); }
.wl-pm.known .l b { color: var(--ink); }
.wl-ch-left { font-size: var(--fs-xs); color: var(--dim); font-weight: 600; }
.wl-pilot { margin-top: calc(var(--u) * 18); display: grid; gap: calc(var(--u) * 6); max-width: min(100%, calc(var(--u) * 540)); }
.wl-sw { display: inline-flex; gap: max(2px, calc(var(--u) * 2)); margin-left: calc(var(--u) * 4); vertical-align: middle; }
.wl-sw u { display: block; width: max(8px, calc(var(--u) * 9)); height: max(13px, calc(var(--u) * 15)); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22); }
.wl-btn.done { color: var(--gold); }
.wl-pilot .ph { display: flex; align-items: baseline; gap: calc(var(--u) * 10); flex-wrap: wrap; }
.wl-pilot .rk { font-family: var(--display); font-stretch: 87.5%; font-size: max(15px, calc(var(--u) * 21)); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; transition: color 200ms ease; }
.wl-pilot .xp { margin-left: auto; font-family: var(--display); font-stretch: 87.5%; font-size: max(14px, calc(var(--u) * 17)); font-weight: 700; color: var(--mint); }
.wl-pilot .bar { position: relative; height: max(4px, calc(var(--u) * 5)); background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.wl-pilot .bar i, .wl-pilot .bar u { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); }
.wl-pilot .bar i { background: var(--mint); }
.wl-pilot .bar u { background: var(--ink); }
.wl-pilot .pn, .wl-pilot .pp { font-size: var(--fs-xs); color: var(--dim); line-height: 1.4; }
.wl-pilot .pp b { color: var(--ink); font-weight: 600; }
.wl-pilot .up { display: none; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.16em; font-weight: 700; color: rgba(11, 16, 21, 0.95); background: var(--gold); padding: calc(var(--u) * 3) calc(var(--u) * 8); }
.wl-pilot.ranked .up { display: inline-block; animation: wl-stamp 260ms cubic-bezier(.16, 1, .3, 1) both; }
.wl-pilot.ranked .rk { color: var(--gold); }
.wl-pilot .wear { display: flex; align-items: center; gap: calc(var(--u) * 8); font-size: var(--fs-s); font-weight: 600; }
.wl-pilot .wear .wl-lbl { color: var(--gold); }
html.reduce-motion .wl-pilot.ranked .up { animation: none; }
@media (max-height: 700px) { .wl-pilot .pp { display: none; } .wl-pilot { margin-top: calc(var(--u) * 10); } }
.wl-finds { display: grid; gap: calc(var(--u) * 6); }
.wl-finds .f { display: grid; grid-template-columns: calc(var(--u) * 14) 1fr auto; gap: calc(var(--u) * 7); align-items: center; font-size: var(--fs-s); font-weight: 600; }
.wl-finds .f::before { content: ""; width: calc(var(--u) * 8); height: calc(var(--u) * 8); transform: rotate(45deg); background: var(--mint); justify-self: center; }
.wl-finds .f em { font-style: normal; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.14em; color: var(--mint); text-transform: uppercase; font-weight: 700; }
${GLYPH_CSS}
@media (max-width: 1250px) {
  .wl-card { width: 56vw; left: max(16px, 3.5vw); }
  .wl-body { gap: calc(var(--u) * 22); }
  .wl-title { font-size: calc(var(--u) * 42); }
  .wl-mdl { width: calc(var(--u) * 54); height: calc(var(--u) * 54); }
}
@media (max-height: 700px) {
  .wl-head { margin-bottom: calc(var(--u) * 12); }
  .wl-r { padding: calc(var(--u) * 4) 0; }
  .wl-btns { margin-top: calc(var(--u) * 14); }
  .wl-side { gap: calc(var(--u) * 12); }
}
`;

const KIND_OF = { gate: 'gate', perfect: 'perfect', prox: 'prox', near: 'near', bank: 'bank', trick: 'trick', miss: 'miss', obj: 'obj', objective: 'obj', best: 'best', info: 'info', speed: 'info' };
const MEDAL_NAME = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
const SEASON_LABEL = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter', spring: 'Spring' };
const DEFAULT_KEYS = { wear: 'U', retry: 'R', next: 'N', replay: 'V', replayFull: 'F', menu: 'Esc', guide: 'G', solo: 'G' };
export const RESULT_KEYS = ['KeyU', 'Space', 'Enter', 'NumpadEnter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyV', 'KeyF', 'KeyR', 'KeyN', 'KeyG', 'Escape', 'Backspace'];
const ALT_MAX = 1000;
const ALT_TICKS = [[50, 0], [100, 1], [250, 0], [500, 1], [1000, 1]];
const RI = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const RES_ICONS = {
  tricks: RI('<path d="M5 15a7 7 0 1 0 2.1-8.9"/><path d="M4 4v4h4"/><path d="M12 9v3l2 2"/>'),
  prox: RI('<path d="M4 3v18"/><path d="M4 7l3 2M4 12l3 2M4 17l3 2"/><path d="M11 12h9M17 9l3 3-3 3"/>'),
  near: RI('<path d="M3 8h13l-3-3M21 16H8l3 3"/>'),
  poi: RI('<path d="M12 21s-6-5.4-6-10.5a6 6 0 1 1 12 0C18 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/>'),
  chal: RI('<path d="M5 21V4"/><path d="M5 4h11l-2 3.5 2 3.5H5"/>'),
  gap: RI('<path d="M6 3v18M18 3v18"/><path d="M3 12h15M15 9l3 3-3 3"/>'),
  route: RI('<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6" stroke-dasharray="2.4 2.6"/>'),
  speed: RI('<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4.5-5"/><path d="M7 17h-1M18 17h-1"/>'),
  combo: RI('<path d="M7 7l10 10M17 7L7 17"/><circle cx="12" cy="12" r="9.5" opacity="0.45"/>'),
  flow: RI('<path d="M3 9c3-3 6 3 9 0s6 3 9 0"/><path d="M3 15c3-3 6 3 9 0s6 3 9 0"/>'),
  land: RI('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/>'),
  gates: RI('<circle cx="12" cy="12" r="8"/><path d="M2 12h4M18 12h4"/>'),
  miss: RI('<circle cx="12" cy="12" r="8"/><path d="M9 9l6 6M15 9l-6 6"/>'),
  crash: RI('<path d="M12 3l2 5 5-2-2 5 4 2-5 2 1 5-5-3-3 4-1-5-5-1 4-3-3-4 5 1z"/>'),
  obj: RI('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9"/>'),
  best: RI('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5a3 3 0 0 0 3.5 3.5M16 6h3.5a3 3 0 0 1-3.5 3.5"/><path d="M12 13v4M8.5 20h7"/>'),
  style: RI('<path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/>'),
  clock: RI('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/>'),
  suit: RI('<path d="M12 4l9 7-3 1-6-3-6 3-3-1z"/><path d="M9 10.5V20h6v-9.5"/>'),
  rank: RI('<path d="M6 14l6-4 6 4M6 19l6-4 6 4M6 9l6-4 6 4"/>'),
  cow: RI('<path d="M4 7c1.5 0 3-.6 4-2M20 7c-1.5 0-3-.6-4-2"/><path d="M7.5 8.5C7.5 6.5 9.5 5 12 5s4.5 1.5 4.5 3.5c0 2-1 3.2-1 5.2v2.3a3.5 3.5 0 0 1-7 0v-2.3c0-2-1-3.2-1-5.2z"/><path d="M10.2 16.2h.01M13.8 16.2h.01"/><path d="M12 19.5v2"/>')
};
const RES_KEY_OF = { tricks: 'tricks', proximity: 'prox', places: 'poi', 'new places': 'poi', challenges: 'chal', landing: 'land', gaps: 'gap', route: 'route', speed: 'speed', 'combo bonus': 'combo', flow: 'flow', gates: 'gates', 'missed gates': 'miss', goals: 'obj', 'close passes': 'near', 'near misses': 'near', crash: 'crash' };
const MEDAL_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.5"/><circle cx="32" cy="32" r="22.5" fill="currentColor"/><path d="M32 19.5l3.7 7.6 8.3 1.1-6.1 5.8 1.5 8.3-7.4-4-7.4 4 1.5-8.3-6.1-5.8 8.3-1.1z" fill="rgba(11,16,21,0.42)"/></svg>';
const LAND_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.45"/><circle cx="32" cy="32" r="15" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.8"/><circle cx="32" cy="32" r="4.5" fill="currentColor"/></svg>';
const CRASH_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.6"/><path d="M22 22l20 20M42 22L22 42" stroke="currentColor" stroke-width="3.5" stroke-linecap="square"/></svg>';

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

function fmt(n) {
  n = Math.round(n || 0);
  return Math.abs(n) >= 1000 ? n.toLocaleString('en-US') : String(n);
}

function fmtTime(t) {
  if (!(t >= 0)) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

function fmtPar(s) {
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return m + ':' + (r < 10 ? '0' : '') + r;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

const OUTCOME_TEXT = { bronze: 'Land under canopy', silver: 'All rings, then land inside the target ring', gold: 'All rings, a soft landing inside the ring' };
const SUIT_NAMES = { firn: 'Firn', gentian: 'Gentian', alpenglow: 'Alpenglow', summit: 'Summit', ember: 'Ember', schwarzmoench: 'Schwarzmönch', jungfrau: 'Jungfrau', larch: 'Larch', lutschine: 'Lütschine', contour: 'Contour', woodland: 'Woodland', alpine: 'Alpine Snow', hex: 'Black Hex', glacier: 'Glacier' };
function suitInfo(id) {
  try { const f = window.__wingsuit && window.__wingsuit.front; return f && f.suitInfo ? f.suitInfo(id) : null; } catch (_) { return null; }
}
function suitName(id) { const i = suitInfo(id); return (i && i.name) || SUIT_NAMES[id] || String(id || '').replace(/^./, (c) => c.toUpperCase()); }
function swatch(id) {
  const i = suitInfo(id);
  const cs = i && Array.isArray(i.colors) ? i.colors.slice(0, 3).filter((c) => /^#[0-9a-f]{3,8}$|^rgb/i.test(String(c))) : [];
  return cs.length ? '<span class="wl-sw">' + cs.map((c) => '<u style="background:' + esc(c) + '"></u>').join('') + '</span>' : '';
}

function altFrac(agl) {
  return Math.sqrt(Math.max(0, Math.min(ALT_MAX, agl)) / ALT_MAX);
}

export function createHud(root) {
  root = root || document.getElementById('hud') || document.body;
  if (!document.getElementById('wl-hud-style')) {
    const st = document.createElement('style');
    st.id = 'wl-hud-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  root.classList.add('wl-hud');
  const wrap = el('div', 'wl', root);

  const tl = el('div', 'wl-tl sh wl-plate pl-tl', wrap);
  const tlName = el('div', 'wl-name', tl);
  const tlObjs = el('div', 'wl-objs-live', tl);
  tlObjs.style.display = 'grid';
  tlObjs.style.gap = 'calc(var(--u) * 5)';

  const alt = el('div', 'wl-alt', wrap);
  el('div', 'wl-alt-tape', alt);
  el('div', 'wl-alt-red', alt);
  for (const [m, major] of ALT_TICKS) {
    const t = el('div', 'wl-alt-t' + (major ? ' major' : ''), alt);
    t.style.bottom = (altFrac(m) * 100).toFixed(2) + '%';
  }
  const altMk = el('div', 'wl-alt-mk', alt);

  const rd = el('div', 'wl-rd sh wl-plate pl-r', wrap);
  const spd = el('div', 'wl-big', rd, '<b>0</b><span class="wl-lbl">km/h</span>');
  const cAlt = el('div', 'wl-big alt', rd, '<b>0</b><span class="wl-lbl">m agl</span>');
  const gl = el('div', 'wl-gl', rd, '<span class="wl-lbl">glide</span><b>–</b><i class="wl-need"></i>');
  const glVal = gl.querySelector('b');
  const needEl = gl.querySelector('.wl-need');
  const tdEl = el('div', 'wl-td', rd);
  const liftEl = el('div', 'wl-lift', rd, '<span class="wl-lbl">lift</span><b></b><i></i>');
  const liftB = liftEl.querySelector('b');
  const liftI = liftEl.querySelector('i');
  const wing = el('div', 'wl-wing', rd, '<span class="wl-lbl wl-st"></span><span class="wl-lbl">wing</span><div class="wl-track"><div class="wl-fill"></div><div class="wl-tick"></div></div>');
  const wingFill = wing.querySelector('.wl-fill');
  const wingTxt = wing.querySelector('.wl-st');

  const sc = el('div', 'wl-sc sh wl-plate pl-tr', wrap);
  const pts = el('div', 'wl-pts', sc, '<b>0</b>');
  const meta = el('div', 'wl-meta', sc);
  const gdEl = el('div', 'wl-gd', sc);
  const pips = el('div', 'wl-pips', sc);

  const cb = el('div', 'wl-cb sh wl-plate pl-s', wrap);
  cb.innerHTML = '<div class="wl-cb-name"></div><div class="wl-cb-sty"><i></i><u style="left:20%"></u><u style="left:40%"></u><u style="left:60%"></u><u style="left:80%"></u></div><div class="wl-cb-top"><span class="wl-cb-x">x1</span><span class="wl-cb-p">+0</span></div><div class="wl-cb-bar"><div class="wl-cb-fill"></div></div><div class="wl-cb-sub">proximity</div>';
  const cbName = cb.querySelector('.wl-cb-name');
  const cbStyle = cb.querySelector('.wl-cb-sty i');
  const cbX = cb.querySelector('.wl-cb-x');
  const cbP = cb.querySelector('.wl-cb-p');
  const cbFill = cb.querySelector('.wl-cb-fill');
  const cbSub = cb.querySelector('.wl-cb-sub');

  const tk = el('div', 'wl-tk sh wl-plate pl-s', wrap);
  const loc = el('div', 'wl-loc sh wl-plate pl-l', wrap, '<span class="k"></span><b></b><i></i><span class="s"></span>');
  const locKick = loc.querySelector('.k');
  const locName = loc.querySelector('b');
  const locSub = loc.querySelector('.s');
  let objChangedAt = -1e9;
  const pops = el('div', 'wl-pops sh', wrap);
  const hint = el('div', 'wl-hint sh wl-plate', wrap);
  const cueEl = el('div', 'wl-cue sh wl-plate', wrap);
  const warnEl = el('div', 'wl-cue wl-warn sh wl-plate', wrap);
  const coach = el('div', 'wl-coach sh wl-plate', wrap, '<div class="n"></div><div class="t"></div><div class="p"><i></i></div><div class="note"></div>');
  const coachN = coach.querySelector('.n');
  const coachT = coach.querySelector('.t');
  const coachP = coach.querySelector('.p');
  const coachPi = coachP.firstChild;
  const coachNote = coach.querySelector('.note');

  const cmp = el('div', 'wl-cmp', wrap);
  const cmpS = el('div', 'wl-cmp-s', cmp);
  el('i', 'wl-cmp-c', cmp);
  const cmpP = [0, 1, 2, 3, 4, 5].map(() => el('div', 'wl-cmp-p', cmp));
  const CMP_NAMES = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  let cmpW = 0, cmpPpd = 1, cmpOn = false, cmpX = null;
  function buildCompass() {
    const r = cmp.getBoundingClientRect();
    const w = r.width || Math.min(W * 0.34, 560 * U);
    if (Math.abs(w - cmpW) < 1 && cmpS.firstChild) return;
    cmpW = w;
    cmpPpd = w / 150;
    let h = '';
    for (let d = 0; d <= 900; d += 15) {
      const a = d % 360;
      const x = (d * cmpPpd).toFixed(1);
      const nm = CMP_NAMES[a];
      h += '<i class="' + (a % 45 === 0 ? 'mj' : '') + '" style="left:' + x + 'px"></i>';
      if (nm) h += '<b class="' + (nm.length > 1 ? 'mn' : '') + '" data-n="' + nm + '" style="left:' + x + 'px"></b>';
    }
    cmpS.innerHTML = h;
    cmpX = null;
  }
  window.addEventListener('resize', () => { cmpW = 0; });
  function wrapPi(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function updateCompass(ctx, f, ff) {
    const on = !!(ff && !cine && !extCard && (f.mode === 'wingsuit' || f.mode === 'canopy') && ctx.screen === 'play');
    if (on !== cmpOn) { cmpOn = on; cls(cmp, 'on', on); root.classList.toggle('wl-free-root', on); keepDirty = true; if (on) buildCompass(); }
    if (!on) return;
    if (!cmpW) buildCompass();
    const hd = ((-(f.heading || 0) * 180 / Math.PI) % 360 + 360) % 360;
    const x = -((hd + 360) * cmpPpd - cmpW / 2);
    const q = Math.round(x * 2) / 2;
    if (q !== cmpX) { cmpX = q; tf(cmpS, 'translate3d(' + q.toFixed(1) + 'px,0,0)'); }
    const list = ffVal(ff, 'markers');
    const pts = [];
    if (Array.isArray(list)) for (const p of list) if (p && Number.isFinite(p.x)) pts.push([p, p.state === 'known' || p.state === 'done' ? 'known' : '']);
    const ch = ffVal(ff, 'challenge');
    if (ch && ch.target && Number.isFinite(ch.target.x)) pts.push([ch.target, 'tgt']);
    else if (landSpot && (f.mode === 'canopy' || deployCued)) pts.push([landSpot, 'tgt']);
    const half = cmpW / 2;
    for (let k = 0; k < cmpP.length; k++) {
      const m = cmpP[k];
      const e = pts[k];
      if (!e) { cls(m, 'on', false); continue; }
      const p = e[0];
      const b = wrapPi(Math.atan2(-(p.x - f.pos.x), -(p.z - f.pos.z)) - (f.heading || 0));
      let px = -b * 180 / Math.PI * cmpPpd;
      const edge = Math.abs(px) > half - 6 * U;
      if (edge) px = Math.sign(px) * (half - 6 * U);
      cls(m, 'on', true);
      cls(m, 'known', e[1] === 'known');
      cls(m, 'tgt', e[1] === 'tgt');
      cls(m, 'edge', edge);
      tf(m, 'translate3d(' + (half + px).toFixed(1) + 'px,0,0)');
    }
  }
  const chipEl = el('div', 'wl-chip sh wl-plate pl-s', wrap, '<b></b><span></span>');
  let chipTimer = 0;
  let treeWarnUntil = 0;
  let treeEta = 9;
  let treeOn = false;
  let wallWarnUntil = 0;
  let wallAway = '';
  let wallEta = 9;
  let warnChip = '';
  function wallHtml(away) {
    const k = away === 'left' ? 'steerL' : 'steerR';
    return '<b>WALL · TURN ' + away.toUpperCase() + '</b><span>' + glyph(k) + ' steer away from the rock</span>';
  }
  function updateTreeChip(run, f, ff) {
    const now = performance.now();
    let tw = null;
    try { tw = freeNow || (run && run.treeWarn) ? run && run.treeWarn : null; } catch (_) { tw = null; }
    if (tw && Number.isFinite(tw.eta)) { treeEta = tw.eta; treeWarnUntil = now + 250; }
    let ww = null;
    try { ww = ff ? ff.wallWarn : null; } catch (_) { ww = null; }
    if (ww && (ww.away === 'left' || ww.away === 'right')) { wallAway = ww.away; wallEta = Number.isFinite(ww.contact) ? ww.contact : 2; wallWarnUntil = now + 250; }
    const live = f.mode === 'wingsuit' && !cine && !(f.drop && f.drop.door);
    const tOn = live && now < treeWarnUntil;
    const wOn = live && !!wallAway && now < wallWarnUntil;
    const kind = wOn && (!tOn || wallEta <= treeEta) ? 'wall' : tOn ? 'tree' : '';
    const ik = kind === 'wall' ? 'wall:' + wallAway + ':' + (document.documentElement.dataset.input || 'kb') : kind;
    if (kind) {
      if (warnChip !== ik) {
        if (chipTimer) { clearTimeout(chipTimer); chipTimer = 0; }
        putHtml(chipEl, kind === 'wall' ? wallHtml(wallAway) : '<b>TREES · PULL UP</b><span>' + glyph('pull') + ' climb over the treetops</span>');
        cls(chipEl, 'tree', kind === 'tree');
        cls(chipEl, 'wall', kind === 'wall');
      }
      cls(chipEl, 'urgent', kind === 'wall' ? wallEta < 1.5 : treeEta < 1);
      cls(chipEl, 'on', !warnEl.__c_on);
    } else if (warnChip) { cls(chipEl, 'on', false); cls(chipEl, 'tree', false); cls(chipEl, 'wall', false); cls(chipEl, 'urgent', false); putHtml(chipEl, '<b></b><span></span>'); }
    if (warnChip !== ik) keepDirty = true;
    warnChip = ik;
    treeOn = !!kind;
    if (!wOn && now >= wallWarnUntil) wallAway = '';
    cls(chipEl, 'tight', !!cueEl.__c_on);
  }
  function showChip(title, sub, ms) {
    if (treeOn) return;
    if (!chipEl.firstChild || chipEl.firstChild.tagName !== 'B') putHtml(chipEl, '<b></b><span></span>');
    put(chipEl.firstChild, title);
    put(chipEl.lastChild, sub || '');
    cls(chipEl, 'on', true);
    if (chipTimer) clearTimeout(chipTimer);
    chipTimer = setTimeout(() => { chipTimer = 0; cls(chipEl, 'on', false); keepDirty = true; }, ms || 1300);
    keepDirty = true;
  }
  const ffwEl = el('div', 'wl-ffw sh wl-plate pl-s', wrap);
  const doorEl = el('div', 'wl-door sh wl-plate', wrap);
  let wasDoor = false;
  let doorKey = '';
  const tcard = el('div', 'wl-tc sh', wrap);
  let tcardKey = '';
  function tcardHtml() {
    const r = (g, t) => '<span>' + g + esc(t) + '</span>';
    return '<span class="wl-lbl">Tricks</span>' + r(glyph('roll'), 'barrel roll') + r(glyph('flipF') + ' ' + glyph('flipB'), 'tap: front · back flip') + r(glyph('spin'), 'flat spin') + '<em>Roll while banked hard for a carve roll. Chain them for named combos.</em>';
  }
  let tcardShown = '';
  function updateTcard(f) {
    const t = f.time || 0;
    const rk = tip.runKey;
    let want = false;
    if (freeNow && f.mode === 'wingsuit' && !cine && t >= 8 && t < 18) {
      if (tcardShown === rk) want = true;
      else if ((tipsGet().tcard || 0) < 3) { tcardShown = rk; tipsBump('tcard'); want = true; }
    }
    if (want) {
      const k = document.documentElement.dataset.input || 'kb';
      if (k !== tcardKey) { tcardKey = k; putHtml(tcard, tcardHtml()); }
    }
    if (!!tcard.__c_on !== want) keepDirty = true;
    cls(tcard, 'on', want);
  }
  const feed = el('div', 'wl-feed sh', wrap);
  const disc = el('div', 'wl-disc sh wl-plate', wrap, '<span class="k"></span><b class="n"></b><span class="s"></span>');
  const discK = disc.querySelector('.k');
  const discN = disc.querySelector('.n');
  const discS = disc.querySelector('.s');
  const pms = [0, 1, 2, 3].map(() => { const m = el('div', 'wl-pm sh', wrap, '<i class="d"></i><span class="l"><b></b><span></span></span>'); m.__b = m.querySelector('.l b'); m.__s = m.querySelector('.l span'); return m; });
  const mk = el('div', 'wl-mk sh', wrap);
  const corners = ['a', 'b', 'c', 'd'].map((k) => el('div', 'wl-c ' + k, mk));
  const mkArrow = el('div', 'wl-mk-a', mk);
  const mkLabel = el('div', 'wl-mk-l', mk);

  const res = el('div', 'wl-res', wrap);
  const toastEl = el('div', 'wl-toast', wrap);
  let toastTimer = 0;
  const toastQueue = [];
  function toast(a) {
    if (!a) return;
    toastQueue.push(a);
    if (!toastTimer && res.classList.contains('on')) nextToast();
  }
  function dropToasts() {
    toastQueue.length = 0;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = 0;
    toastEl.classList.remove('on');
  }
  function nextToast() {
    const a = res.classList.contains('on') ? toastQueue.shift() : null;
    if (!a) { toastTimer = 0; return; }
    toastEl.innerHTML = '<span class="wl-lbl">Achievement</span><b>' + esc(a.title || '') + '</b>' + (a.description ? '<span>' + esc(modern(a.description)) + '</span>' : '');
    toastEl.classList.add('on');
    toastTimer = setTimeout(() => { toastEl.classList.remove('on'); toastTimer = setTimeout(nextToast, 320); }, 3000);
  }
  let audioRef = null;
  let longSince = 0;
  let ghostRef = null;
  function sfx(name, data) { if (audioRef && typeof audioRef.event === 'function') { try { audioRef.event(name, data); } catch (_) {} } }
  let og = null;
  let ogName = null;
  let ogBoard = null;
  let ogTime = null;
  let resLineId = null;
  function paintOg() {
    const box = res.querySelector('.wl-og');
    if (!box) return;
    const bits = [];
    const b = ogBoard && ogBoard.lineId === resLineId ? ogBoard : null;
    const tb = ogTime && ogTime.lineId === resLineId && ogTime.ok && ogTime.rank ? ogTime : null;
    if (b && b.ok) bits.push(b.rank ? '<span>Rank <b>#' + esc(b.rank) + '</b> on OpenGame' + (tb ? ' · time rank <b>#' + esc(tb.rank) + '</b>' : '') + (ogName ? ' · ' + esc(ogName) : '') + '</span>' : '<span>Score saved' + (ogName ? ' · ' + esc(ogName) : '') + '</span>');
    else if (ogName) bits.push('<span>Flying as <b>' + esc(ogName) + '</b></span>');
    let canSign = false;
    try { canSign = !!(og && og.canSignIn); } catch (_) { canSign = false; }
    if (canSign) bits.push('<button type="button" class="wl-link" data-og="signin">Sign in to post scores</button>');
    box.innerHTML = bits.length ? '<span class="wl-lbl">OpenGame</span>' + bits.join('') : '';
    box.style.display = bits.length ? '' : 'none';
  }
  res.addEventListener('click', (e) => {
    const t = e.target.closest('[data-og="signin"]');
    if (t && og && typeof og.signIn === 'function') { try { og.signIn(); } catch (_) {} }
  });
  function attachOg(o) {
    og = o || null;
    if (!og) return;
    try { if (og.onPlayer) og.onPlayer((p) => { ogName = p && p.name ? String(p.name) : null; paintOg(); }); } catch (_) {}
    try { if (og.onBoard) og.onBoard((b) => { if (b && b.metric === 'time') ogTime = b; else ogBoard = b || null; paintOg(); }); } catch (_) {}
    try { if (og.onAchievement) og.onAchievement((a) => toast(a)); } catch (_) {}
  }

  const cache = new Map();
  function put(node, text) {
    if (cache.get(node) === text) return;
    cache.set(node, text);
    node.textContent = text;
  }
  function putHtml(node, html) {
    if (cache.get(node) === html) return;
    cache.set(node, html);
    node.innerHTML = html;
  }
  function cls(node, name, on) {
    const sk = '__c_' + name;
    const want = !!on;
    if (node[sk] === want) return;
    node[sk] = want;
    node.classList.toggle(name, want);
  }
  function tf(node, value) {
    if (node.__tf === value) return;
    node.__tf = value;
    node.style.transform = value;
  }
  function disp(node, value) {
    if (node.__dp === value) return;
    node.__dp = value;
    node.style.display = value;
  }
  function op(node, value) {
    if (node.__op === value) return;
    node.__op = value;
    node.style.opacity = value;
  }

  let W = window.innerWidth, H = window.innerHeight, U = 1, altH = 1;
  function measure() {
    W = window.innerWidth;
    H = window.innerHeight;
    U = Math.min(1.7, Math.max(0.8, Math.min(W / 1600, H / 900)));
    altH = Math.max(1, H * 0.46);
  }
  measure();
  window.addEventListener('resize', measure);

  const msgEl = root.querySelector('#msg');
  const keep = [];
  let keepClock = 0;
  let keepDirty = true;
  window.addEventListener('resize', () => { keepDirty = true; });
  function boxOf(node, pad, out) {
    const r = node.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    if (!out) out = { l: 0, t: 0, r: 0, b: 0 };
    out.l = r.left - pad; out.t = r.top - pad; out.r = r.right + pad; out.b = r.bottom + pad;
    return out;
  }
  function refreshKeep() {
    keep.length = 0;
    keepDirty = false;
    keepClock = 0.2;
    if (!visible || res.classList.contains('on')) return;
    const pad = 8 * U;
    const add = (node) => { const b = boxOf(node, pad); if (b) { b.node = node; keep.push(b); } };
    add(rd);
    add(alt);
    add(sc);
    if (!tl.__c_quiet) add(tl);
    if (cb.__c_on) add(cb);
    if (cmpOn) add(cmp);
    if (loc.__c_on) add(loc);
    if (tk.__c_on) add(tk);
    if (hint.__c_on) add(hint);
    if (tcard.__c_on) add(tcard);
    if (msgEl && msgEl.textContent.trim()) add(msgEl);
    if (toastEl.classList.contains('on')) add(toastEl);
    if (coach.__c_on) add(coach);
    if (cueEl.__c_on) add(cueEl);
    if (warnEl.__c_on) add(warnEl);
    let u = null;
    for (const p of live) {
      const b = boxOf(p.node.firstChild, pad);
      if (!b) continue;
      if (!u) u = b; else { u.l = Math.min(u.l, b.l); u.t = Math.min(u.t, b.t); u.r = Math.max(u.r, b.r); u.b = Math.max(u.b, b.b); }
    }
    if (u) { u.pop = true; keep.push(u); }
  }
  function hits(l, t, r, b) {
    for (const k of keep) if (r > k.l && l < k.r && b > k.t && t < k.b) return k;
    return null;
  }
  const avoidOut = { x: 0, y: 0 };
  function avoid(px, py, hw, hh) {
    const m = 14 * U;
    for (let iter = 0; iter < 4; iter++) {
      const k = hits(px - hw, py - hh, px + hw, py + hh);
      if (!k) break;
      let best = null, bd = Infinity;
      const cands = [[px, k.t - hh], [px, k.b + hh], [k.l - hw, py], [k.r + hw, py]];
      for (const c of cands) {
        const cx = Math.min(W - hw - m, Math.max(hw + m, c[0])), cy = Math.min(H - hh - m, Math.max(hh + m, c[1]));
        if (hits(cx - hw, cy - hh, cx + hw, cy + hh) === k) continue;
        const d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
        if (d < bd) { bd = d; best = [cx, cy]; }
      }
      if (!best) break;
      px = best[0]; py = best[1];
    }
    avoidOut.x = px; avoidOut.y = py;
    return avoidOut;
  }

  const live = [];
  const MAX_POPS = 3;
  function layoutPops() {
    const slot = 50 * U;
    live.forEach((p, i) => { p.node.style.transform = 'translateY(' + (i * slot).toFixed(1) + 'px)'; });
  }
  function dropPop(entry) {
    const i = live.indexOf(entry);
    if (i >= 0) live.splice(i, 1);
    if (entry.anim) { entry.anim.onfinish = null; entry.anim.cancel(); }
    entry.node.remove();
  }
  function popup(text, kind, sub, opts) {
    const now = performance.now();
    const k = KIND_OF[kind] || 'info';
    if (text === 'FLARE' && sub === 'hold S') sub = 'hold ' + glyph('flare');
    for (const p of live) {
      if (p.text === text && now - p.at < 450) {
        if (sub != null) { p.s.innerHTML = sub; p.s.style.display = ''; }
        p.at = now;
        return p.node;
      }
    }
    while (live.length >= MAX_POPS) dropPop(live[live.length - 1]);
    const node = el('div', 'wl-pop k-' + k);
    const inner = el('div', 'in wl-plate pl-s', node);
    const t = el('div', 't', inner);
    t.textContent = text;
    const s = el('div', 's', inner);
    if (sub != null && sub !== '') s.innerHTML = sub; else s.style.display = 'none';
    const dur = (opts && opts.dur) || (k === 'obj' ? 2000 : 1100);
    const entry = { text, node, s, at: now, anim: null };
    node.style.transition = 'none';
    node.style.transform = 'translateY(0px)';
    pops.insertBefore(node, pops.firstChild);
    live.unshift(entry);
    requestAnimationFrame(() => { node.style.transition = ''; });
    layoutPops();
    keepDirty = true;
    const du = 4 * U;
    if (inner.animate) {
      entry.anim = inner.animate([
        { opacity: 0, transform: 'translate(-50%,' + du + 'px)' },
        { opacity: 1, transform: 'translate(-50%,0)', offset: 120 / dur },
        { opacity: 1, transform: 'translate(-50%,0)', offset: 1 - 240 / dur },
        { opacity: 0, transform: 'translate(-50%,' + (-du) + 'px)' }
      ], { duration: dur, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
      entry.anim.onfinish = () => dropPop(entry);
    } else {
      setTimeout(() => dropPop(entry), dur);
    }
    return node;
  }

  function clearPopups() {
    while (live.length) dropPop(live[0]);
  }

  let hintKind = '';
  let hintUntil = 0;
  function hintHtml(kind) {
    const it = (g, t) => '<span>' + g + esc(t) + '</span>';
    if (kind === 'fly') return it(hold('open'), 'wings open') + it(hold('fold'), 'tuck') + it(glyph('roll'), 'roll') + it(glyph('canopy'), 'canopy');
    if (kind === 'canopy') return it(glyph('steer'), 'steer · hold to spiral down') + it(glyph('dive'), 'risers · dive') + it(glyph('flare'), 'hold when FLARE shows');
    if (kind === 'reach') return '<span>Target out of reach: land anywhere clear</span>' + it(glyph('dive'), 'comes down faster');
    return '';
  }
  function showHint(kind, secs) {
    hintKind = kind;
    hintUntil = performance.now() + secs * 1000;
    putHtml(hint, hintHtml(kind));
    cls(hint, 'on', true);
    keepDirty = true;
  }
  onDevice(() => { if (hintKind) putHtml(hint, hintHtml(hintKind)); });

  function splitHtml(split) {
    if (split == null || !Number.isFinite(split)) return '';
    const s = Math.abs(split) < 0.05 ? '±0.0' : (split < 0 ? '−' : '+') + Math.abs(split).toFixed(1);
    return ' · <span class="' + (split <= 0 ? 'fast' : 'slow') + '">' + s + ' s</span>';
  }

  let ffAttached = null;
  let landSpot = null;
  let doorSeen = false;
  let landGate = null;
  let freeNow = false;
  let runRef = null;
  function ffOf(ctx) {
    if (ffAttached) return ffAttached;
    try { if (runRef && runRef.freeflight) return runRef.freeflight; } catch (_) {}
    const c = ctx && (ctx.freeflight || ctx.ff);
    if (c) return c;
    try { const w = window.__wingsuit; return (w && w.freeflight) || null; } catch (_) { return null; }
  }
  function ffVal(o, k) {
    if (!o) return null;
    let v = null;
    try { v = o[k]; if (typeof v === 'function') v = v.call(o); } catch (_) { v = null; }
    return v == null ? null : v;
  }
  const feedRows = [];
  const FEED_MAX = 5;
  const FEED_LIFE = 2600;
  function dropFeed(r) {
    const i = feedRows.indexOf(r);
    if (i >= 0) feedRows.splice(i, 1);
    if (r.timer) clearTimeout(r.timer);
    if (r.anim) { r.anim.onfinish = null; r.anim.cancel(); }
    r.node.remove();
  }
  function feedOut(r) {
    r.timer = 0;
    if (r.node.animate) {
      r.anim = r.node.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + (-10 * U) + 'px)' }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
      r.anim.onfinish = () => dropFeed(r);
    } else dropFeed(r);
  }
  function feedPush(text, kind, pts, sub) {
    const now = performance.now();
    pts = Math.round(pts || 0);
    for (const r of feedRows) {
      if (r.text === text && now - r.at < 1200) {
        r.n++;
        r.pts += pts;
        r.b.textContent = r.pts ? (r.pts < 0 ? '−' + fmt(-r.pts) : '+' + fmt(r.pts)) : '';
        r.i.textContent = (r.n > 1 ? '×' + r.n : '') + (sub ? (r.n > 1 ? ' · ' : '') + sub : '');
        r.at = now;
        if (r.anim) { r.anim.onfinish = null; r.anim.cancel(); r.anim = null; }
        if (r.timer) clearTimeout(r.timer);
        r.timer = setTimeout(() => feedOut(r), FEED_LIFE);
        return;
      }
    }
    while (feedRows.length >= FEED_MAX) dropFeed(feedRows[feedRows.length - 1]);
    const node = el('div', 'wl-fr k-' + kind);
    const b = el('b', '', node);
    const t = el('span', 't', node);
    const i = el('i', '', node);
    b.textContent = pts ? (pts < 0 ? '−' + fmt(-pts) : '+' + fmt(pts)) : '';
    t.textContent = text;
    i.textContent = sub || '';
    feed.insertBefore(node, feed.firstChild);
    const r = { text, node, b, i, n: 1, pts, at: now, timer: 0, anim: null };
    feedRows.unshift(r);
    if (node.animate) node.animate([{ opacity: 0, transform: 'translateX(' + (-10 * U) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.16,1,.3,1)' });
    r.timer = setTimeout(() => feedOut(r), FEED_LIFE);
    keepDirty = true;
  }
  function clearFeed() {
    while (feedRows.length) dropFeed(feedRows[0]);
  }
  let discTimer = 0;
  function showDisc(kick, name, sub, gold) {
    put(discK, kick || '');
    put(discN, name || '');
    putHtml(discS, sub || '');
    cls(disc, 'gold', !!gold);
    cls(disc, 'on', true);
    if (discTimer) clearTimeout(discTimer);
    discTimer = setTimeout(() => { discTimer = 0; cls(disc, 'on', false); keepDirty = true; }, 3000);
    keepDirty = true;
  }
  function hideDisc() {
    if (discTimer) clearTimeout(discTimer);
    discTimer = 0;
    cls(disc, 'on', false);
  }
  let rankTimer = 0;
  function rankUp() {
    cls(cb, 'rankup', true);
    if (rankTimer) clearTimeout(rankTimer);
    rankTimer = setTimeout(() => { rankTimer = 0; cls(cb, 'rankup', false); }, 1400);
    sfx('styleRank', {});
  }
  function onFreeEvent(e) {
    const ty = e.type;
    if (ty === 'poi-discover') {
      if (e.fresh) { showDisc('New place', e.name || '', esc(e.text || '') + (e.pts ? ' · +' + fmt(e.pts) : ''), false); sfx('discover', { id: e.id || '', kind: e.kind || '' }); }
      return true;
    }
    if (ty === 'poi') {
      feedPush(String(e.name || 'PLACE'), 'poi', e.pts, e.first ? 'first time' : '');
      if (e.first) showDisc('First time', e.name || '', esc(e.how || e.text || '') + (e.pts ? ' · +' + fmt(e.pts) : ''), true);
      return true;
    }
    if (ty === 'flow') {
      if (e.on) feedPush('FLOW', 'pass', 0, 'points x' + (e.mult || 2) + ' · ' + Math.round(e.secs || 0) + ' s');
      else if (e.lost) feedPush('FLOW LOST', 'miss', 0, '');
      return true;
    }
    if (ty === 'gap') {
      const nm = String(e.name || 'GAP');
      if (e.fresh === false) { feedPush(nm, 'gapstale', e.pts, 'again'); return true; }
      feedPush(nm, 'gap', e.pts, '');
      let seenKinds = {};
      try { seenKinds = JSON.parse(localStorage.getItem('wl.gapKinds') || '{}') || {}; } catch (_) { seenKinds = {}; }
      const k = String(e.kind || nm);
      if (!seenKinds[k]) {
        seenKinds[k] = 1;
        try { localStorage.setItem('wl.gapKinds', JSON.stringify(seenKinds)); } catch (_) {}
        showDisc('New gap', nm, e.pts ? '+' + fmt(e.pts) : '', true);
      }
      sfx('gap', { kind: k, fresh: e.fresh !== false });
      return true;
    }
    if (ty === 'tree-warn') { treeWarnUntil = performance.now() + 900; treeEta = Number.isFinite(e.eta) ? e.eta : 1.5; return true; }
    if (ty === 'wall-warn') { if (e.away === 'left' || e.away === 'right') { wallAway = e.away; wallEta = 2; wallWarnUntil = performance.now() + 900; } return true; }
    if (ty === 'landing-gate') {
      if (e.state === 'on' && Number.isFinite(e.x)) landGate = { x: e.x, y: e.y, z: e.z, r: e.r || 6 };
      else if (e.state === 'passed') { landGate = null; feedPush('LANDING GATE', 'pass', e.pts || 0, 'land it for the bonus'); }
      else if (e.state === 'missed') { landGate = null; feedPush('LANDING GATE MISSED', 'miss', 0, e.by ? e.by + ' m off' : ''); }
      return true;
    }
    if (ty === 'suit-landing' && e.pts != null) { showDisc('Suit landing', e.quality === 'soft' ? 'soft · no canopy' : e.quality === 'ok' ? 'clean · no canopy' : 'no canopy', '+' + fmt(e.pts) + (e.speed ? ' · ' + e.speed + ' km/h' : ''), true); return true; }
    if (ty === 'swoop-landing') { showDisc('Swoop landing', e.metres ? e.metres + ' m planed' : '', (e.pts ? '+' + fmt(e.pts) : '') + (e.speed ? ' · ' + e.speed + ' km/h' : ''), true); return true; }
    if (ty === 'landing-zone') { if (Number.isFinite(e.x) && Number.isFinite(e.z)) landSpot = { x: e.x, y: e.y, z: e.z, r: e.r || 30 }; return true; }
    if (ty === 'landing-spot') { if (Number.isFinite(e.x) && Number.isFinite(e.z)) landSpot = { x: e.x, y: e.y, z: e.z, r: e.r || 25 }; return true; }
    if (ty === 'style-rank') { rankUp(); return true; }
    if (ty === 'challenge') {
      if (e.state === 'done') { showDisc('Challenge complete', e.text || '', e.pts ? '+' + fmt(e.pts) : '', true); sfx('challenge', { ok: true }); }
      else if (e.state === 'failed') feedPush('CHALLENGE MISSED', 'miss', 0, '');
      else if (e.state === 'on') { objChangedAt = performance.now(); keepDirty = true; }
      return true;
    }
    return false;
  }

  function onRunEvent(e) {
    if (freeNow && onFreeEvent(e)) return;
    if (freeNow && e.type !== 'gate' && e.type !== 'tutor' && e.type !== 'tutor-note' && e.type !== 'achievement' && e.type !== 'land' && e.type !== 'objective') {
      if (e.type === 'speed') { feedPush(e.kmh + ' KM/H', 'pass', 0, 'speed'); return; }
      if (e.type === 'combo-level') feedPush('PROXIMITY x' + e.mult, 'prox', 0, '');
      else if (e.type === 'bank') { if (e.pts >= 10) feedPush('COMBO BANKED', 'bank', e.pts, e.mult > 1 ? 'x' + e.mult : ''); }
      else if (e.type === 'combo-lost') feedPush('COMBO LOST', 'miss', -(e.pts || 0), '');
      else if (e.type === 'near-miss') feedPush('NEAR MISS', 'near', e.pts, Math.max(1, Math.round(e.dist || 0)) + ' m');
      return;
    }
    if (e.type === 'gate') {
      prevGateAt = performance.now();
      if (!e.ok) {
        let how = '';
        let lowMiss = false;
        if (!e.skipped && (Number.isFinite(e.dy) || Number.isFinite(e.dx))) {
          const dy = Number.isFinite(e.dy) ? e.dy : 0, dx = Number.isFinite(e.dx) ? e.dx : 0;
          const far = Math.hypot(dx, dy) > 150;
          how = far ? 'off the line' : Math.abs(dy) >= Math.abs(dx) ? Math.round(Math.abs(dy)) + ' m ' + (dy < 0 ? 'low' : 'high') : Math.round(Math.abs(dx)) + ' m ' + (dx > 0 ? 'right' : 'left');
          lowMiss = !far && dy < 0 && Math.abs(dy) >= Math.abs(dx);
        }
        popup('GATE ' + (e.index + 1) + (e.skipped ? ' SKIPPED' : ' MISSED'), 'miss', (how ? how + ' · ' : '') + (e.hint && lowMiss ? chipText(e.hint) : 'gate ' + (e.index + 1) + ' / ' + e.total + (e.penalty ? ' · −' + fmt(e.penalty) : '')), e.hint && lowMiss ? { dur: 2200 } : null);
        return;
      }
      const ptsTxt = '+' + fmt((e.pts || 0) + (e.speedPts || 0)) + splitHtml(e.split);
      if (e.perfect) popup(e.streak >= 2 ? 'PERFECT x' + e.streak : 'PERFECT GATE', 'perfect', ptsTxt);
      else popup('GATE ' + (e.index + 1) + ' / ' + e.total, 'gate', ptsTxt);
    } else if (e.type === 'combo-level') {
      popup('PROXIMITY x' + e.mult, 'prox');
    } else if (e.type === 'bank') {
      if (e.pts >= 10) popup('+' + fmt(e.pts), 'bank', e.mult > 1 ? 'combo x' + e.mult + ' banked' : 'banked');
    } else if (e.type === 'combo-lost') {
      popup('COMBO LOST', 'miss', '−' + fmt(e.pts));
    } else if (e.type === 'near-miss') {
      popup('NEAR MISS', 'near', '+' + fmt(e.pts) + ' · ' + Math.max(1, Math.round(e.dist)) + ' m');
    } else if (e.type === 'pace') {
      popup('PACE BONUS', 'gate', '+' + fmt(e.pts) + ' · ' + e.time.toFixed(1) + ' s');
    } else if (e.type === 'objective') {
      popup('GOAL COMPLETE', 'obj', esc(e.text) + ' · +' + e.pts);
    } else if (e.type === 'speed') {
      popup(e.kmh + ' KM/H', 'speed');
    } else if (e.type === 'land') {
      if (e.bullseye) popup('BULLSEYE', 'perfect', '+' + fmt(e.pts));
    } else if (e.type === 'tutor') {
      tutorAt = performance.now();
      coachNoteUntil = 0;
    } else if (e.type === 'tutor-note') {
      coachNoteText = e.text || '';
      coachNoteUntil = performance.now() + 3500;
    } else if (e.type === 'achievement') {
      if (!og) toast(e);
    }
  }

  function onTrickEvent(e) {
    if (e.type === 'trick-blocked') {
      const what = /back/.test(e.name || '') ? 'back flip' : /front/.test(e.name || '') ? 'front flip' : 'flip';
      showChip('TOO LOW', 'no room for a ' + what + (Number.isFinite(e.clear) ? ' · ' + Math.max(0, Math.round(e.clear)) + ' m clear' : ''));
      sfx('trickBlocked', {});
      return;
    }
    if (e.type !== 'trick') return;
    if (freeNow) {
      const sub = [];
      if (e.chain >= 2) sub.push('chain x' + e.chain);
      if (e.low) sub.push('low');
      feedPush(e.label || String(e.name).toUpperCase(), 'trick', e.pts, sub.join(' · '));
      return;
    }
    const bits = ['+' + fmt(e.pts)];
    if (e.chain >= 2) bits.push('chain x' + e.chain);
    if (e.low) bits.push('low');
    if (e.inCombo && e.comboMult > 1) bits.push('into x' + e.comboMult);
    popup(e.label || String(e.name).toUpperCase(), 'trick', bits.join(' · '));
  }

  let lineKey = null;
  let pipKey = '';
  let objKey = '';
  let lastMode = null;
  let textClock = 0;
  let visible = true;
  let hiddenByUser = false;
  let quality = 1;
  let deployCued = false;
  let lastFlyer = null;
  let lastSeason = '';
  let altShown = -1;
  const proj = { x: 0, y: 0, z: 0 };

  function seasonOf(ctx) {
    const s = ctx && ctx.season;
    let n = s && typeof s.name === 'string' ? s.name : typeof s === 'string' ? s : '';
    if (!n) { try { n = document.documentElement.dataset.season || ''; } catch (_) { n = ''; } }
    if (n) lastSeason = n;
    return n || lastSeason;
  }

  function project(camera, x, y, z) {
    const e = camera.matrixWorldInverse.elements;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const p = camera.projectionMatrix.elements;
    const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12];
    const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13];
    const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15];
    proj.behind = cw <= 0.0001;
    const w = Math.abs(cw) < 1e-6 ? 1e-6 : cw;
    proj.x = cx / w;
    proj.y = cy / w;
    proj.depth = -vz;
    if (proj.behind) { proj.x = -proj.x; proj.y = -proj.y; }
    return proj;
  }

  function updateMarker(ctx, run, f) {
    const cam = ctx.camera;
    let target = null, label = '', isTgt = false;
    if (cam && run && run.line && !run.line.free && ctx.mode !== 'free' && (f.mode === 'ready' || f.mode === 'wingsuit' || f.mode === 'canopy')) {
      const g = run.nextGate();
      if (g && f.mode !== 'canopy') { target = g; label = 'GATE ' + (run.next + 1); }
      else if (!g && run.line.landing && (f.mode === 'canopy' || f.mode === 'wingsuit')) {
        const L = run.line.landing;
        const y = run.target ? run.target.position.y : (ctx.terrain ? ctx.terrain.getHeight(L.x, L.z) : f.pos.y - f.agl);
        target = { x: L.x, y, z: L.z, r: L.r };
        label = 'TARGET';
        isTgt = true;
      }
    } else if (cam && freeNow && landGate && f.mode === 'canopy') {
      target = { x: landGate.x, y: Number.isFinite(landGate.y) ? landGate.y : f.pos.y, z: landGate.z, r: landGate.r };
      label = 'GATE';
    } else if (cam && freeNow && (f.mode === 'wingsuit' || f.mode === 'canopy')) {
      const ch = f.mode === 'wingsuit' && !deployCued ? ffVal(ffOf(ctx), 'challenge') : null;
      const tg = ch && ch.target;
      if (tg && Number.isFinite(tg.x) && Number.isFinite(tg.z)) {
        target = { x: tg.x, y: Number.isFinite(tg.y) ? tg.y : f.pos.y, z: tg.z, r: tg.r || 20 };
        label = ch.kind === 'ring' ? 'RING' : ch.kind === 'poi' ? 'PLACE' : 'GOAL';
      } else if (landSpot) {
        const y = Number.isFinite(landSpot.y) ? landSpot.y : ctx.terrain ? ctx.terrain.getHeight(landSpot.x, landSpot.z) : f.pos.y - f.agl;
        target = { x: landSpot.x, y, z: landSpot.z, r: landSpot.r };
        label = 'LAND';
        isTgt = true;
      }
    }
    if (!target || extCard) { cls(mk, 'on', false); return; }
    const dx = target.x - f.pos.x, dy = target.y - f.pos.y, dz = target.z - f.pos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < (isTgt ? 12 : 30)) { cls(mk, 'on', false); return; }
    cam.updateMatrixWorld();
    const p = project(cam, target.x, target.y, target.z);
    const on = !p.behind && Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.94;
    cls(mk, 'pulse', !on && ((f.time || 0) < 4 || (offSince && performance.now() - offSince > 2000)));
    cls(mk, 'on', true);
    cls(mk, 'tgt', isTgt);
    cls(mk, 'off', !on);
    const d = dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist / 5) * 5 + ' m';
    let far = false;
    if (isTgt && f.mode === 'canopy' && canopyAt && performance.now() - canopyAt > 6000) {
      const hd = Math.hypot(dx, dz);
      far = hd > 3.0 * Math.max(0, f.agl || 0) + 40;
      if (far && hintKind !== 'reach') showHint('reach', 8);
    }
    putHtml(mkLabel, far ? '<b>LAND ANYWHERE CLEAR</b>' : '<b>' + label + '</b>' + d);
    if (on) {
      const sx = (p.x * 0.5 + 0.5) * W, sy = (-p.y * 0.5 + 0.5) * H;
      const fovY = (cam.fov || 60) * Math.PI / 180;
      const rpx = (target.r || 20) / Math.max(1, p.depth) / Math.tan(fovY / 2) * (H / 2);
      const s = Math.max(13 * U, Math.min(H * 0.42, rpx * (isTgt ? 0.7 : 1.08)));
      offSince = 0;
      tf(mk, 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)');
      tf(corners[0], 'translate(' + (-s).toFixed(1) + 'px,' + (-s).toFixed(1) + 'px)');
      tf(corners[1], 'translate(' + s.toFixed(1) + 'px,' + (-s).toFixed(1) + 'px)');
      tf(corners[2], 'translate(' + (-s).toFixed(1) + 'px,' + s.toFixed(1) + 'px)');
      tf(corners[3], 'translate(' + s.toFixed(1) + 'px,' + s.toFixed(1) + 'px)');
      const below = sy + s + 9 * U + 22 * U < H - 8 * U;
      tf(mkLabel, 'translate(-50%,' + (below ? s + 9 * U : -s - 9 * U - 20 * U).toFixed(1) + 'px)');
      const lw = Math.max(s, 58 * U);
      cls(mk, 'dim', !!hits(sx - lw, sy - s, sx + lw, sy + s + 28 * U));
      const lk = hits(sx - 58 * U, sy + s + 6 * U, sx + 58 * U, sy + s + 28 * U);
      cls(mk, 'hush', !!lk);
    } else {
      if (!offSince) offSince = performance.now();
      let x = p.x, y = p.y;
      const r = 0.84;
      const k = Math.max(Math.abs(x) / r, Math.abs(y) / (r * 0.92), 1e-6);
      x /= k; y /= k;
      const ang = Math.atan2(x, y);
      const a = avoid((x * 0.5 + 0.5) * W, (-y * 0.5 + 0.5) * H, 44 * U, 34 * U);
      const sx = a.x, sy = a.y;
      cls(mk, 'dim', false);
      cls(mk, 'hush', false);
      tf(mk, 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)');
      tf(mkArrow, 'rotate(' + ang.toFixed(3) + 'rad)');
      const lx = -Math.sin(ang) * 28 * U, ly = Math.cos(ang) * 28 * U;
      tf(mkLabel, 'translate(calc(-50% + ' + lx.toFixed(1) + 'px),' + (ly - 8 * U).toFixed(1) + 'px)');
    }
  }

  function updateLine(run, ctx) {
    const line = run && run.line && ctx.mode !== 'free' ? run.line : null;
    const fl = !line && run && run.line && run.line.free ? run.line : null;
    const key = line ? line.id + (line.free ? '-f' : '') : 'none' + (fl ? ':' + fl.name : '');
    if (key !== lineKey) {
      lineKey = key;
      pipKey = '#';
      objKey = '#';
      pips.textContent = '';
      tlObjs.textContent = '';
      put(tlName, line ? line.name : 'Free flight' + (fl && fl.name && fl.name !== 'Free flight' ? ' · ' + fl.name : ''));
      chKey = '';
    }
    if (!line || line.free) {
      if (pipKey !== 'free') { pipKey = 'free'; pips.textContent = ''; }
      if (objKey !== 'free') { objKey = 'free'; tlObjs.textContent = ''; chKey = ''; }
      return;
    }
    let pk = '';
    for (let i = 0; i < line.gates.length; i++) {
      const s = run.passed[i];
      const d = run.gateDetail ? run.gateDetail[i] : null;
      pk += s === true ? (d && d.perfect ? 'p' : 'o') : s === false ? 'x' : i === run.next ? 'n' : '-';
    }
    if (pk !== pipKey) {
      pipKey = pk;
      pips.textContent = '';
      for (const c of pk) el('div', 'wl-pip' + (c === 'p' ? ' perfect' : c === 'o' ? ' ok' : c === 'x' ? ' miss' : c === 'n' ? ' next' : ''), pips);
    }
    const objs = run.objectiveList ? run.objectiveList() : [];
    const ok = objs.map((o) => (o.done ? 'd' : o.ever ? 'e' : '-') + o.id).join('|');
    if (ok !== objKey) {
      if (objKey && objKey !== 'free') objChangedAt = performance.now();
      objKey = ok;
      tlObjs.textContent = '';
      for (const o of objs) {
        const r = el('div', 'wl-obj' + (o.done ? ' done' : o.ever ? ' ever' : ''), tlObjs);
        el('span', '', r).textContent = o.text;
      }
    }
  }

  function updateAltMarker(f) {
    const ready = f.mode === 'ready' || !!(f.drop && f.drop.door);
    const agl = ready ? ALT_MAX : Math.max(0, f.agl || 0);
    const y = (1 - altFrac(agl)) * altH;
    const q = Math.round(y * 2) / 2;
    if (q !== altShown) { altShown = q; tf(altMk, 'translate3d(0,' + q.toFixed(1) + 'px,0)'); }
  }

  function updateText(ctx, run, tricks, f) {
    const v = f.vel ? f.vel.length() : 0;
    const inDoor = !!(f.drop && f.drop.door);
    const flying = (f.mode === 'wingsuit' && !inDoor) || f.mode === 'canopy';
    const ready = f.mode === 'ready' || inDoor;
    put(spd.firstChild, String(Math.round(v * 3.6)));
    const agl = ready ? null : Math.max(0, Math.round(f.agl || 0));
    put(cAlt.firstChild, agl == null ? '–' : agl >= 10000 ? (agl / 1000).toFixed(1) + 'k' : fmt(agl));
    const low = !ready && (f.mode === 'wingsuit' && f.agl < 30 && f.agl >= 12 || f.mode === 'canopy' && f.agl < 12 && f.agl >= 4);
    const danger = !ready && f.mode === 'wingsuit' && f.agl < 12;
    cls(cAlt, 'low', low);
    cls(cAlt, 'danger', danger);
    cls(alt, 'low', low);
    cls(alt, 'danger', danger);
    cls(rd, 'canopy', f.mode === 'canopy' || f.mode === 'landed' || f.mode === 'crashed');
    let td = null;
    try { td = f.mode === 'canopy' && run && run.touchdown ? run.touchdown : null; } catch (_) { td = null; }
    cls(tdEl, 'on', !!td);
    if (td) {
      const st = td.state;
      const m = Math.max(1, Math.round(Math.abs(td.along != null ? td.along : td.dist || 0)));
      const now2 = performance.now();
      if (st === 'long' && m > 40) { if (!longSince) longSince = now2; } else longSince = 0;
      const cure = longSince && now2 - longSince > 2000;
      putHtml(tdEl, st === 'on' ? 'on target' : (st === 'short' ? 'short ' : 'long ') + m + ' m' + (cure ? ' · hold ' + glyph('dive') + ' to sink' : ''));
      cls(tdEl, 'ok', st === 'on');
    } else longSince = 0;
    if (!!rd.__c_ready !== ready) keepDirty = true;
    cls(rd, 'ready', ready);
    op(alt, ready ? '0.45' : '1');
    put(glVal, f.mode === 'wingsuit' && f.glide < 20 ? f.glide.toFixed(1) : '–');
    const hasWing = typeof f.wing === 'number';
    const w = hasWing ? Math.max(0, Math.min(1, f.wing)) : 0.75;
    tf(wingFill, 'scaleX(' + w.toFixed(3) + ')');
    put(wingTxt, !hasWing || f.mode !== 'wingsuit' ? '' : w < 0.3 ? 'tuck' : w > 0.9 ? 'open' : '');
    const line = run && run.line && ctx.mode !== 'free' ? run.line : null;
    let points = 0;
    if (run && run.line) points = run.points;
    else if (tricks) points = tricks.total;
    const ff = freeNow ? ffOf(ctx) : null;
    const ffScore = ff ? ffVal(ff, 'score') : null;
    if (Number.isFinite(ffScore)) points = ffScore;
    put(pts.firstChild, fmt(Math.max(0, points)));
    if (line && !line.free) {
      const got = run.passed.filter((p) => p === true).length;
      putHtml(meta, '<b>' + got + ' / ' + line.gates.length + '</b> gates · ' + fmtTime(f.time || 0));
    } else {
      const st = ff ? ffVal(ff, 'stats') : null;
      const np = st ? (st.pois || 0) : 0;
      const nc = st ? (st.done || 0) : 0;
      putHtml(meta, (np ? '<b>' + np + '</b> ' + (np === 1 ? 'place' : 'places') + ' · ' : '') + (nc ? '<b>' + nc + '</b> done · ' : '') + (tricks && tricks.count ? '<b>' + tricks.count + '</b> tricks · ' : '') + fmtTime(f.time || 0));
    }
    updateChallenge(ff, f);
    updateTcard(f);
    updateTreeChip(run, f, ff);
    let ffw = false;
    try { ffw = !!(freeNow && run && run.fastForward && f.mode === 'canopy'); } catch (_) { ffw = false; }
    const ik = document.documentElement.dataset.input || 'kb';
    if (ffw && ffwEl.__k !== ik) { ffwEl.__k = ik; putHtml(ffwEl, '▶▶ 2.5×<span>' + glyph('brake') + ' or ' + glyph('dive') + ' back to real time</span>'); }
    if (!!ffwEl.__c_on !== ffw) keepDirty = true;
    cls(ffwEl, 'on', ffw);
    const door = !!(f.drop && f.drop.door);
    if (wasDoor && !door && f.mode === 'wingsuit') showHint('fly', 6);
    wasDoor = door;
    if (door) { const k = document.documentElement.dataset.input || 'kb'; if (k !== doorKey) { doorKey = k; putHtml(doorEl, '<span>HOLD</span>' + glyph('open') + '<span>TO STEP OFF</span>'); } }
    if (door && hint.__c_on) { cls(hint, 'on', false); hintKind = ''; }
    if (!!doorEl.__c_on !== door) keepDirty = true;
    cls(doorEl, 'on', door && !cine);
    const lift = freeNow && f.mode === 'wingsuit' && Number.isFinite(f.lift) ? f.lift : 0;
    const showLift = Math.abs(lift) >= 0.4;
    cls(liftEl, 'on', showLift);
    if (showLift) {
      put(liftB, (lift > 0 ? '+' : '−') + Math.abs(lift).toFixed(1));
      cls(liftEl, 'sink', lift < 0);
      const th = Number.isFinite(f.thermal) ? f.thermal : 0, rg = Number.isFinite(f.ridge) ? f.ridge : 0;
      put(liftI, lift < 0 ? 'm/s sink' : th >= rg ? 'm/s thermal' : 'm/s ridge');
    }
    let gd = null;
    try { gd = ghostRef && ghostRef.info && f.mode === 'wingsuit' && (f.time || 0) > 1.5 ? ghostRef.info() : null; } catch (_) { gd = null; }
    if (gd && gd.active !== false && Number.isFinite(gd.delta)) {
      const d = gd.delta;
      put(gdEl, (Math.abs(d) < 0.05 ? '±0.0' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1)) + ' s vs best');
      cls(gdEl, 'slow', d >= 0.05);
      cls(gdEl, 'fast', d <= -0.05);
    } else put(gdEl, '');
    const c = run && run.line ? run.combo : null;
    const sty = ff ? ffVal(ff, 'style') : null;
    const styV = sty && Number.isFinite(sty.pct) ? sty.pct : sty && Number.isFinite(sty.value) ? (sty.value <= 1 ? sty.value * 100 : sty.value) : 0;
    const showSty = !!(freeNow && sty && (styV >= 1 || sty.flow));
    const showCb = f.mode === 'wingsuit' && (!!(c && c.active) || showSty);
    if (!!cb.__c_on !== showCb) keepDirty = true;
    cls(cb, 'on', showCb);
    cls(cb, 'free', freeNow);
    cls(cb, 'flow', !!(sty && sty.flow));
    cls(cb, 'nocombo', !(c && c.active));
    if (showCb && freeNow) {
      put(cbName, sty ? String(sty.label || sty.name || '') + (sty.flow ? ' · FLOW ' + Math.ceil(sty.flowLeft || 0) + ' s' : '') : '');
      tf(cbStyle, 'scaleX(' + Math.max(0, Math.min(1, styV / 100)).toFixed(3) + ')');
    }
    if (showCb && !(c && c.active)) {
      put(cbSub, '');
    } else if (showCb) {
      const prox = Number.isFinite(f.proximity) ? f.proximity : Infinity;
      put(cbX, 'x' + c.mult);
      put(cbP, '+' + fmt(run.comboValue));
      cls(cb, 'grace', !c.inRange);
      let frac;
      if (!c.inRange) frac = Math.max(0, c.grace);
      else if (c.next == null) frac = 1;
      else frac = Math.max(0, Math.min(1, (c.charge - c.prev) / Math.max(0.001, c.next - c.prev)));
      tf(cbFill, 'scaleX(' + frac.toFixed(3) + ')');
      put(cbSub, c.inRange && prox < 200 ? 'combo · ' + Math.max(1, Math.round(prox)) + ' m close' : 'combo · keep it going');
    }
    const a = tricks && tricks.active;
    cls(tk, 'on', !!a && f.mode === 'wingsuit');
    if (a) {
      put(tk, a.label + ' ' + a.time.toFixed(1) + ' s');
      cls(tk, 'ready', !!a.ready);
    }
    const quiet = flying && (f.time || 0) > 4 && performance.now() - objChangedAt > 3000 && !(freeNow && chKey);
    if (!!tl.__c_quiet !== quiet) keepDirty = true;
    cls(tl, 'quiet', quiet);
    updateNeed(run, ctx, f);
    updateLoc(run, ctx, f);
    checkPull(ctx, f);
    let tutNow = null;
    try { tutNow = run && run.tutor; } catch (_) { tutNow = null; }
    if (!tutNow) updateTips(ctx, run, f, quality === 0 ? 1 / 10 : quality === 1 ? 1 / 15 : 1 / 20);
    updateCoach(ctx, run, f);
    const lineNow = lineOf(ctx, run);
    const late = !lineNow || run.next >= lineNow.gates.length;
    cls(cAlt, 'alarm', f.mode === 'wingsuit' && late && (f.time || 0) > 4 && f.agl < cueAglOf(f, run) + 60);
    if (hint.__c_on && performance.now() > hintUntil) { cls(hint, 'on', false); hintKind = ''; keepDirty = true; }
  }

  function update(dt, ctx, run, tricks) {
    if (!ctx || !ctx.flyer) return;
    const f = ctx.flyer;
    lastFlyer = f;
    const screen = ctx.screen;
    if (screen && screen !== 'play' && screen !== 'pause') { if (visible) setVisible(false); return; }
    if (!visible && !hiddenByUser) setVisible(true);
    cls(wrap, 'wl-paused', screen === 'pause');
    if (run && tricks && run.attachTricks && !run.tricks) run.attachTricks(tricks);
    const now = performance.now();
    pollDevice(now);
    freeNow = ctx.mode === 'free' || !!(run && run.line && run.line.free);
    runRef = run || null;
    const doorNow = !!(f.drop && f.drop.door);
    if (doorNow && !doorSeen) { landSpot = null; landGate = null; deployCued = false; clearPopups(); clearFeed(); hideDisc(); lastJumpAt = performance.now(); keepDirty = true; }
    doorSeen = doorNow;
    if (lastMode !== f.mode) {
      if (f.mode === 'ready') { clearPopups(); clearFeed(); hideDisc(); cls(chipEl, 'on', false); landSpot = null; landGate = null; deployCued = false; prevGateAt = 0; cls(hint, 'on', false); hintKind = ''; }
      if (f.mode === 'wingsuit' && lastMode === 'ready') lastJumpAt = now;
      if (f.mode === 'canopy') canopyAt = now;
      if (f.mode === 'wingsuit' && lastMode === 'ready') { let tut = null; try { tut = run && run.tutor; } catch (_) { tut = null; } if (!tut) showHint('fly', 6); }
      else if (f.mode === 'canopy' && lastMode === 'wingsuit') showHint('canopy', 5);
      else if (f.mode === 'landed' || f.mode === 'crashed') { cls(hint, 'on', false); hintKind = ''; }
      lastMode = f.mode;
      keepDirty = true;
    }
    if (run && run.takeEvents) for (const e of run.takeEvents()) onRunEvent(e);
    if (tricks && tricks.takeEvents) for (const e of tricks.takeEvents()) onTrickEvent(e);
    const ffNow = freeNow ? ffOf(ctx) : null;
    updateLine(run, ctx);
    seasonOf(ctx);
    const rdt = (ctx.realDt != null ? ctx.realDt : dt) || 0;
    textClock -= rdt;
    if (textClock <= 0) {
      textClock = quality === 0 ? 1 / 10 : quality === 1 ? 1 / 15 : 1 / 20;
      updateText(ctx, run, tricks, f);
    }
    updateAltMarker(f);
    checkDeploy(ctx, run, f);
    keepClock -= rdt;
    if (keepDirty || keepClock <= 0) refreshKeep();
    updateMarker(ctx, run, f);
    updatePois(ctx, f, ffNow, rdt);
    updateCompass(ctx, f, ffNow);
  }

  function updatePois(ctx, f, ff, rdt) {
    void rdt;
    const cam = ctx.camera;
    const live = !!(ff && cam && !cine && !extCard && (f.mode === 'wingsuit' || f.mode === 'canopy') && ctx.screen === 'play');
    const list = live ? ffVal(ff, 'markers') : null;
    if (!Array.isArray(list) || !list.length) { for (const m of pms) if (m.__c_on) cls(m, 'on', false); return; }
    cam.updateMatrixWorld();
    for (let k = 0; k < pms.length; k++) {
      const m = pms[k];
      const p = list[k];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) { cls(m, 'on', false); continue; }
      let y = p.y;
      if (!Number.isFinite(y)) y = ctx.terrain ? hAt(ctx.terrain, p.x, p.z) + 25 : f.pos.y;
      const q = project(cam, p.x, y, p.z);
      const on = !q.behind && Math.abs(q.x) < 0.94 && Math.abs(q.y) < 0.9;
      if (!on) { cls(m, 'on', false); continue; }
      const sx = (q.x * 0.5 + 0.5) * W, sy = (-q.y * 0.5 + 0.5) * H;
      const d = Number.isFinite(p.dist) ? p.dist : Math.hypot(p.x - f.pos.x, p.z - f.pos.z);
      cls(m, 'on', true);
      cls(m, 'far', d > 1600);
      cls(m, 'known', p.state === 'known' || p.state === 'done');
      cls(m, 'dim', !!hits(sx - 60 * U, sy - 8 * U, sx + 60 * U, sy + 36 * U));
      cls(m, 'er', sx > W - 120 * U);
      cls(m, 'el', sx < 120 * U);
      tf(m, 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)');
      put(m.__b, p.name || '');
      put(m.__s, (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m') + (p.pts && d < 900 ? ' · ' + fmt(p.pts) : ''));
    }
  }

  const GLIDE_MAX = 3.1;
  let chKey = '';
  let chBar = null;
  let chLeft = null;
  function updateChallenge(ff, f) {
    void f;
    const ch = ff && freeNow ? ffVal(ff, 'challenge') : null;
    const key = ch && ch.text ? (ch.id || '') + '|' + ch.text : '';
    if (key !== chKey) {
      chKey = key;
      if (freeNow) {
        tlObjs.textContent = '';
        chBar = null;
        chLeft = null;
        if (key) {
          const r = el('div', 'wl-ch-row', tlObjs);
          const k = el('span', 'k', r);
          k.textContent = 'Challenge' + (ch.pts ? ' · +' + fmt(ch.pts) : '');
          const keys = Array.isArray(ch.keys) && ch.keys.length ? ch.keys.join(' + ') + ' · ' : '';
          el('span', '', r, chipText(keys + ch.text));
          const bar = el('div', 'wl-ch-bar', r);
          chBar = el('i', '', bar);
          chLeft = el('span', 'wl-ch-left', r);
          objChangedAt = performance.now();
        }
        keepDirty = true;
      }
    }
    if (chBar && ch) {
      const pr = Number.isFinite(ch.progress) ? ch.progress : 0;
      tf(chBar, 'scaleX(' + Math.max(0, Math.min(1, pr)).toFixed(3) + ')');
      const left = Number.isFinite(ch.timeLeft) ? ch.timeLeft : ch.left;
      if (chLeft) put(chLeft, Number.isFinite(left) ? Math.ceil(left) + ' s' + (Number.isFinite(ch.dist) && ch.dist > 0 ? ' · ' + (ch.dist >= 1000 ? (ch.dist / 1000).toFixed(1) + ' km' : Math.round(ch.dist / 10) * 10 + ' m') : '') : '');
    }
  }

  function updateNeed(run, ctx, f) {
    let txt = '', k = '';
    cls(gl, 'tut', !!(run && run.line && run.line.kind === 'tutorial'));
    const line = run && run.line && ctx.mode !== 'free' && !run.line.free ? run.line : null;
    if (line && line.kind !== 'tutorial' && f.mode === 'wingsuit' && (f.time || 0) > 6) {
      const g = run.nextGate ? run.nextGate() : null;
      let tx, ty, tz;
      if (g) { tx = g.x; ty = g.y - (g.r || 24) * 0.5; tz = g.z; }
      else if (line.landing) {
        tx = line.landing.x; tz = line.landing.z;
        const gy = run.target ? run.target.position.y : ctx.terrain ? ctx.terrain.getHeight(tx, tz) : f.pos.y - f.agl;
        ty = gy + (run.deployCue ? run.deployCue.agl : 70);
      }
      if (tx != null) {
        const hd = Math.hypot(tx - f.pos.x, tz - f.pos.z), dy = f.pos.y - ty;
        if (hd > 25) {
          const glide = f.glide > 0 && f.glide < 20 ? f.glide : 0;
          if (dy <= 1) { if (g && f.pos.y < g.y - (g.r || 24)) { txt = 'too low'; k = 'bad'; } }
          else {
            const need = hd / dy;
            k = need > GLIDE_MAX ? 'bad' : need > glide ? 'warn' : 'ok';
            if (k !== 'ok') txt = 'need ' + (need >= 10 ? '9.9+' : need.toFixed(1));
          }
        }
      }
    }
    putHtml(needEl, txt ? esc(txt) + (k === 'warn' ? glyph('open') : '') : '');
    cls(needEl, 'ok', k === 'ok');
    cls(needEl, 'warn', k === 'warn');
    cls(needEl, 'bad', k === 'bad');
  }

  let extCard = null;
  let cine = false;
  function cinematic(on) {
    cine = !!on;
    wrap.classList.toggle('wl-cine', cine);
    root.classList.toggle('wl-cine-root', cine);
    keepDirty = true;
  }
  function locationCard(card) {
    extCard = card && typeof card === 'object' ? card : null;
    if (extCard) {
      const sn = extCard.season || '';
      put(locKick, (extCard.kicker || '') + (sn ? ' · ' + (SEASON_LABEL[sn] || sn) : ''));
      put(locName, extCard.name || '');
      put(locSub, extCard.sub || '');
    }
    if (!!loc.__c_on !== !!extCard) keepDirty = true;
    cls(loc, 'on', !!extCard);
  }
  function updateLoc(run, ctx, f) {
    if (extCard) return;
    const on = !cine && f.mode === 'ready' && ctx.screen === 'play' && !ctx.veil && !!(run && run.line);
    if (on) {
      const line = run.line;
      const free = line.free || ctx.mode === 'free';
      const altM = Math.round((f.pos ? f.pos.y : 0) - 1);
      const sn = seasonOf(ctx);
      put(locKick, (free ? 'Free flight' : 'Lauterbrunnen') + (sn ? ' · ' + (SEASON_LABEL[sn] || sn) : ''));
      put(locName, line.name || 'Free flight');
      put(locSub, 'exit ' + fmt(altM) + ' m' + (free ? ' · ridge lift' : ' · ' + line.gates.length + ' gates' + (line.par ? ' · par ' + fmtPar(line.par) : '')));
    }
    if (!!loc.__c_on !== on) keepDirty = true;
    cls(loc, 'on', on);
  }

  let cueLatched = false;
  let cueUrgent = false;
  let warnKind = '';
  let turnNow = false;
  let obstacleNow = null;
  let cueAglNow = 1e9;
  let warnUntil = 0;
  let offSince = 0;
  let tutorAt = 0;
  let coachNoteText = '';
  let coachNoteUntil = 0;
  const SIN12 = Math.sin(12 * Math.PI / 180);
  function hAt(T, x, z) { try { const h = T.getHeight(x, z); return Number.isFinite(h) ? h : -1e9; } catch (_) { return -1e9; } }
  const slopeOut = { gx: 0, gz: 0, deg: 0 };
  const LOOK = [0.4, 0.8, 1.2, 1.7, 2.2];
  function slopeAt(T, x, z) {
    const e = 6;
    const gx = (hAt(T, x + e, z) - hAt(T, x - e, z)) / (2 * e), gz = (hAt(T, x, z + e) - hAt(T, x, z - e)) / (2 * e);
    slopeOut.gx = gx; slopeOut.gz = gz; slopeOut.deg = Math.atan(Math.hypot(gx, gz)) * 180 / Math.PI;
    return slopeOut;
  }
  function cueAglOf(f, run) {
    const kmh = (f.vel ? f.vel.length() : 0) * 3.6;
    if (Number.isFinite(f.deployLoss)) {
      const margin = run && run.line && run.line.kind === 'tutorial' ? 30 : 25;
      return margin + f.deployLoss + 1.0 * Math.max(0, f.vel ? -f.vel.y : 0);
    }
    let a = 70 + 0.45 * Math.max(0, kmh - 130);
    if (run && run.deployCue && Number.isFinite(run.deployCue.agl)) a = Math.max(a, run.deployCue.agl);
    return a;
  }
  function vegOf(ctx) {
    if (ctx && ctx.vegetation) return ctx.vegetation;
    try { return window.__wingsuit && window.__wingsuit.vegetation ? window.__wingsuit.vegetation : null; } catch (_) { return null; }
  }
  function treeAt(ctx, x, z) {
    const v = vegOf(ctx);
    if (!v || typeof v.canopyAt !== 'function') return 0;
    try { const h = v.canopyAt(x, z); return Number.isFinite(h) ? h : 0; } catch (_) { return 0; }
  }
  function clearAhead(ctx, f) {
    const T = ctx.terrain;
    let c = Infinity;
    for (let t = 0; t <= 2; t++) {
      const x = f.pos.x + f.vel.x * t, z = f.pos.z + f.vel.z * t;
      c = Math.min(c, f.pos.y - hAt(T, x, z) - treeAt(ctx, x, z));
    }
    return c;
  }
  function legDist(a, b, f) {
    const ex = b.x - a.x, ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    let u = l2 > 1e-6 ? ((f.pos.x - a.x) * ex + (f.pos.z - a.z) * ez) / l2 : 0;
    u = Math.max(0, Math.min(1, u));
    return Math.hypot(f.pos.x - (a.x + ex * u), f.pos.z - (a.z + ez * u));
  }
  function openNeed(f) {
    return (Number.isFinite(f.deployLoss) ? f.deployLoss : 40) + Math.max(0, f.vel ? -f.vel.y : 0) + 15;
  }
  function targetGround(ctx, run, line) {
    if (run && run.target && run.target.position) return run.target.position.y - 0.4;
    const L = line && line.landing;
    return L && ctx.terrain ? hAt(ctx.terrain, L.x, L.z) : null;
  }
  function lineOf(ctx, run) {
    return run && run.line && !run.line.free && ctx.mode !== 'free' ? run.line : null;
  }
  let preCue = false;
  let cueOnAt = 0, cueOffAt = 0;
  const CUE_ON_MS = 250, CUE_OFF_MS = 1200;
  let prevGateAt = 0;
  let preSince = 0;
  function checkDeploy(ctx, run, f) {
    const T = ctx.terrain;
    if (f.mode !== 'wingsuit' || (f.drop && f.drop.door)) { cueLatched = false; cueUrgent = false; preCue = false; cueOnAt = 0; cueOffAt = 0; cls(cueEl, 'on', false); cls(cueEl, 'pre', false); cls(cueEl, 'urgent', false); return; }
    if (freeNow) {
      const ccf = ffVal(ffOf(ctx), 'canopyCue');
      const onNow = !!(ccf && ccf.on);
      const nowMs = performance.now();
      if (onNow) { if (!cueOnAt) cueOnAt = nowMs; cueOffAt = 0; } else { if (!cueOffAt) cueOffAt = nowMs; cueOnAt = 0; }
      if (cueLatched && !onNow && nowMs - cueOffAt >= CUE_OFF_MS) { cueLatched = false; cueUrgent = false; cls(cueEl, 'urgent', false); keepDirty = true; }
      if (cueLatched && !cueUrgent && ccf && ccf.urgent) { cueUrgent = true; cls(cueEl, 'urgent', true); }
    }
    const lineP = lineOf(ctx, run);
    let wantPre = false;
    const recent = !!prevGateAt && performance.now() - prevGateAt < 8000;
    if (!cueLatched && lineP && T && f.pos && f.vel && run.next === lineP.gates.length - 1 && run.next > 0 && recent) {
      const g = lineP.gates[run.next];
      if (g && g.y - hAt(T, g.x, g.z) - treeAt(ctx, g.x, g.z) < openNeed(f)) {
        const sp = f.vel.length();
        const dx = g.x - f.pos.x, dy = g.y - f.pos.y, dz = g.z - f.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        const along = sp > 1 ? (dx * f.vel.x + dy * f.vel.y + dz * f.vel.z) / sp : -1;
        wantPre = along > 0.35 * dist && dist / Math.max(8, sp) < 3;
      }
    }
    if (!wantPre && preCue && !cueLatched && run.next < (lineP ? lineP.gates.length : 0) && performance.now() - preSince < 1000) wantPre = true;
    if (wantPre !== preCue) {
      preCue = wantPre;
      if (preCue) preSince = performance.now();
      if (preCue) putHtml(cueEl, '<span>LAST RING · then</span>' + glyph('canopy'));
      cls(cueEl, 'pre', preCue);
      keepDirty = true;
    }
    const ffq = freeNow ? ffOf(ctx) : null;
    const hasFfCue = !!(ffq && 'canopyCue' in ffq);
    if (!cueLatched && (f.time || 0) > (hasFfCue ? 3 : 6) && T && f.pos) {
      const ca = cueAglOf(f, run);
      const line = lineOf(ctx, run);
      let want = false;
      let urgent = false;
      if (line) {
        if (run.next >= line.gates.length) {
          const tg = targetGround(ctx, run, line);
          const noEsc = !!(run.cueEscape && !run.cueEscape.ok);
          want = (tg != null && f.pos.y - tg < ca) || noEsc;
        } else {
          const g = run.nextGate ? run.nextGate() : null;
          const prev = run.next > 0 ? line.gates[run.next - 1] : line.exit;
          const lastLeg = run.next === line.gates.length - 1;
          const off = !!g && (f.pos.y < g.y - (lastLeg ? 1 : 2) * (g.r || 24) || (prev && legDist(prev, g, f) > 150));
          want = off && !!(run.cueEscape && !run.cueEscape.ok);
        }
      } else if (hasFfCue) {
        const cc = ffVal(ffq, 'canopyCue');
        want = !!(cc && cc.on) && !!cueOnAt && performance.now() - cueOnAt >= CUE_ON_MS;
        urgent = !!(cc && cc.urgent);
      } else want = f.agl < ca && slopeAt(T, f.pos.x, f.pos.z).deg < 35;
      if (want) {
        cueLatched = true;
        deployCued = true;
        cueUrgent = urgent;
        preCue = false;
        cls(cueEl, 'pre', false);
        cls(cueEl, 'urgent', urgent);
        putHtml(cueEl, glyph('canopy') + '<span>OPEN CANOPY</span>');
        keepDirty = true;
      }
    }
    const showCue = (cueLatched || preCue) && !cine;
    if (!!cueEl.__c_on !== showCue) keepDirty = true;
    cls(cueEl, 'on', showCue);
    cueAglNow = f.agl;
  }
  function checkPull(ctx, f) {
    const T = ctx.terrain;
    const now = performance.now();
    let hit = false;
    if (f.mode === 'wingsuit' && (f.time || 0) > 4 && T && f.pos && f.vel) {
      const v = f.vel, p = f.pos;
      const sp = v.length();
      if (sp > 8) {
        for (const t of LOOK) {
          const x = p.x + v.x * t, y = p.y + v.y * t, z = p.z + v.z * t;
          if (y < hAt(T, x, z) + 1.5) {
            const sl = slopeAt(T, x, z);
            const nl = Math.hypot(sl.gx, 1, sl.gz);
            const nx = -sl.gx / nl, ny = 1 / nl, nz = -sl.gz / nl;
            const closure = -(v.x * nx + v.y * ny + v.z * nz) / sp;
            if (closure > SIN12) {
              hit = true;
              const hv = Math.hypot(v.x, v.z) || 1;
              const up = (sl.gx * v.x + sl.gz * v.z) / hv;
              turnNow = up > Math.tan(8 * Math.PI / 180);
            }
            break;
          }
        }
      }
    }
    const ah = f.mode === 'wingsuit' && (f.time || 0) > 4 && f.ahead && f.ahead.t >= 0 ? f.ahead : null;
    if (ah) {
      const k = String(ah.kind || '');
      const word = /building|roof/.test(k) ? 'BUILDING' : /tower|pylon|mast/.test(k) ? 'PYLON' : /bridge/.test(k) ? 'BRIDGE' : 'WIRE';
      const html = '<span>' + word + '</span>' + glyph('steer');
      if (warnKind !== word) { warnKind = word; putHtml(warnEl, html); }
      cls(warnEl, 'amber', ah.t > 1.5);
      warnUntil = now + 300;
      obstacleNow = { kind: k, t: ah.t };
    } else if (hit && !(turnNow && warnChip.startsWith('wall'))) {
      obstacleNow = null;
      cls(warnEl, 'amber', false);
      const kind = turnNow ? 'TURN' : 'PULL';
      if (warnKind !== kind) { warnKind = kind; putHtml(warnEl, turnNow ? '<span>TURN</span>' + glyph('steer') : '<span>PULL UP</span>' + glyph('pull')); }
      warnUntil = now + 300;
    } else if (now >= warnUntil) obstacleNow = null;
    const on = now < warnUntil && f.mode === 'wingsuit' && !cine;
    if (!!warnEl.__c_on !== on) keepDirty = true;
    cls(warnEl, 'on', on);
  }
  const KEY_TOKEN = /\b(Shift\s*\+\s*[A-Z](?:\s*(?:\/|or)\s*[A-Z](?![a-z]))?|Right-drag|Space|Shift|Enter|Esc|Tab|LT|RT|LB|RB|L1|R1|L2|R2|ZL|ZR|Stick [↑↓←→]|Tilt [↑↓←→]|Swipe [↑↓←→]|JUMP|WINGS|TUCK|CANOPY|[A-Z](?![a-z]))(?=[\s,.:·)]|$)/g;
  function chipOne(m) {
    return '<kbd class="wl-k' + (m.length > 1 && /^(LT|RT|LB|RB|L1|R1|L2|R2|ZL|ZR|Stick)/.test(m) ? ' pad' : '') + '">' + m + '</kbd>';
  }
  function chipText(t) {
    return esc(modern(t)).replace(KEY_TOKEN, (m) => {
      const c = /^Shift\s*\+\s*([A-Z])(?:\s*(?:\/|or)\s*([A-Z]))?$/.exec(m);
      if (c) return chipOne('Shift') + '<i class="wl-plus">+</i>' + chipOne(c[1]) + (c[2] ? chipOne(c[2]) : '');
      return chipOne(m);
    });
  }
  function modern(t) {
    return String(t == null ? '' : t)
      .replace(/\b(Q or E|Q and E|Q\/E|Q, E)\b/g, 'Shift + A or D')
      .replace(/\bSpace (when|at) OPEN CANOPY/g, 'E $1 OPEN CANOPY')
      .replace(/\bF \+ S\b/g, 'Space + S')
      .replace(/\bF and S\b/g, 'Space and S')
      .replace(/\bhold F\b/gi, (m) => (m[0] === 'H' ? 'Hold' : 'hold') + ' Space')
      .replace(/\bF(?=[\s,.:]|$)(?![a-z])/g, 'Space');
  }
  const TIPS_KEY = 'wl.tips';
  let tips = null;
  function tipsGet() {
    if (tips) return tips;
    try { tips = JSON.parse(localStorage.getItem(TIPS_KEY) || '{}') || {}; } catch (_) { tips = {}; }
    if (typeof tips !== 'object') tips = {};
    return tips;
  }
  function tipsBump(id) {
    const t = tipsGet();
    t[id] = (t[id] || 0) + 1;
    try { localStorage.setItem(TIPS_KEY, JSON.stringify(t)); } catch (_) {}
  }
  let inputRef = null;
  function inputOf() {
    if (inputRef) return inputRef;
    try { return window.__wingsuit && window.__wingsuit.input ? window.__wingsuit.input : null; } catch (_) { return null; }
  }
  const tip = { id: '', html: '', until: 0, hold: 0, doneAt: 0, quietUntil: 0, shownRun: new Set(), cond: {}, runKey: '' };
  function tipShow(id, html, secs) {
    tip.id = id; tip.html = html; tip.until = performance.now() + secs * 1000; tip.hold = 0; tip.doneAt = 0;
    tip.shownRun.add(id);
  }
  let exitDoneAt = 0;
  function exitTech(line) {
    if (!line) return '';
    if (line.exitTech) return line.exitTech;
    const h = String(line.exitHint || '') + ' ' + String(line.missHint || '');
    return /\b(F|Space)\b[^.]*\bS\b|(F|Space) \+ S|(F|Space) and S/.test(h) ? 'float' : '';
  }
  function lookNote() {
    if ((tipsGet().look || 0) >= 2) return;
    tipsBump('look');
    showChip('Mouse looks around', 'Steer with W A S D', 3200);
  }
  function tipDone() {
    if (!tip.id || tip.doneAt) return;
    tipsBump(tip.id);
    tip.doneAt = performance.now();
  }
  function heldFor(key, on, dt, need) {
    tip.cond[key] = on ? (tip.cond[key] || 0) + dt : 0;
    return tip.cond[key] >= need;
  }
  function updateTips(ctx, run, f, dt) {
    const now = performance.now();
    const rk = (run && run.line ? run.line.id : '') + ':' + (lastJumpAt | 0);
    if (rk !== tip.runKey) { tip.runKey = rk; tip.shownRun.clear(); tip.cond = {}; tip.id = ''; exitDoneAt = 0; }
    if (tip.id === 'exit' && !exitDoneAt && (tip.doneAt || f.glide >= 2 && f.glide < 20)) exitDoneAt = (f.time || 0) + 0.5;
    const inp = inputOf();
    const roll = inp ? Math.abs(inp.roll || 0) : 0;
    const pitch = inp ? inp.pitch || 0 : 0;
    const wingIn = inp && typeof inp.wing === 'number' ? inp.wing : f.wing;
    const inv = !!(inp && inp.invertPitch);
    const it = (g, t) => '<span class="ci">' + g + esc(t) + '</span>';
    if (tip.id) {
      let done = false;
      if (tip.id === 'steer' || tip.id === 'csteer') done = heldFor('d', roll > 0.4, dt, 0.4);
      else if (tip.id === 'dive') done = heldFor('d', pitch < -0.4, dt, 0.5);
      else if (tip.id === 'pull') done = heldFor('d', pitch > 0.4, dt, 0.5);
      else if (tip.id === 'float') done = heldFor('d', wingIn > 0.9, dt, 1);
      else if (tip.id === 'fold') done = heldFor('d', wingIn < 0.3, dt, 1);
      if (done) tipDone();
      const endAt = tip.doneAt ? tip.doneAt + 250 : tip.until;
      if (tip.id === 'exit' && f.glide >= 2 && f.glide < 20 && (f.time || 0) > 1.5) tipDone();
      if (now > endAt || f.mode === 'landed' || f.mode === 'crashed' || (tip.id === 'csteer') !== (f.mode === 'canopy')) { tip.id = ''; tip.quietUntil = now + 2500; tip.cond = {}; }
      return;
    }
    if (now < tip.quietUntil || cine || cueEl.__c_on || warnEl.__c_on) return;
    const seen = (id) => tip.shownRun.has(id) || (tipsGet()[id] || 0) >= 2;
    const t = f.time || 0;
    const line = lineOf(ctx, run);
    if (f.mode === 'wingsuit') {
      const tech = line ? exitTech(line) : freeNow ? 'float' : '';
      if (tech === 'float' && !seen('exit') && t >= 0.6 && t < 8 && !(f.glide >= 2 && f.glide < 20)) { tipShow('exit', it(glyph('open') + '<i class="wl-plus">+</i>' + glyph('flare'), 'hold · catch the air'), 7.4 - Math.min(6.8, t)); return; }
      const steerFrom = tech === 'float' ? Math.max(2, exitDoneAt || 6) : tech === 'fall' ? 3 : 2;
      if (!seen('steer') && t >= steerFrom && t < steerFrom + 8) { tipShow('steer', it(glyph('steer'), line ? 'steer to the ring' : 'steer'), 8); return; }
      const ringDecided = !line || (run.passed && run.passed[0] != null) || run.next > 0;
      const g = line && run.nextGate ? run.nextGate() : null;
      if (g && f.pos && t > 12 && ringDecided) {
        const hd = Math.hypot(g.x - f.pos.x, g.z - f.pos.z);
        const gl = f.glide > 0.5 && f.glide < 20 ? f.glide : 2.5;
        const pred = f.pos.y - hd / gl;
        if (!seen('dive') && heldFor('w-dive', g.y < pred - 25 && hd > 60, dt, 1.5)) { tipShow('dive', it(inv ? glyph('pull') : glyph('dive'), 'dive'), 6); tip.cond = {}; return; }
        if (!seen('pull') && heldFor('w-pull', g.y > pred + 25 && hd > 60, dt, 1.5)) { tipShow('pull', it(inv ? glyph('dive') : glyph('pull'), 'pull up'), 6); tip.cond = {}; return; }
        const kmh = f.vel ? f.vel.length() * 3.6 : 0;
        if (!seen('fold') && kmh < 110 && g.y < f.pos.y - 60 && hd > 80) { tipShow('fold', it(glyph('fold'), 'hold to fold and dive'), 6); return; }
      }
      if (!seen('float') && t > 12 && ringDecided && heldFor('w-float', needEl.__c_warn === true, dt, 2)) { tipShow('float', it(glyph('open'), 'hold to glide farther'), 6); tip.cond = {}; return; }
      const c = run && run.line ? run.combo : null;
      if (!seen('prox') && heldFor('w-prox', !!(c && c.active) && (f.agl || 0) > 40, dt, 1) && t > 10) { tipShow('prox', '<span class="ci">Stay close to the rock: the combo multiplies your points</span>', 3); tipsBump('prox'); return; }
    } else if (f.mode === 'canopy') {
      if (!seen('csteer') && canopyAt && now - canopyAt > 1000 && line) { tipShow('csteer', it(glyph('steer'), 'steer to the target'), 4); return; }
    }
  }
  let lastJumpAt = 0;
  let canopyAt = 0;
  function updateCoach(ctx, run, f) {
    let t = null;
    try { t = run && run.tutor ? run.tutor : null; } catch (_) { t = null; }
    if (!t && tip.id && ctx.screen === 'play' && !cine) {
      const on2 = true;
      putHtml(coachT, tip.html);
      put(coachN, '');
      disp(coachP, 'none');
      disp(coachNote, 'none');
      if (!!coach.__c_on !== on2) keepDirty = true;
      cls(coach, 'on', !tip.doneAt);
      root.classList.toggle('wl-coach-root', !tip.doneAt);
      return;
    }
    const on = !!(t && (t.line || t.text)) && ctx.screen === 'play' && !cine && f.mode !== 'landed' && f.mode !== 'crashed' && (ctx.timeScale == null || ctx.timeScale > 0.6);
    if (on) {
      putHtml(coachT, chipText(t.line || t.text));
      put(coachN, t.total ? 'First flight · ' + t.n + ' / ' + t.total : '');
      const pr = Number.isFinite(t.progress) ? Math.max(0, Math.min(1, t.progress)) : null;
      disp(coachP, pr == null ? 'none' : '');
      if (pr != null) tf(coachPi, 'scaleX(' + pr.toFixed(3) + ')');
      const note = performance.now() < coachNoteUntil ? coachNoteText : (t.note || '');
      putHtml(coachNote, note ? chipText(note) : '');
      disp(coachNote, note ? '' : 'none');
    }
    if (!!coach.__c_on !== on) keepDirty = true;
    cls(coach, 'on', on);
    root.classList.toggle('wl-coach-root', on);
  }

  function setVisible(on) {
    visible = !!on;
    wrap.classList.toggle('wl-off', !visible);
    keepDirty = true;
  }

  let resHandlers = null;
  let resButtons = [];
  let resFocus = 0;
  let countRaf = 0;
  let resShownAt = 0;

  function paintFocus() {
    resButtons.forEach((b, i) => b.classList.toggle('focus', i === resFocus));
  }

  const FFBEST_KEY = 'wl.ffBest';
  function freeBest(s) {
    const id = s.freeExit || s.exitId || s.lineName || 'free';
    let all = {};
    try { all = JSON.parse(localStorage.getItem(FFBEST_KEY) || '{}') || {}; } catch (_) { all = {}; }
    if (typeof all !== 'object' || !all) all = {};
    const r = all[id] && typeof all[id] === 'object' ? all[id] : { best: 0, runs: 0, seasons: {} };
    if (s.__ffSaved) return { best: r.best || 0, isBest: !!s.__ffIsBest };
    const total = Math.max(0, Math.round(s.total || 0));
    r.runs = (r.runs || 0) + 1;
    let isBest = false;
    if (!s.crashed && total > (r.best || 0)) { r.best = total; isBest = true; }
    if (!s.crashed && s.season) { r.seasons = r.seasons || {}; if (total > (r.seasons[s.season] || 0)) r.seasons[s.season] = total; }
    const bm = s.bestCombo || s.bestMult || 0;
    if (bm > (r.bestCombo || 0)) r.bestCombo = bm;
    all[id] = r;
    try { localStorage.setItem(FFBEST_KEY, JSON.stringify(all)); } catch (_) {}
    s.__ffSaved = true;
    s.__ffIsBest = isBest;
    return { best: r.best || 0, isBest };
  }

  function crashTitle(s) {
    const r = s.reason || (lastFlyer && lastFlyer.result && lastFlyer.result.reason) || (lastFlyer && lastFlyer.crash && lastFlyer.crash.surface) || '';
    if (s.out || r === 'out') return 'Out of the valley';
    if (r === 'tree') return 'Tree strike';
    if (r === 'canopy') return 'Hard landing';
    if (r === 'building' || r === 'roof') return 'Building strike';
    if (r === 'bridge') return 'Bridge strike';
    if (r === 'cable' || r === 'wire') return 'Wire strike';
    if (r === 'tower' || r === 'pylon' || r === 'mast') return 'Pylon strike';
    if (r === 'cabin' || r === 'chair') return 'Cable car strike';
    if (r === 'train') return 'Train strike';
    return 'Impact';
  }

  function showResults(data, handlers) {
    hideResults();
    const s = data || {};
    resHandlers = handlers || {};
    const keys = Object.assign({}, DEFAULT_KEYS, s.keys || {});
    const crashed = !!s.crashed;
    const free = !!s.free;
    const medal = s.medal || null;
    const tree = !!s.treeLanding || !!(lastFlyer && lastFlyer.result && lastFlyer.result.tree && !crashed);
    const sn = s.season || lastSeason;
    let title, sub, icon, iconCls;
    const bits0 = [];
    if (crashed) {
      title = crashTitle(s);
      const dropC = free && !!(s.drop || s.dropPick || s.freeExit === 'drop');
      sub = (free ? (dropC ? String(s.exitName || s.lineName || 'Drop') : 'Free flight') + ' · ' : '') + (s.impactKmh ? s.impactKmh + ' km/h · ' : '') + fmtTime(s.time || 0) + (free ? ' · half the points kept' : ' · run not scored');
      icon = CRASH_SVG; iconCls = 'crash';
    } else if (free) {
      title = tree ? 'Tree landing' : 'Landed';
      const dropRun = !!(s.drop || s.dropPick || s.freeExit === 'drop');
      const fc = Number.isFinite(s.foundCount) ? s.foundCount : Array.isArray(s.found) ? s.found.length : null;
      sub = (dropRun ? String(s.exitName || s.lineName || 'Drop') : 'Free flight') + ' · ' + fmtTime(s.time || 0) + (s.trickCount ? ' · ' + s.trickCount + (s.trickCount === 1 ? ' trick' : ' tricks') : '') + (fc != null && s.poiTotal ? ' · ' + fc + ' / ' + s.poiTotal + ' places' : '');
      icon = LAND_SVG; iconCls = 'land';
    } else {
      title = s.tutorial ? 'First flight complete' : medal ? MEDAL_NAME[medal] : tree ? 'Tree landing' : 'Landed';
      if (s.tutorial && medal) bits0.push(MEDAL_NAME[medal] + ' medal');
      const bits = bits0;
      if (medal && tree) bits.push('Tree landing');
      if (s.landDist != null && !tree) bits.push(Math.round(s.landDist) + ' m from the target');
      bits.push(fmtTime(s.time || 0));
      sub = bits.join(' · ');
      icon = medal ? MEDAL_SVG : LAND_SVG; iconCls = medal || 'land';
    }
    const card = el('div', 'wl-card', res);
    const head = el('div', 'wl-head', card);
    el('div', 'wl-mdl ' + iconCls, head, icon);
    const ht = el('div', 'wl-ht', head);
    const dropCard = free && !!(s.drop || s.dropPick || s.freeExit === 'drop');
    el('div', 'wl-lbl', ht).textContent = (dropCard ? 'Drop anywhere' : s.lineName || '') + (sn ? ' · ' + (SEASON_LABEL[sn] || sn) : '') + (s.practice ? ' · practice' : '');
    el('div', 'wl-title', ht).textContent = title;
    el('div', 'wl-sub', ht).textContent = sub;
    const mdlEl = head.firstChild;
    if (s.medal && !crashed) mdlEl.classList.add('pre');
    if (s.tip) el('div', 'wl-tip', card, chipText(String(s.tip)));
    if (crashed && s.far && s.far.of) {
      const fr = el('div', 'wl-far', card);
      el('span', 'wl-lbl', fr).textContent = 'Furthest yet';
      el('b', '', fr).textContent = 'gate ' + Math.max(0, s.far.gates || 0) + ' of ' + s.far.of;
      if (s.far.isNew) { const t = el('span', 'wl-tag on', fr); t.textContent = 'NEW'; }
    }
    if (crashed && !free) card.classList.add('folded');
    const body = el('div', 'wl-body', card);
    const rowsEl = el('div', 'wl-rows', body);
    const tilesEl = el('div', 'wl-tiles', rowsEl);
    const rows = Array.isArray(s.rows) ? s.rows : [];
    const topPts = rows.reduce((a, r) => Math.max(a, r.pts || 0), 0);
    const rowEls = rows.map((r) => {
      const e = el('div', 'wl-r' + (r.pts < 0 ? ' neg' : r.pts ? (r.pts === topPts && topPts > 0 ? ' hot' : '') : ' zero'), tilesEl);
      el('div', 'ic', e, RES_ICONS[r.key] || RES_ICONS[RES_KEY_OF[String(r.label || '').toLowerCase()]] || RES_ICONS.obj);
      el('b', '', e).textContent = r.pts < 0 ? '−' + fmt(-r.pts) : fmt(r.pts);
      const lb = el('div', 'lb', e);
      el('span', '', lb).textContent = r.label;
      if (r.detail) el('i', '', lb).textContent = r.detail;
      return e;
    });
    const totalEl = el('div', 'wl-total' + (crashed && !free ? ' void' : ''), rowsEl, '<span>Total</span><b>0</b>');
    const totalNum = totalEl.lastElementChild;
    const side = el('div', 'wl-side', body);
    const m = s.medals;
    let fillEl = null;
    const marks = [];
    if (m && !free && s.medalRule === 'outcome') {
      const mt = el('div', 'wl-mt', side);
      el('div', 'wl-lbl', mt).textContent = 'Medals';
      const list = el('div', 'wl-objs', mt);
      const ranks = { bronze: 1, silver: 2, gold: 3 };
      for (const k of ['gold', 'silver', 'bronze']) {
        const got = !crashed && medal && ranks[medal] >= ranks[k];
        const r = el('div', 'wl-obj' + (got ? ' done seen' : ''), list);
        r.style.setProperty('--mc', 'var(--' + k + ')');
        el('span', '', r).textContent = MEDAL_NAME[k] + ' · ' + (OUTCOME_TEXT[k] || '');
      }
      const h = el('div', 'wl-mt-hint', mt);
      h.textContent = crashed ? 'Land the canopy to score' : s.nextMedal && s.nextMedal.text ? 'Next: ' + s.nextMedal.text : 'Top medal on this line';
    } else if (m && !free) {
      const mt = el('div', 'wl-mt', side);
      el('div', 'wl-lbl', mt).textContent = 'Medals';
      const bar = el('div', 'wl-mt-bar', mt);
      fillEl = el('div', 'wl-mt-fill', bar);
      const top = m.gold * 1.2;
      for (const k of ['bronze', 'silver', 'gold']) {
        const mm = el('div', 'wl-mt-m', bar, '<i><b>' + MEDAL_NAME[k] + '</b>' + fmt(m[k]) + '</i>');
        mm.style.left = (m[k] / top * 100).toFixed(2) + '%';
        mm.style.setProperty('--c', 'var(--' + k + ')');
        marks.push({ el: mm, at: m[k] });
      }
      fillEl.dataset.top = String(top);
      const h = el('div', 'wl-mt-hint', mt);
      if (crashed) h.textContent = 'Land the canopy to score';
      else if (s.qualified === false) h.textContent = 'Fly ' + (s.medalGates || 0) + ' of ' + (s.gateTotal || 0) + ' gates for a medal';
      else if (s.nextMedal && s.nextMedal.text) h.textContent = String(s.nextMedal.text);
      else if (s.nextMedal) h.textContent = fmt(s.nextMedal.need) + ' more for ' + s.nextMedal.medal;
      else h.textContent = 'Top medal on this line';
    }
    if (free) {
      const fb = Number.isFinite(s.best) ? { best: s.best, isBest: !!s.isBest } : freeBest(s);
      if (!Number.isFinite(s.best) && fb.isBest && !crashed && (s.total || 0) > 0) s.isBest = true;
      const b = el('div', 'wl-best', side);
      el('span', 'wl-lbl', b).textContent = 'Best' + (s.exitName || s.lineName ? ' · ' + (s.exitName || s.lineName) : '');
      el('b', '', b).textContent = fb.best ? fmt(fb.best) : '–';
      const tag = el('span', 'wl-tag', b);
      tag.textContent = 'NEW BEST';
      if (fb.isBest && !crashed) tag.dataset.show = '1';
      const facts = [];
      const bc = Number.isFinite(s.bestMult) && s.bestMult > 1 ? s.bestMult : Number.isFinite(s.bestCombo) && s.bestCombo > 1 && s.bestCombo <= 9 ? s.bestCombo : 0;
      if (s.topKmh) facts.push(['speed', 'Top speed', Math.round(s.topKmh) + ' km/h']);
      if (bc) facts.push(['combo', 'Best combo', 'x' + bc + (Number.isFinite(s.longestChain) && s.longestChain > 1 ? ' · ' + Math.round(s.longestChain) + ' s' : '')]);
      const ts = typeof s.topStyle === 'string' ? s.topStyle : s.style && s.style.label ? s.style.label : '';
      if (ts) facts.push(['style', 'Top style', ts]);
      if (Number.isFinite(s.closest)) facts.push(['prox', 'Closest pass', Math.max(1, Math.round(s.closest)) + ' m']);
      if (!crashed && Number.isFinite(s.landSpotDist)) facts.push(['land', 'Landing spot', s.onSpot ? 'On it · ' + Math.max(0, s.landSpotDist) + ' m' : s.landSpotDist + ' m away', s.onSpot]);
      if (facts.length) {
        const fx = el('div', 'wl-stats', side);
        for (const [ik, lb, v, hl] of facts.slice(0, 6)) {
          const st = el('div', 'wl-st' + (hl ? ' hl' : ''), fx);
          el('div', 'ic', st, RES_ICONS[ik] || RES_ICONS.obj);
          el('b', '', st).textContent = v;
          el('span', '', st).textContent = lb;
        }
      }
      const finds = Array.isArray(s.newFinds) ? s.newFinds : [];
      const fc = Number.isFinite(s.foundCount) ? s.foundCount : Array.isArray(s.found) ? s.found.length : null;
      if (finds.length || (fc != null && s.poiTotal)) {
        const ob = el('div', 'wl-mt', side);
        el('div', 'wl-lbl', ob).textContent = 'Places' + (fc != null && s.poiTotal ? ' · ' + fc + ' / ' + s.poiTotal : '');
        const list = el('div', 'wl-finds', ob);
        for (const nm of finds.slice(0, 4)) { const r = el('div', 'f', list); el('span', '', r).textContent = typeof nm === 'string' ? nm : nm && nm.name || ''; el('em', '', r).textContent = 'new'; }
        if (!finds.length) el('div', 'wl-mt-hint', ob).textContent = 'No new places this flight: try another line along the walls';
      }
    }
    if (!free && s.best != null) {
      const b = el('div', 'wl-best', side);
      el('span', 'wl-lbl', b).textContent = 'Best';
      el('b', '', b).textContent = s.best ? fmt(s.best) : '–';
      const tag = el('span', 'wl-tag', b);
      tag.textContent = 'NEW BEST';
      if (s.isBest) tag.dataset.show = '1';
      if (s.newMedal) {
        const t2 = el('span', 'wl-tag gold', b);
        t2.textContent = 'NEW ' + String(MEDAL_NAME[s.newMedal] || s.newMedal).toUpperCase();
        t2.dataset.show = '1';
      }
    }
    resLineId = s.lineId || null;
    if (Array.isArray(s.suits) && s.suits.length && !crashed) {
      const su = el('div', 'wl-best', side);
      el('span', 'wl-lbl', su).textContent = 'Suit unlocked';
      el('b', '', su).innerHTML = s.suits.map((x) => esc(x.name || suitName(x.id)) + swatch(x.id)).join(', ');
      const t3 = el('span', 'wl-tag gold on', su);
      t3.textContent = 'NEW SUIT';
    }
    if (s.landed && !crashed) tipsBump('_landed');
    if (og) { const ogBox = el('div', 'wl-og', side); ogBox.style.display = 'none'; }
    const objs = Array.isArray(s.objectives) ? s.objectives : [];
    if (objs.length && !free) {
      const ob = el('div', 'wl-mt', side);
      el('div', 'wl-lbl', ob).textContent = 'Goals';
      const list = el('div', 'wl-objs', ob);
      const fresh = new Set(s.newObjectives || []);
      for (const o of objs) {
        const kept = o.done && !crashed;
        const r = el('div', 'wl-obj' + (kept ? ' done' : o.ever ? ' ever' : '') + (kept && !fresh.has(o.id) ? ' seen' : ''), list);
        el('span', '', r).textContent = o.text;
      }
    }
    let pil = null;
    const P = s.pilot && typeof s.pilot === 'object' && s.pilot.rank ? s.pilot : null;
    if (P) {
      const box = el('div', 'wl-pilot', card);
      const ph = el('div', 'ph', box);
      el('span', 'wl-lbl', ph).textContent = 'Pilot';
      const rk = el('span', 'rk', ph);
      const up = el('span', 'up', ph);
      up.textContent = 'RANK UP';
      const xp = el('span', 'xp', ph);
      xp.textContent = '+' + fmt(P.gained || 0) + ' XP';
      const bar = el('div', 'bar', box);
      const baseEl = el('u', '', bar);
      const gainEl = el('i', '', bar);
      const pn = el('div', 'pn', box);
      const parts = Array.isArray(P.parts) ? P.parts.filter((x) => x && x.xp > 0) : [];
      if (parts.length) el('div', 'pp', box, parts.slice(0, 7).map((x) => esc(x.label) + ' <b>+' + fmt(x.xp) + '</b>').join(' · '));
      const ru = P.rankUp || null;
      const fromName = ru ? ru.from : P.rank.name;
      rk.textContent = fromName;
      const nextTxt = (pr) => (pr.next ? fmt(P.xp) + ' / ' + fmt(pr.next.xp) + ' XP · next ' + pr.next.name : fmt(P.xp) + ' XP · top rank');
      pn.textContent = ru ? 'XP ' + fmt(P.before || 0) + ' → ' + fmt(P.xp) : nextTxt(P);
      const unl = ru && Array.isArray(ru.unlocks) && ru.unlocks.length ? ru.unlocks[0] : null;
      const wearRow = null;
      pil = { box, rk, baseEl, gainEl, pn, ru, P, nextTxt, wearRow, ranked: false, pb: Number.isFinite(P.progressBefore) ? P.progressBefore : 0, pa: Number.isFinite(P.progress) ? P.progress : 0 };
      tf(baseEl, 'scaleX(' + pil.pb.toFixed(3) + ')');
      tf(gainEl, 'scaleX(' + pil.pb.toFixed(3) + ')');
      if (unl && unl.id) {
        const wearFn = typeof resHandlers.wear === 'function' ? resHandlers.wear : () => { try { const f = window.__wingsuit && window.__wingsuit.front; if (f && f.wearSuit) f.wearSuit(unl.id); } catch (_) {} };
        resHandlers = Object.assign({}, resHandlers, { wear: () => { wearFn(unl.id); const b = resButtons.find((x) => x.dataset.k === 'wear'); if (b) { b.innerHTML = 'Wearing ' + esc(suitName(unl.id)); b.classList.add('done'); } sfx('uiClick'); return 'keep'; } });
        pil.wearId = unl.id;
      }
    }
    const btns = el('div', 'wl-btns', card);
    resButtons = [];
    const lens = s.replayHint || {};
    const nextLabel = free ? 'Next exit' : 'Next line';
    const isDrop = free && !!(s.drop || s.dropPick || s.freeExit === 'drop' || s.lineId === 'drop');
    const list = [['retry', isDrop ? 'Drop again' : 'Retry'], ['next', nextLabel], ['replay', 'Highlights'], ['replayFull', 'Full replay'], ['menu', 'Menu']];
    if (free && typeof resHandlers.exits === 'function') list.splice(2, 0, ['exits', isDrop ? 'New drop' : 'Pick exit']);
    if (s.offerGuide && typeof resHandlers.guide === 'function') list.unshift(['guide', 'Fly with the guide']);
    else if (!free && s.offerSolo && typeof resHandlers.solo === 'function') list.splice(1, 0, ['solo', 'Fly without the guide']);
    if (crashed && !free) list.push(['details', 'Details']);
    if (pil && pil.wearId) list.splice(1, 0, ['wear', 'Wear ' + suitName(pil.wearId), swatch(pil.wearId)]);
    if (crashed) resHandlers = Object.assign({}, resHandlers, { details: () => { card.classList.toggle('folded'); return 'keep'; } });
    let goalBtn = null;
    if (!crashed && s.tip && s.nextGoal && s.nextGoal.text === s.tip) {
      let F = null;
      try { F = window.__wingsuit && window.__wingsuit.front; } catch (_) { F = null; }
      let gi = null;
      try { gi = F && F.goalInfo ? F.goalInfo(s.nextGoal) : null; } catch (_) { gi = null; }
      const gfn = typeof resHandlers.goal === 'function' ? () => resHandlers.goal(s.nextGoal) : F && F.goal && gi ? () => F.goal(s.nextGoal) : null;
      if (gi && gfn) { list.unshift(['goal', gi.label, gi.sub ? ' <small>' + esc(gi.sub) + '</small>' : '']); resHandlers = Object.assign({}, resHandlers, { goal: gfn }); goalBtn = true; }
    }
    for (const [k, label, pre] of list) {
      const secs = (lens[k] > 0 ? ' <small>' + Math.round(lens[k]) + ' s</small>' : '') + (pre || '');
      const extra = k === 'next' && s.nextName ? ' <small>' + esc(s.nextName) + '</small>' : '';
      const b = el('button', 'wl-btn', btns, esc(label) + secs + extra + (keys[k] ? ' <kbd class="wl-k">' + esc(keys[k]) + '</kbd>' : ''));
      b.type = 'button';
      b.dataset.k = k;
      if (typeof resHandlers[k] !== 'function') { b.hidden = true; continue; }
      b.addEventListener('click', () => resultsAction(k));
      b.addEventListener('mouseenter', () => { resFocus = resButtons.indexOf(b); paintFocus(); });
      resButtons.push(b);
    }
    resFocus = 0;
    if (((s.medal && s.nextLineMedal === null) || (s.tutorial && !crashed)) && typeof resHandlers.next === 'function') { const ni = resButtons.findIndex((b) => b.dataset.k === 'next'); if (ni >= 0) resFocus = ni; }
    if (goalBtn) { const gi = resButtons.findIndex((b) => b.dataset.k === 'goal'); if (gi >= 0) resFocus = gi; }
    paintFocus();
    res.classList.add('on');
    root.classList.add('wl-res-root');
    resShownAt = performance.now();
    wrap.classList.add('wl-resmode');
    cls(hint, 'on', false);
    paintOg();
    sfx('results', { crashed, medal: medal || null });
    if (toastQueue.length && !toastTimer) setTimeout(() => { if (!toastTimer) nextToast(); }, 900);
    const t0 = performance.now();
    if (card.animate) card.animate([{ opacity: 0, translate: (-8 * U) + 'px 0' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' });
    rowEls.forEach((e, i) => {
      if (e.animate) e.animate([{ opacity: 0, transform: 'translateX(' + (-6 * U) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 160, delay: 100 + i * 30, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
      else e.style.opacity = '1';
    });
    const target = Math.max(0, Math.round(s.total || 0));
    const delay = 140 + rows.length * 30;
    const dur = 650;
    const tags = Array.from(side.querySelectorAll('.wl-tag'));
    let lastShown = -1;
    const top = fillEl ? Number(fillEl.dataset.top) : 1;
    function tick() {
      const now = performance.now();
      const k = Math.max(0, Math.min(1, (now - t0 - delay) / dur));
      const e = 1 - Math.pow(1 - k, 3);
      const val = crashed && !free ? 0 : Math.round(target * e);
      if (val !== lastShown) { lastShown = val; if (val > 0) sfx('countTick'); }
      totalNum.textContent = fmt(val);
      if (fillEl) fillEl.style.transform = 'scaleX(' + Math.min(1, val / top).toFixed(4) + ')';
      for (const mm of marks) mm.el.classList.toggle('hit', val >= mm.at && !crashed);
      if (pil) {
        const kk = Math.max(0, Math.min(1, (now - t0 - delay - 120) / (dur + 400)));
        const ee = 1 - Math.pow(1 - kk, 3);
        if (pil.ru) {
          if (ee < 0.55) { tf(pil.gainEl, 'scaleX(' + (pil.pb + (1 - pil.pb) * (ee / 0.55)).toFixed(3) + ')'); }
          else {
            if (!pil.ranked) { pil.ranked = true; pil.box.classList.add('ranked'); pil.rk.textContent = pil.ru.to; pil.pn.textContent = pil.nextTxt(pil.P); tf(pil.baseEl, 'scaleX(0)'); if (pil.wearRow) pil.wearRow.style.visibility = ''; sfx('rankUp', { rank: pil.ru.i }); }
            tf(pil.gainEl, 'scaleX(' + (pil.pa * ((ee - 0.55) / 0.45)).toFixed(3) + ')');
          }
        } else tf(pil.gainEl, 'scaleX(' + (pil.pb + (pil.pa - pil.pb) * ee).toFixed(3) + ')');
      }
      const pilDone = !pil || now - t0 - delay - 120 >= dur + 400;
      if (k < 1 || !pilDone) countRaf = requestAnimationFrame(tick);
      if (k >= 1 && !tick.done) {
        tick.done = true;
        for (const t of tags) if (t.dataset.show) t.classList.add('on');
        if (s.isBest && !crashed) sfx('record');
        if (s.medal && !crashed) { mdlEl.classList.remove('pre'); mdlEl.classList.add('stamp'); sfx('medal', { medal: s.medal }); }
      }
      if (k >= 1 && pilDone) countRaf = 0;
    }
    countRaf = requestAnimationFrame(tick);
  }

  function resultVisitor(value, label) {
    if (!res.classList.contains('on')) return false;
    const side = res.querySelector('.wl-side');
    if (!side || side.querySelector('.wl-st.cow')) return false;
    let fx = side.querySelector('.wl-stats');
    if (!fx) fx = el('div', 'wl-stats', side);
    const st = el('div', 'wl-st hl wide cow', fx);
    el('div', 'ic', st, RES_ICONS.cow);
    el('b', '', st).textContent = value;
    el('span', '', st).textContent = label;
    return true;
  }
  function hideResults() {
    dropToasts();
    if (countRaf) cancelAnimationFrame(countRaf);
    countRaf = 0;
    res.classList.remove('on');
    root.classList.remove('wl-res-root');
    wrap.classList.remove('wl-resmode');
    res.textContent = '';
    resButtons = [];
    resHandlers = null;
  }

  function resultsAction(k) {
    const h = resHandlers && resHandlers[k];
    if (typeof h !== 'function') return false;
    if (k === 'details' || k === 'wear') { h(); return true; }
    hideResults();
    h();
    return true;
  }

  function resultsKey(code) {
    if (!res.classList.contains('on')) return false;
    pollDevice(performance.now());
    if (code === 'ArrowLeft' || code === 'ArrowUp' || code === 'KeyA' || code === 'KeyW') { if (resButtons.length) { resFocus = (resFocus + resButtons.length - 1) % resButtons.length; paintFocus(); } return true; }
    if (code === 'ArrowRight' || code === 'ArrowDown' || code === 'KeyD' || code === 'KeyS') { if (resButtons.length) { resFocus = (resFocus + 1) % resButtons.length; paintFocus(); } return true; }
    const since = performance.now() - resShownAt;
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (since < 700) return true; const b = resButtons[resFocus]; return b ? resultsAction(b.dataset.k) : false; }
    if (code === 'KeyU') return resultsAction('wear');
    if (code === 'KeyR') return resultsAction('retry');
    if (code === 'KeyN') return resultsAction('next');
    if (code === 'KeyG') return resButtons.some((b) => b.dataset.k === 'solo') ? resultsAction('solo') : resultsAction('guide');
    if (code === 'KeyV') return resultsAction('replay');
    if (code === 'KeyF') return resultsAction('replayFull');
    if (code === 'Escape' || code === 'Backspace') return resultsAction('menu');
    return false;
  }

  function reset() {
    clearPopups();
    clearFeed();
    hideDisc();
    deployCued = false;
    keepDirty = true;
    lastMode = null;
    pipKey = '';
    objKey = '';
    hintKind = '';
    cls(hint, 'on', false);
  }

  function setLite(on) { cls(wrap, 'wl-lite', !!on); }

  return {
    update,
    setLite,
    popup,
    showResults,
    resultVisitor,
    hideResults,
    resultsKey,
    resultsAction,
    reset,
    hint: showHint,
    attachInput(i) { inputRef = i || null; },
    attachAudio(a) { audioRef = a || null; },
    attachGhost(g) { ghostRef = g || null; },
    attachFree(ff) { ffAttached = ff || null; },
    get cue() {
      if (!visible || res.classList.contains('on') || cine) return null;
      if (warnEl.__c_on && obstacleNow) return { name: 'obstacle', kind: obstacleNow.kind, urgency: obstacleNow.t < 1.5 ? 1 : 0 };
      if (warnEl.__c_on) return { name: warnKind === 'TURN' ? 'turn' : 'pullup', urgency: 1 };
      if (cueLatched && cueEl.__c_on) return { name: 'canopy', urgency: cueUrgent || cueAglNow < 40 ? 1 : 0 };
      if (preCue && cueEl.__c_on) return { name: 'lastring', urgency: 0 };
      return null;
    },
    locationCard,
    cinematic,
    attachOg,
    toast,
    lookNote,
    setVisible(on) { hiddenByUser = !on; setVisible(on); },
    setQuality(level) { quality = level | 0; },
    get resultsOpen() { return res.classList.contains('on'); },
    get focusedAction() { const b = resButtons[resFocus]; return b ? b.dataset.k : null; },
    el: wrap
  };
}
