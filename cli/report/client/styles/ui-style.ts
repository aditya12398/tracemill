/** Shared v0.9.3 parts: answer header, meters, dumbbells, empty states, next links. No boxes, no all-caps. */
export const UI_STYLE = `
:root { --term-bg: #1F1C19; --term-ink: #EDE6D8; --term-muted: #A89E8E; --term-good: #A9BF70; --term-bad: #E8705A; --term-accent: #8FB3DE; --band-poor: #EBD3C9; --band-mid: #EFE3C4; --band-good: #DCE3CC; --track: #E7DFCD; --usual: #9A8F80; }
:root[data-theme="dark"] { --term-bg: #1F1C19; --term-ink: #EDE6D8; --term-muted: #A89E8E; --term-good: #A9BF70; --term-bad: #E8705A; --term-accent: #8FB3DE; --band-poor: #46271f; --band-mid: #3d3320; --band-good: #2f3624; --track: #3b352e; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --term-bg: #1F1C19; --term-ink: #EDE6D8; --term-muted: #A89E8E; --term-good: #A9BF70; --term-bad: #E8705A; --term-accent: #8FB3DE; --band-poor: #46271f; --band-mid: #3d3320; --band-good: #2f3624; --track: #3b352e; } }
.tm-answer { margin: 4px 0 20px; }
.tm-answer-q { margin: 0 0 4px; font-size: var(--fs-label); color: var(--muted); }
.tm-answer-h { margin: 0; font-size: var(--fs-h1); line-height: 1.35; font-weight: 700; color: var(--ink); }
.tm-answer-sub { margin: 6px 0 0; font-size: var(--fs-label); color: var(--muted); }
.tm-meter-row { display: grid; grid-template-columns: 150px 40px 1fr; align-items: center; gap: 4px 14px; width: 100%; padding: 10px 0; background: transparent; border: 0; border-bottom: 1px solid var(--hairline); text-align: left; font: inherit; color: inherit; }
button.tm-meter-row { cursor: pointer; }
button.tm-meter-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-meter-row.selected .tm-meter-name { color: var(--accent); font-weight: 700; }
.tm-meter-head { display: flex; flex-direction: column; }
.tm-meter-name { font-size: var(--fs-row); font-weight: 500; }
.tm-meter-sub { font-size: var(--fs-label); color: var(--muted); }
.tm-meter-value { font: 400 var(--fs-h2) "IBM Plex Sans", system-ui, sans-serif; text-align: right; }
.tm-meter-missing { grid-column: 2 / span 2; font-size: var(--fs-label); color: var(--muted); }
.tm-meter-cell { display: flex; flex-direction: column; gap: 4px; }
.tm-meter-track { position: relative; display: flex; height: 10px; background: var(--track); border-radius: 2px; }
.tm-meter-track.banded { background: transparent; gap: 2px; }
.tm-band { height: 100%; }
.tm-band.poor { background: var(--band-poor); } .tm-band.mid { background: var(--band-mid); } .tm-band.good { background: var(--band-good); }
.tm-meter-usual { position: absolute; top: -3px; width: 2px; height: 16px; margin-left: -1px; background: var(--usual); }
.tm-meter-mark { position: absolute; top: -6px; width: 4px; height: 22px; margin-left: -2px; background: var(--ink); border-radius: 1px; }
.tm-meter-row.selected .tm-meter-mark { background: var(--accent); }
.tm-meter-delta { font-size: var(--fs-label); color: var(--muted); }
.tm-meter-delta.good { color: var(--good); } .tm-meter-delta.bad { color: var(--bad); }
.tm-db-row { display: grid; grid-template-columns: 200px 1fr 190px; align-items: center; gap: 16px; padding: 14px 0 22px; border-bottom: 1px solid var(--hairline); }
.tm-db-head { display: flex; flex-direction: column; }
.tm-db-name { font-size: var(--fs-row); font-weight: 600; }
.tm-db-sub { font-size: var(--fs-label); color: var(--muted); }
.tm-db-track { position: relative; height: 12px; }
.tm-db-track::before { content: ""; position: absolute; left: 0; right: 0; top: 5px; height: 1px; background: var(--hairline); }
.tm-db-line { position: absolute; top: 4px; height: 3px; border-radius: 2px; background: var(--node-outline); }
.tm-db-line.better { background: var(--good); } .tm-db-line.worse { background: var(--bad); }
.tm-db-dot { position: absolute; top: 0; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; }
.tm-db-dot.a { background: var(--muted); } .tm-db-dot.b { background: var(--accent); }
.tm-db-dot.a.ring { width: 18px; height: 18px; margin-left: -9px; top: -3px; background: transparent; border: 2px solid var(--muted); box-sizing: border-box; }
.tm-db-val { position: absolute; top: 15px; transform: translateX(-50%); font-size: var(--fs-label); white-space: nowrap; }
.tm-db-val.a { color: var(--muted); } .tm-db-val.b { color: var(--accent); font-weight: 700; }
.tm-db-verdict { display: grid; grid-template-columns: 10px 1fr; column-gap: 8px; align-items: center; }
.tm-db-vdot { width: 8px; height: 8px; border-radius: 50%; background: var(--node-outline); }
.tm-db-verdict.better .tm-db-vdot { background: var(--good); } .tm-db-verdict.worse .tm-db-vdot { background: var(--bad); }
.tm-db-vtext { font-size: var(--fs-label); font-weight: 600; }
.tm-db-vword { grid-column: 2; font-size: var(--fs-label); color: var(--muted); }
.tm-empty-state { margin: 8px 0 20px; }
.tm-empty-title { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: var(--fs-row); font-weight: 700; }
.tm-empty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--node-outline); flex: 0 0 auto; }
.tm-empty-body { margin: 0 0 0 16px; font-size: var(--fs-body); }
.tm-empty-hint { margin: 6px 0 0 16px; font-size: var(--fs-label); color: var(--muted); }
.tm-next-row { display: flex; flex-wrap: wrap; gap: 8px 32px; margin-top: 28px; padding-top: 16px; border-top: 1px solid var(--hairline); }
.tm-next { display: flex; gap: 10px; margin: 0; font-size: var(--fs-label); }
.tm-next-q { font-weight: 600; color: var(--ink); }
.tm-next-a { font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-next-a:hover { text-decoration: underline; }
.tm-next-a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-dotfield-wrap { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin: 10px 0 8px; }
.tm-dotfield { position: relative; max-width: 100%; }
.tm-dotfield-svg { display: block; max-width: 100%; height: auto; }
.tm-dotfield-dot { fill: none; stroke: var(--track); stroke-width: 1; }
.tm-dotfield-dot.good { fill: var(--good); stroke: var(--good); }
.tm-dotfield-dot.bad { fill: var(--bad); stroke: var(--bad); }
.tm-dotfield-dot.node { fill: var(--node-outline); stroke: var(--node-outline); }
.tm-dotfield-counts { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.tm-term { max-width: 760px; margin: 8px 0 14px; padding: 12px 16px 14px; background: var(--term-bg); color: var(--term-ink); border-radius: 8px; font: 14px/1.6 "IBM Plex Mono", ui-monospace, monospace; }
:root[data-theme="dark"] .tm-term { outline: 1px solid var(--hairline); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .tm-term { outline: 1px solid var(--hairline); } }
.tm-term-bar { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.tm-term-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--term-muted); opacity: 0.6; }
.tm-term-title { margin-left: 8px; font-size: 12px; color: var(--term-muted); }
.tm-term-line { white-space: pre-wrap; overflow-wrap: anywhere; }
.tm-term-seg.ink { color: var(--term-ink); } .tm-term-seg.muted { color: var(--term-muted); }
.tm-term-seg.good { color: var(--term-good); } .tm-term-seg.bad { color: var(--term-bad); } .tm-term-seg.accent { color: var(--term-accent); }
.tm-term-off { opacity: 0; }
.tm-term-action { margin-top: 12px; }
.tm-term-action[data-wait] { opacity: 0; }
.tm-term .tm-cmd-box { background: transparent; border: 0; border-top: 1px solid var(--term-muted); padding-left: 0; padding-right: 0; }
.tm-term .tm-cmd-code { color: var(--term-ink); background: transparent; }
.tm-term .tm-cmd-copy { border-color: var(--term-muted); color: var(--term-ink); }
`
