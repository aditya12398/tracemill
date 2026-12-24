/** Work › Cost: the tokens and time Sankeys (board 6). No boxes; numbers regular weight. */
export const COST_STYLE = `
.tm-cost .tm-page-top { align-items: flex-start; margin-bottom: 12px; }
.tm-cost .tm-stats { margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid var(--hairline); }
.tm-cost .tm-page-hero { margin-bottom: 0; }
.tm-cost-views { display: flex; gap: 24px; }
.tm-cost-view { padding-bottom: 6px; border-bottom: 3px solid transparent; font-size: var(--fs-row); color: var(--muted); text-decoration: none; }
.tm-cost-view.active { font-weight: 700; color: var(--accent); border-bottom-color: var(--accent); }
.tm-cost-view:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

.tm-sk { --sk-lab0: 240px; --sk-lab2: 248px; --sk-bar: 14px; --sk-cols: var(--sk-lab0) var(--sk-bar) minmax(0, 1fr) var(--sk-bar) minmax(0, 1fr) var(--sk-bar) var(--sk-lab2); }
.tm-sk-time { --sk-lab0: 290px; }
.tm-sk-head { display: grid; grid-template-columns: var(--sk-cols); align-items: baseline; margin-bottom: 14px; }
.tm-sk-title { margin: 0; font-size: var(--fs-row); font-weight: 700; color: var(--ink); }
.tm-sk-title.c0 { grid-column: 1; }
.tm-sk-hint { grid-column: 2 / 4; display: flex; gap: 20px; align-items: baseline; font-size: var(--fs-body); color: var(--muted); }
.tm-sk-title.c1 { grid-column: 4 / 6; }
.tm-sk-title.c2 { grid-column: 6 / 8; }
.tm-sk-showall { background: none; border: 0; padding: 0; font: inherit; font-weight: 600; color: var(--accent); cursor: pointer; }

.tm-sk-plot { display: grid; grid-template-columns: var(--sk-cols); grid-template-rows: minmax(0, 1fr); height: clamp(360px, calc(100vh - var(--hdr-h) - 330px), 1200px); }
.tm-sk-plot > * { position: relative; min-width: 0; }
.tm-sk-rib { position: absolute; inset: 0; display: block; width: 100%; height: 100%; overflow: visible; }
.tm-sk-bar { position: absolute; left: 0; right: 0; min-height: 3px; background: var(--node-outline); }
.tm-sk-bar.tone-accent { background: var(--accent); } .tm-sk-bar.tone-edge { background: var(--asagi); } .tm-sk-bar.tone-warn { background: var(--warn); }
.tm-sk-bar.tone-muted { background: var(--muted); } .tm-sk-bar.tone-end { background: var(--end-pill); } .tm-sk-bar.tone-ink { background: var(--ink); }
.tm-sk-bar.tone-node { background: var(--node-outline); } .tm-sk-bar.tone-good { background: var(--good); } .tm-sk-bar.tone-bad { background: var(--bad); }
.tm-sk-bar.faded { opacity: 0.25; }
.tm-sk-bar.kept { min-height: 2px; }

.tm-sk-band { fill: var(--node-outline); opacity: 0.3; }
.tm-sk-band.healthy { fill: var(--good); opacity: 0.16; }
.tm-sk-band.warn { fill: var(--warn); opacity: 0.5; }
.tm-sk-band.warn-soft { fill: var(--warn); opacity: 0.34; }
.tm-sk-band.bad { fill: var(--bad); opacity: 0.55; }
.tm-sk-band.faded { fill: var(--node-outline); opacity: 0.13; }
.tm-sk-band.kept.warn, .tm-sk-band.kept.warn-soft, .tm-sk-band.kept.bad { opacity: 0.62; }
.tm-sk.picked .kept { animation: tm-sk-in 220ms ease-out backwards; }
@keyframes tm-sk-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .tm-sk.picked .kept { animation: none; } }

.tm-sk-lab1 { position: absolute; inset: 0; pointer-events: none; }
.tm-sk-label { position: absolute; left: 0; right: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; pointer-events: auto; }
.tm-sk-lab1 .tm-sk-label { text-shadow: 0 0 3px var(--page), 0 0 6px var(--page); }
.tm-sk-lab1 .tm-sk-label, .tm-sk-lab2 .tm-sk-label { left: 14px; right: auto; max-width: calc(100% - 14px); }
.tm-sk-node { display: grid; justify-items: start; gap: 2px; padding: 0; background: none; border: 0; font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
.tm-sk-node:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.tm-sk-share { font-size: var(--fs-num-sm); font-weight: 400; line-height: 1.1; }
.tm-sk-name { font-size: var(--fs-row); font-weight: 600; overflow-wrap: anywhere; }
.tm-sk-meta { font-size: var(--fs-label); color: var(--muted); }
.tm-sk-node:hover .tm-sk-name { text-decoration: underline dotted var(--accent); text-underline-offset: 4px; }
.tm-sk-node.picked .tm-sk-name { font-weight: 700; color: var(--accent); text-decoration: underline solid var(--accent) 2px; text-underline-offset: 5px; }
.tm-sk-node.empty, .tm-sk-node.empty .tm-sk-share { color: var(--muted); }
.tm-sk-node.compact { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; }
.tm-sk-node.compact .tm-sk-share { font-size: var(--fs-row); min-width: 40px; }
.tm-sk-node.compact .tm-sk-name { font-size: var(--fs-body); }
.tm-sk-see { font-size: var(--fs-body); font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-sk-see:hover { text-decoration: underline; }

.tm-cost-note { display: flex; align-items: baseline; gap: 8px; margin: 14px 0 0; font-size: var(--fs-body); color: var(--ink); }
.tm-cost-note .tm-tone-dot { align-self: center; }
.tm-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
@media (max-width: 1100px) { .tm-sk { --sk-lab0: 180px; --sk-lab2: 180px; } .tm-sk-time { --sk-lab0: 200px; } }
`
