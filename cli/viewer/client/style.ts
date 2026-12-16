export const STYLE = `
:root {
  --page: #F6F1E7;
  --panel: #FBF8F1;
  --ink: #2D2926;
  --muted: #7A6F63;
  --hairline: #DDD2BD;
  --border: 1px solid #DDD2BD;
  --accent: #2F4B6E;
  --fail: #C8432B;
  --success: #6F8240;
  --warning: #B3841F;
  --node-outline: #CDBFA3;
  --problem: #C8432B;
  --focus: #2F4B6E;
  --space-4: 4px;
  --space-8: 8px;
  --space-12: 12px;
  --space-16: 16px;
  --space-24: 24px;
  --space-32: 32px;
  --key-col: 156px;
  --pitch-timeline: 68px;
  --pitch-kv: 24px;
  --pitch-agent: 40px;
  --pitch-finding: 96px;
}
html,body { height: 100%; margin: 0; }
body {
  background: var(--page);
  color: var(--ink);
  font: 400 14px/1.4 "IBM Plex Sans", system-ui, sans-serif;
}
* { box-sizing: border-box; }
h1 { margin: 0; font-size: 20px; font-weight: 600; }
h2 { margin: 0; font-size: 15px; font-weight: 600; }
.app { display: grid; height: 100vh; grid-template-rows: 64px 48px minmax(0, 1fr); overflow: hidden; }
.app > * { min-width: 0; }
.top { display: flex; align-items: center; gap: 16px; height: 64px; padding: 0 24px; border-bottom: 1px solid var(--hairline); }
.top h1 { flex: 0 0 auto; font-size: 18px; font-weight: 700; color: var(--ink); }
.subtitle { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--muted); }
.tabs { display: flex; flex: 0 1 auto; gap: 24px; margin-left: auto; min-width: 0; overflow-x: auto; white-space: nowrap; scrollbar-width: none; }
.tab { position: relative; padding: 8px 0; font-size: 14px; color: var(--muted); }
.tab.active { color: var(--accent); font-weight: 700; }
.tab.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--accent); }
.filters { position: relative; display: flex; align-items: center; gap: 16px; height: 48px; padding: 0 24px; border-bottom: 1px solid var(--hairline); }
.content { display: flex; flex-direction: column; min-height: 0; }
.main { display: flex; flex: 1 1 auto; min-height: 0; }
.graph { flex: 1 1 auto; min-width: 0; min-height: 0; padding: 24px; overflow: auto; }
.side { flex: 0 0 auto; flex-basis: clamp(320px, 30vw, 429px); min-height: 0; padding: 16px; overflow-y: auto; background: var(--panel); border-left: 1px solid var(--hairline); }
.node-name { font-size: 22px; font-weight: 700; margin: 0; }
.subline { margin: 4px 0 12px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.panel-tabs { display: flex; gap: 24px; margin: 0 0 16px; }
.panel-tab { position: relative; font-size: 13px; color: var(--muted); cursor: pointer; }
.panel-tab.active { font-weight: 700; color: var(--accent); }
.panel-tab.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: -6px; height: 2px; background: var(--accent); }
.side .flag { display: block; padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.side .flag > span { display: block; }
.side .flag > .muted { margin: 0; }
.side .flag .evidence { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 4px 0 0; }
.sep { color: var(--muted); }
.primary { display: flex; align-items: center; justify-content: center; padding: 0 24px; height: 36px; margin-top: 16px; border-radius: 6px; background: #2F4B6E; color: #FFFDF8; font: 600 13px "IBM Plex Sans", system-ui, sans-serif; }
.stats { display: flex; flex-wrap: wrap; align-items: flex-end; column-gap: 24px; }
.stats > * { flex: 0 0 auto; min-width: 4.5em; white-space: nowrap; }
.stats .row { flex-direction: column-reverse; justify-content: flex-start; border-bottom: 0; padding: 8px 0; gap: 0; }
.stats .num { font: 700 24px "IBM Plex Sans", system-ui, sans-serif; }
.caption { font-size: 11px; color: var(--muted); }
.section-head { margin: 0 0 8px; font-size: 12px; font-weight: 600; }
.more { font-size: 12px; font-weight: 600; color: var(--accent); cursor: pointer; }
.expand { display: block; margin: 0 0 12px; font-size: 13px; font-weight: 600; color: var(--accent); cursor: pointer; }
.finding { font-size: 13px; font-weight: 600; color: var(--fail); }
.finding .evidence { display: block; font-size: 11px; font-weight: 400; color: var(--muted); margin: 0 0 8px; }
.empty, .notice { margin: 0; color: var(--muted); }
.notice { color: var(--warning); }
.num { font-family: "IBM Plex Mono", ui-monospace, monospace; }
.variant .num, .cost-row .num, .flag .num { white-space: nowrap; }
.controls { display: flex; flex: 1 1 auto; flex-wrap: nowrap; align-items: center; gap: 16px; min-width: 0; }
.controls .link[data-control="rules"] { margin-left: auto; }
button.sessions-button, .sessions-apply, .sessions-link { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
button.sessions-button { color: var(--ink); background: var(--panel); border: 1px solid var(--hairline); border-radius: 6px; padding: 4px 8px; }
.sessions-panel { position: absolute; left: 16px; top: 100%; z-index: 3; display: flex; flex-direction: column; gap: 8px; width: min(48em, 90vw); max-height: 70vh; padding: 16px; background: var(--panel); border: 1px solid var(--hairline); border-radius: 10px; box-shadow: 0 8px 24px rgba(45, 41, 38, .18); }
.sessions-panel[hidden], .sessions-panel [hidden] { display: none; }
.sessions-panel input[type="search"], .sessions-panel input[type="text"] { font: inherit; padding: 4px 8px; border: 1px solid var(--hairline); border-radius: 6px; }
.sessions-tools { display: flex; align-items: center; gap: 8px; }
.sessions-tools select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; background: transparent; border: 0; }
.sessions-tools [data-control="select-all"] { margin-left: auto; }
.sessions-link { color: var(--accent); background: none; border: 0; padding: 0; }
.sessions-list { overflow-y: auto; min-height: 0; }
.sessions-group, .sessions-row { display: flex; align-items: center; gap: 8px; padding: 8px; cursor: pointer; }
.sessions-group { background: var(--page); font-weight: 700; }
.sessions-row { padding-left: 32px; }
.sessions-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sessions-meta { margin-left: auto; font-size: 11px; font-weight: 400; color: var(--muted); white-space: nowrap; }
.sessions-footer { display: flex; align-items: center; gap: 16px; border-top: 1px solid var(--hairline); padding-top: 8px; }
.sessions-footer > :first-child { margin-right: auto; }
.sessions-footer .sessions-meta { margin: 0; }
.sessions-picked { font-size: 12px; font-weight: 600; }
.sessions-naming { display: flex; gap: 8px; }
.sessions-apply { color: #FFFFFF; background: var(--accent); border: 0; border-radius: 6px; padding: 8px 16px; }
.ctl { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.ctl select[data-control="stage"], .ctl select[data-control="actor"], .ctl select[data-control="outcome"] { max-width: 6.5em; text-overflow: ellipsis; }
.ctl-label { font-size: 12px; color: var(--muted); }
.ctl select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: transparent; border: 0; padding: 0; }
.caret { font-size: 11px; color: var(--muted); }
.link { color: var(--accent); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.muted { color: var(--muted); margin: 16px 0 4px; }
.row { display: flex; justify-content: space-between; gap: 16px; padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.intents { margin: 0; padding-left: 16px; }
.rules { position: absolute; right: 24px; top: 100%; z-index: 2; margin: 0; padding: 8px 16px; max-width: 30em; background: var(--panel); border: 1px solid var(--hairline); white-space: pre; font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.rules:empty { display: none; }
.graph-svg { display: block; width: 100%; height: calc(100% - 88px); overflow: visible; }
.legend-bar { position: sticky; bottom: 0; padding: 8px 0; background: var(--page); }
.node { cursor: pointer; }
.node-box { stroke-width: 1px; }
.node-label { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; fill: var(--ink); }
.node.selected .node-label { fill: #FFFDF8; }
.node-count { font: 400 10px "IBM Plex Mono", ui-monospace, monospace; fill: var(--muted); }
.edge-count { font: 400 10px "IBM Plex Mono", ui-monospace, monospace; fill: var(--muted); }
.legend-text { font: 400 12px "IBM Plex Sans", system-ui, sans-serif; fill: var(--muted); }
a { color: inherit; text-decoration: none; }
.crumbs { display: flex; flex-wrap: wrap; gap: 8px; color: var(--muted); margin-bottom: 12px; }
.neighbours { display: flex; gap: 16px; margin: 8px 0 0; }
.event-body > .detail { position: sticky; top: 0; align-self: start; }
.detail-list { margin-top: 16px; }
.rule { height: 0; border-top: 1px solid var(--hairline); margin: 12px 0; }
.compare-view { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
.compare-select { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; height: 48px; }
.compare-select select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: transparent; border: 0; padding: 0; }
.compare-select .compare-measure { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.compare-muted { font-size: 12px; color: var(--muted); }
.compare-stats { display: flex; flex-wrap: wrap; gap: 24px; }
.compare-stats > * { flex: 1 0 auto; white-space: nowrap; }
.compare-num { font: 700 24px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); }
.compare-delta { margin-left: 8px; font-size: 13px; color: var(--muted); }
.compare-label { font-size: 12px; color: var(--muted); }
.compare-table { width: 100%; border-collapse: collapse; }
.compare-table th { padding: 0 16px 8px 0; font-size: 12px; font-weight: 400; color: var(--muted); text-align: left; }
.compare-table td { height: 40px; padding: 0 16px 0 0; border-bottom: 1px solid var(--hairline); font: 400 13px "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); white-space: nowrap; }
.compare-table td:first-child { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; }
.compare-bars { display: flex; flex-direction: column; gap: 4px; }
.compare-view .bar { height: 8px; }
.compare-view .bar.a { background: var(--node-outline); }
.compare-view .bar.b { background: var(--accent); }
.compare-view .good { color: var(--success); }
.compare-view .bad { color: var(--fail); }
.compare-view .warn { color: var(--warning); }
.compare-view .same { color: var(--muted); }
.compare-legend { margin: 0; font-size: 12px; color: var(--muted); }
.compare-dot { display: inline-block; width: 0.5em; height: 0.5em; margin: 0 4px 0 0; vertical-align: middle; }
.compare-dot.a { background: var(--node-outline); }
.compare-dot.b { background: var(--accent); }
.dot { display: inline-block; width: 0.5em; height: 0.5em; border-radius: 50%; background: var(--muted); margin-right: 8px; }
.tag { display: inline-flex; align-items: center; }
.agent-head, .agent-row, .agent-axis { display: grid; grid-template-columns: minmax(0, 2.4fr) minmax(0, 1.2fr) minmax(0, 1.3fr) minmax(0, 0.8fr) minmax(0, 0.5fr) minmax(0, 0.7fr) minmax(0, 0.6fr) minmax(0, 0.8fr) minmax(0, 2fr); gap: 12px; align-items: center; padding: 8px 0; }
.agent-row { height: var(--pitch-agent); }
.agent-row .muted { margin: 0; }
.agent-row > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agent-row .agent-task { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agent-head span:nth-child(n+4):nth-child(-n+8) { justify-self: end; text-align: right; }
.agent-axis { padding: 4px 0 8px; font-size: 11px; color: var(--muted); }
.axis-track { position: relative; display: block; height: 16px; }
.axis-label { position: absolute; top: 0; }
.axis-break { position: absolute; top: 0; transform: translateX(-50%); color: var(--muted); }
.agent-head { border-bottom: 1px solid var(--hairline); }
.agent-row .num { justify-self: end; text-align: right; }
.agent-row:hover { background: var(--panel); }
.time-cell { display: flex; align-items: center; gap: 12px; }
.time-track { position: relative; flex: 1; height: 6px; background: var(--hairline); }
.time-bar { position: absolute; top: 0; height: 6px; min-width: 6px; }
.result { display: inline-flex; align-items: center; color: var(--muted); white-space: nowrap; }
.result.success .dot { background: var(--success); }
.result.failure .dot { background: var(--fail); }
.gap { color: var(--muted); padding: 4px 0; }
.variants-head { display: grid; grid-template-columns: 1fr 15% 20%; gap: 12px; padding: 4px 0; color: var(--muted); font-weight: 600; }
.variant-show { display: block; padding: 0 0 8px; }
.variant { display: grid; grid-template-columns: 1fr 15% 20%; gap: 12px; align-items: baseline; padding: 8px 0; }
.variant-bar { grid-column: 1 / -1; display: block; height: 2px; background: var(--accent); }
.flag { display: flex; gap: 16px; padding: 8px 0; }
.event-row { display: block; padding: 4px 0; }
.agent-graph { margin: 12px 0; }
.section { margin-top: 24px; }
.flag.warning .dot { background: var(--warning); }
.flag.fail .dot { background: var(--fail); }
.evidence { display: flex; gap: 8px; color: var(--muted); margin-left: auto; }
.cost-row { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1.2fr); gap: 16px; padding: 4px 0; }
.cost-row .num { justify-self: end; text-align: right; }
.cost-head { color: var(--muted); }
.proposal { padding: 8px 0; }
.proposal-text { display: block; width: 100%; margin: 8px 0; padding: 8px; font: 13px/1.4 "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); background: var(--panel); border: 1px solid var(--hairline); resize: vertical; }
.actions { display: flex; gap: 16px; }
button.link { padding: 0; font: inherit; color: var(--accent); background: none; border: 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
button:focus-visible, a:focus-visible, select:focus-visible { outline: 2px solid var(--focus); }
.board { display: flex; flex-direction: column; min-height: 0; }
.board-head { display: flex; align-items: baseline; gap: 24px; padding: 0 0 16px; }
.summary { margin: 0; font-size: 13px; }
.sort { margin-left: auto; font-size: 12px; font-weight: 600; color: var(--muted); }
.board-body { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); min-height: 0; }
.findings { min-width: 0; }
.finding-block { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; min-height: var(--pitch-finding); padding: 16px 24px 16px 0; border-bottom: 1px solid var(--hairline); cursor: pointer; }
.finding-block .kind { grid-column: 1; font-size: 12px; font-weight: 600; }
.finding-block .finding-title { grid-column: 1; font-size: 15px; font-weight: 700; }
.finding-block .finding-meta { grid-column: 1; font-size: 12px; color: var(--muted); }
.finding-block.selected .finding-title { color: var(--accent); }
.finding-block .chevron { grid-column: 2; grid-row: 2 / 4; align-self: center; font-size: 18px; color: var(--muted); }
.finding-detail { min-width: 0; padding: 0 0 0 24px; border-left: 1px solid var(--hairline); }
.proposal-head { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); }
.detail-title { margin: 0 0 8px; font-size: 19px; font-weight: 700; }
.finding-measure { margin: 0 0 16px; font-size: 13px; font-weight: 600; color: var(--fail); }
.proposal-pane { display: flex; flex-direction: column; gap: 8px; }
.proposal-pane .primary { align-self: flex-start; }
.subheader { display: flex; flex-wrap: wrap; align-items: baseline; gap: 24px; padding: 0 0 16px; }
.subheader .bold { font-size: 13px; font-weight: 700; }
.subheader .event-time { font-size: 22px; font-weight: 700; }
.subheader .neighbours { margin: 0 0 0 auto; }
.event-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.34fr); gap: 24px; min-height: 0; }
.timeline { min-height: 0; overflow: auto; }
.tl-row { position: relative; display: grid; grid-template-columns: 4.5em minmax(0, 2fr) minmax(0, 2fr) 3em; gap: 12px; align-items: center; height: var(--pitch-timeline); padding: 0 0 0 16px; border-bottom: 1px solid var(--hairline); }
.tl-row.selected { box-shadow: inset 2px 0 0 var(--accent); }
.tl-time { font-size: 12px; color: var(--muted); }
.tl-type { font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tl-content { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tl-row.selected .tl-content { font-weight: 700; color: var(--accent); }
.tl-outcome { font-size: 12px; font-weight: 600; color: var(--muted); }
.tl-outcome.ok { color: var(--success); }
.tl-outcome.fail { color: var(--fail); }
.detail .section { margin-top: 16px; }
.detail .section h2 { margin-bottom: 8px; font-size: 13px; font-weight: 700; }
.detail .row > .muted { margin: 0; }
.detail .row { display: grid; grid-template-columns: minmax(0, var(--key-col)) minmax(0, 1fr); gap: 16px; min-height: var(--pitch-kv); padding: 0; border-bottom: 0; font-size: 12px; }
.stat { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.stat .num { font-size: 24px; font-weight: 700; }
.stats .num { font-size: 24px; }
@media (max-width: 1500px) {
  .controls { gap: 8px; overflow-x: auto; scrollbar-width: thin; }
  .ctl select[data-control="stage"], .ctl select[data-control="actor"], .ctl select[data-control="outcome"] { max-width: 5em; }
}
@media (max-width: 1300px) {
  .app { grid-template-rows: 64px auto minmax(0, 1fr); }
  .filters { height: auto; padding: 8px 24px; }
  .controls { flex-wrap: wrap; row-gap: 8px; overflow-x: visible; }
}
@media (max-width: 1100px) {
  .app { grid-template-rows: 64px auto minmax(0, 1fr); }
  .filters { height: auto; flex-wrap: wrap; padding: 8px 24px; }
  .controls { flex-wrap: wrap; row-gap: 8px; }
  .main { flex-direction: column; }
  .side { flex-basis: auto; max-height: 34%; }
  .board-body { grid-template-columns: minmax(0, 1fr); }
  .finding-detail { padding: 16px 0 0; border-left: 0; border-top: 1px solid var(--hairline); }
}
@media (max-width: 600px) {
  .filters { flex-wrap: wrap; height: auto; gap: 8px; padding: 8px 16px; }
  .controls { gap: 16px; }
  .graph { padding: 16px; }
  .event-body { grid-template-columns: minmax(0, 1fr); }
  .detail .row { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); }
}
`
