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
  --node-fill: #EFE7D5;
  --node-stroke: #CDBFA3;
  --bad-fill: #F3DAD0;
  --asagi: #8FB8B0;
  --yamabuki: #E3A72F;
  --end-pill: #9A8F80;
  --loop-band: rgba(200, 67, 43, 0.08);
  --problem: #C8432B;
  --focus: #2F4B6E;
  --warn: #B3841F;
  --good: #6F8240;
  --bad: #C8432B;
  --shadow: rgba(45, 41, 38, .18);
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
.sessions-panel { position: absolute; left: 16px; top: 100%; z-index: 3; display: flex; flex-direction: column; gap: 8px; width: min(48em, 90vw); max-height: 70vh; padding: 16px; background: var(--panel); border: 1px solid var(--hairline); border-radius: 10px; box-shadow: 0 8px 24px var(--shadow); }
.sessions-panel[hidden], .sessions-panel [hidden] { display: none; }
.sessions-panel input[type="search"], .sessions-panel input[type="text"] { font: inherit; padding: 4px 8px; border: 1px solid var(--hairline); border-radius: 6px; }
.sessions-tools { display: flex; align-items: center; gap: 8px; }
.sessions-tools select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 0; }
.sessions-tools [data-control="select-all"] { margin-left: auto; }
.sessions-link { color: var(--accent); background: none; border: 0; padding: 0; }
.sessions-list { overflow-y: auto; min-height: 0; }
.sessions-group, .sessions-row { display: flex; align-items: center; gap: 8px; padding: 8px; cursor: pointer; }
.sessions-group { background: var(--page); font-weight: 700; }
.sessions-row { padding-left: 32px; }
.sessions-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sessions-meta { margin-left: auto; font-size: 11px; font-weight: 400; color: var(--muted); white-space: nowrap; }
.sessions-footer { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; border-top: 1px solid var(--hairline); padding-top: 8px; }
.sessions-footer > :first-child { margin-right: auto; }
.sessions-footer .sessions-meta { margin: 0; }
.sessions-picked { font-size: 12px; font-weight: 600; white-space: nowrap; }
.sessions-naming { display: flex; gap: 8px; }
.sessions-apply { color: #FFFFFF; background: var(--accent); border: 0; border-radius: 6px; padding: 8px 16px; }
button.drop-button { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 1px solid var(--hairline); border-radius: 6px; padding: 4px 8px; cursor: pointer; white-space: nowrap; }
.drop-panel { position: absolute; top: 100%; z-index: 3; display: flex; flex-direction: column; align-items: flex-start; gap: 12px; max-width: 90vw; padding: 16px; background: var(--panel); border: 1px solid var(--hairline); border-radius: 10px; box-shadow: 0 8px 24px var(--shadow); }
.drop-panel[hidden] { display: none; }
.filter-panel { left: 16px; width: min(36em, 90vw); }
.view-panel { right: 16px; }
.panel-row { display: flex; flex-wrap: wrap; gap: 16px; }
.panel-head { margin: 0; font-size: 12px; color: var(--muted); }
.chips, .active-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.active-chips { flex: 1 1 0; min-width: 0; overflow: hidden; }
button.chip, button.chip-active { font: 400 12px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--page); border: 0; border-radius: 12px; padding: 4px 12px; cursor: pointer; white-space: nowrap; }
button.chip.on { color: var(--page); background: var(--accent); }
.chip-count { opacity: .65; }
.timeline-view { display: flex; flex-direction: column; gap: 16px; max-width: 72em; margin: 0 auto; }
.timeline-top { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
.task-search { flex: 1 1 16em; font: 400 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 1px solid var(--hairline); border-radius: 6px; padding: 8px 12px; }
.muted-note { font-size: 12px; color: var(--muted); }
.session-head { padding: 16px 0 8px; }
.task { border-bottom: 1px solid var(--hairline); }
button.task-head { display: grid; grid-template-columns: 4em minmax(0, 1fr) auto 9em; align-items: baseline; gap: 12px; width: 100%; font: 400 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: none; border: 0; padding: 12px 0; text-align: left; cursor: pointer; }
button.task-head[aria-expanded="true"] .task-title { font-weight: 600; }
.task-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button.task-head[aria-expanded="true"] .task-title { white-space: normal; }
.task-time, .task-count { font-size: 12px; color: var(--muted); }
.task-count { text-align: right; }
.task-marks { display: flex; gap: 12px; }
.tag { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); white-space: nowrap; }
.tag::before { content: ""; width: .65em; height: .65em; border-radius: 50%; background: var(--muted); }
.tag-correction::before, .tag-failed::before, .tag-blocked::before { background: var(--bad); }
.tag-commit::before { background: var(--good); }
.tag-decision::before { background: var(--accent); }
.tag-context_loss::before { background: var(--warn); }
.task-events { display: flex; flex-direction: column; }
.task-events:not(:empty) { padding: 0 0 12px; }
a.task-event { display: grid; grid-template-columns: 4em 9em minmax(0, 1fr) 6em; gap: 12px; padding: 4px 0; font-size: 12px; color: var(--ink); text-decoration: none; }
a.task-event:hover { background: var(--panel); }
a.task-event .num, .task-kind { color: var(--muted); }
a.task-event .num:last-child { text-align: right; }
a.task-event.failed .num:last-child { color: var(--bad); }
.task-what { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.overview { display: flex; flex-direction: column; gap: 24px; max-width: 72em; margin: 0 auto; }
.overview-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 16px; }
.headline { flex: 1 1 20em; margin: 0; font-size: 22px; font-weight: 600; line-height: 1.4; text-wrap: balance; }
.hand-over { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: 28em; }
.hand-over .muted-note { margin: 0; text-align: right; }
.hand-over-actions { display: flex; align-items: center; gap: 16px; }
.figures { display: flex; flex-wrap: wrap; gap: 32px; }
.figure { display: flex; flex-direction: column; color: var(--ink); text-decoration: none; }
a.figure .figure-label { text-decoration: underline; text-underline-offset: 3px; }
.hand-over .primary { margin-top: 0; }
button.primary { border: 0; cursor: pointer; }
.figure-value { font-size: 22px; font-weight: 600; }
.figure-label { font-size: 12px; color: var(--muted); }
.overview-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px; align-items: start; }
.overview-col { display: flex; flex-direction: column; gap: 32px; min-width: 0; }
.overview-part { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.trend { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--hairline); padding-top: 16px; }
.trend-title { margin: 0; font-size: 14px; font-weight: 700; }
.trend-table { border-collapse: collapse; font-size: 13px; }
.trend-table th { font-size: 11px; font-weight: 600; color: var(--muted); text-align: left; padding: 4px 16px 4px 0; }
.trend-table td { padding: 4px 16px 4px 0; }
.trend-table th:nth-child(1), .trend-table td:nth-child(1) { width: 40%; }
.trend-table th:nth-child(2), .trend-table td:nth-child(2), .trend-table th:nth-child(3), .trend-table td:nth-child(3) { width: 20%; }
.trend-name, .trend-change { font-weight: 600; }
.trend-types summary { cursor: pointer; font-size: 12px; color: var(--muted); }
.trend-class { margin: 8px 0 0; font-size: 13px; font-weight: 600; }
.stage-row { display: grid; grid-template-columns: 8em minmax(0, 1fr) 6em; align-items: center; gap: 12px; font-size: 13px; }
.stage-row .num { font-size: 12px; color: var(--muted); text-align: right; }
.stage-track { display: flex; height: .65em; }
.stage-bar { background: var(--node-outline); border-radius: 4px; }
a.attention { display: flex; flex-direction: column; gap: 4px; padding: 8px 0; color: var(--ink); text-decoration: none; border-bottom: 1px solid var(--hairline); }
a.attention:hover { background: var(--panel); }
.suggestion p, .journey p { margin: 0; }
.suggestion { padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.journey-name { font-size: 12px; color: var(--muted); }
.finding-where { font-size: 12px; color: var(--muted); }
.finding-meaning { margin: 0 0 12px; }
.finding-task { margin: 8px 0 4px; }
.steps { display: flex; flex-direction: column; align-items: stretch; }
.step { display: grid; grid-template-columns: 7em minmax(0, 1.2fr) minmax(0, 1fr) 4em; gap: 8px; align-items: baseline; padding: 8px 0; border-bottom: 1px solid var(--hairline); font-size: 12px; }
.step-time { color: var(--muted); }
.step-verb { font-weight: 600; }
.step-detail { overflow-wrap: anywhere; }
.step-outcome.failed { color: var(--fail); }
.step-outcome.passed { color: var(--success); }
.steps-more { align-self: flex-start; margin: 8px 0 0; }
.finding-say { margin: 0; font-size: 13px; color: var(--muted); }
.finding-kinds { padding: 0 0 16px; }
details.proposal summary { display: flex; flex-direction: column; gap: 4px; cursor: pointer; }
.proposal-say { font-weight: 600; }
.theme-switch { font: 400 12px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); background: none; border: 0; padding: 4px 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
/* every word on a selected step sits on indigo */
.node.selected text { fill: #FFFDF8; }
.ctl { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.ctl select[data-control="stage"], .ctl select[data-control="actor"], .ctl select[data-control="outcome"] { max-width: 6.5em; text-overflow: ellipsis; }
.ctl-label { font-size: 12px; color: var(--muted); }
.ctl select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 0; padding: 0; }
.link { color: var(--accent); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.muted { color: var(--muted); margin: 16px 0 4px; }
.row { display: flex; justify-content: space-between; gap: 16px; padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.intents { margin: 0; padding-left: 16px; }
.rules { position: absolute; right: 24px; top: 100%; z-index: 2; margin: 0; padding: 8px 16px; max-width: 30em; background: var(--panel); border: 1px solid var(--hairline); white-space: pre; font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.rules:empty { display: none; }
.graph-svg { display: block; width: 100%; height: calc(100% - 88px); overflow: visible; }
/* the flow keeps its natural size and scrolls; it only shrinks in a narrow pane */
.graph-svg.flow { width: auto; max-width: 100%; height: auto; margin: 0 auto; }
.node:focus-visible { outline: 2px solid var(--focus); }
.legend-bar { position: sticky; bottom: -24px; padding: 8px 0 24px; background: var(--page); }
.node { cursor: pointer; }
.node-box { stroke-width: 1px; }
.node-label { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; fill: var(--ink); }
.node.selected .node-label { fill: #FFFDF8; }
.node-count { font: 400 10px "IBM Plex Mono", ui-monospace, monospace; fill: var(--muted); }
.edge-count { font: 400 10px "IBM Plex Mono", ui-monospace, monospace; fill: var(--muted); }
.legend-text { font: 400 12px "IBM Plex Sans", system-ui, sans-serif; fill: var(--muted); }
a { color: inherit; text-decoration: none; }
.crumbs { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; color: var(--muted); margin-bottom: 12px; }
.neighbours { display: flex; gap: 16px; margin: 8px 0 0; }
.event-body > .detail { position: sticky; top: 0; align-self: start; }
.detail-list { margin-top: 16px; }
.rule { height: 0; border-top: 1px solid var(--hairline); margin: 12px 0; }
.compare-view { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
.compare-select { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; height: 48px; }
.compare-select select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 0; padding: 0; }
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
.compare-verdict { margin: 0 0 4px; }
.compare-pair .compare-num { font: inherit; font-weight: 700; }
.totals .headline { flex: none; }
.compare-key { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; }
.compare-key::after { content: ""; width: .75em; height: .75em; }
.compare-key.a::after { background: var(--node-outline); }
.compare-key.b::after { background: var(--accent); }
.compare-stats > .compare-stat { display: flex; flex-direction: column; gap: 4px; flex-basis: 12em; }
.compare-pair { display: grid; grid-template-columns: 1em minmax(0, 1fr) 5em; gap: 8px; align-items: center; font-size: 12px; }
.compare-side { color: var(--muted); }
.compare-track { display: flex; }
.compare-words { font-size: 12px; font-weight: 600; }
.mirror-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.mirror-head .compare-measure { display: flex; align-items: center; gap: 8px; }
.mirror-head select { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 0; padding: 0; }
.mirror-titles, .mirror-row { display: grid; grid-template-columns: minmax(0, 1fr) 7em minmax(0, 1fr) 12em; gap: 16px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.mirror-titles { font-size: 12px; font-weight: 600; color: var(--muted); }
.mirror-a, .mirror-b { display: flex; align-items: center; gap: 8px; min-width: 0; }
.mirror-a { justify-content: flex-end; }
.mirror-stage { font-weight: 600; }
.mirror-value { font-size: 12px; white-space: nowrap; }
.mirror-diff { font-weight: 600; }
.compare-exact summary { padding: 8px 0; }
.compare-legend { margin: 0; font-size: 12px; color: var(--muted); }
.compare-dot { display: inline-block; width: 0.5em; height: 0.5em; margin: 0 4px 0 0; vertical-align: middle; }
.compare-dot.a { background: var(--node-outline); }
.compare-dot.b { background: var(--accent); }
.compare-modes { display: flex; gap: 24px; }
.compare-mode { padding: 4px 0; font: 600 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); background: none; border: 0; cursor: pointer; }
.compare-mode.active { font-weight: 700; color: var(--accent); box-shadow: inset 0 -2px 0 var(--accent); }
.compare-pick { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; }
.compare-square { display: inline-block; flex: 0 0 auto; font-size: 16px; width: .75em; height: .75em; }
.compare-types-wrap { max-width: 100%; overflow-x: auto; }
.compare-view .headline { flex: none; font-size: 17px; }
.compare-types { width: 100%; border-collapse: collapse; }
.compare-types th { padding: 0 16px 8px 0; font: 600 11px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); text-align: left; }
.compare-types td { height: 26px; padding: 0 16px 0 0; font: 400 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); white-space: nowrap; vertical-align: middle; }
.compare-types td.type { font: 600 13px "IBM Plex Sans", system-ui, sans-serif; }
.compare-types td.type.all { font-weight: 700; }
.compare-types tr.type-start td { border-top: 1px solid var(--hairline); }
.compare-types .bar { display: inline-block; height: 8px; margin-left: 8px; }
.compare-types .compare-square { margin-right: 8px; }
.compare-types .good { font-weight: 600; }
.compare-open-cell { background: var(--panel); white-space: normal; }
.compare-task { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) minmax(0, 2fr); gap: 16px; padding: 4px 0; }
.dot { display: inline-block; width: 0.5em; height: 0.5em; border-radius: 50%; background: var(--muted); margin-right: 8px; }
.tag { display: inline-flex; align-items: center; }
.agent-head, .agent-row, .agent-axis { display: grid; grid-template-columns: minmax(0, 2.4fr) minmax(0, 1.2fr) minmax(0, 1.3fr) minmax(0, 0.8fr) minmax(0, 0.5fr) minmax(0, 0.7fr) minmax(0, 0.6fr) minmax(0, 0.8fr) minmax(14em, 2fr); gap: 12px; align-items: center; padding: 8px 0; }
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
.variants-head { display: grid; grid-template-columns: minmax(0, 1fr) 6% 9% 16% 28%; gap: 12px; padding: 4px 0; color: var(--muted); font-weight: 600; }
.variant-show { display: block; padding: 0 0 8px; }
.variant { display: grid; grid-template-columns: minmax(0, 1fr) 6% 9% 16% 28%; gap: 12px; align-items: baseline; padding: 8px 0; }
.variants-head, .variant { border-bottom: 1px solid var(--hairline); }
.variant-what { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.variant-what .variant-path { font-weight: 600; }
.variant-tasks, .variant-none { font-size: 12px; }
.variant-tasks summary { color: var(--muted); cursor: pointer; }
.variant-tasks a { display: block; padding: 4px 0 0 12px; }
.variant-again { font-size: 12px; margin: 0; }
.variant-again.round { color: var(--fail); }
.variants-what { margin: 0 0 12px; }
.variants-findings { display: inline-block; margin-top: 16px; }
.ending-keys { display: flex; flex-wrap: wrap; gap: 16px; font-size: 12px; margin: 0 0 16px; }
.ending-key { display: inline-flex; align-items: center; gap: 8px; }
.ending-swatch { width: 0.75em; height: 0.75em; }
.ending-how { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 12px; }
.ending-few { color: var(--muted); }
.ending-bar { display: flex; gap: 0; height: 8px; }
.ending-part { flex-basis: 0; }
.ending-swatch.corrected, .ending-part.corrected { background: var(--fail); }
.ending-swatch.failing, .ending-part.failing { background: var(--warning); }
.ending-swatch.committed, .ending-part.committed { background: var(--success); }
.ending-swatch.none, .ending-part.none { background: var(--node-outline); }
.ended-line { font-size: 12px; color: var(--muted); text-decoration: none; }
.totals { display: flex; flex-direction: column; }
.total-head, .total-row { display: grid; grid-template-columns: minmax(0, 1.6fr) 5em 8em 7em minmax(0, 3fr); gap: 16px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.total-head { font-size: 12px; font-weight: 600; color: var(--muted); }
.total-name { font-weight: 600; }
.total-track { display: flex; align-items: center; gap: 12px; min-width: 0; }
.total-bar { display: block; height: 8px; min-width: .25em; background: var(--node-outline); border-radius: 4px; }
.total-share { font-size: 12px; color: var(--muted); }
.path-choice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 16px; }
.variant.plain { cursor: default; }
.applied-rule { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) minmax(0, 1fr); gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--hairline); }
.applied-rule p { margin: 0 0 4px; }
.effect-line { display: grid; grid-template-columns: 4em minmax(0, 1fr) auto; gap: 8px; align-items: center; font-size: 12px; }
.effect-track { display: block; }
.effect-bar { display: block; height: 8px; }
.effect-bar.was { background: var(--node-outline); }
.effect-bar.now { background: var(--accent); }
.effect-verdict { font-weight: 600; color: var(--muted); }
.effect-verdict.fewer { color: var(--success); }
.effect-verdict.more { color: var(--fail); }
.checks .muted-note { margin-top: 12px; }
.rule-row { border-bottom: 1px solid var(--hairline); }
.rule-head { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1.5fr) minmax(0, 0.6fr) minmax(0, 0.5fr); gap: 16px; align-items: center; padding: 12px 0; }
summary.rule-head { cursor: pointer; }
.rule-say { display: flex; flex-direction: column; gap: 4px; }
.rule-say .muted-note { margin: 0; }
.rule-name { font-weight: 600; }
.rule-track { display: block; background: var(--hairline); }
.rule-bar { display: block; height: 8px; background: var(--success); }
.rule-broke { color: var(--fail); font-size: 12px; }
.breaches { display: flex; flex-direction: column; gap: 8px; padding: 0 16px 12px; align-items: flex-start; }
.breach { display: grid; grid-template-columns: minmax(0, 2fr) 8em minmax(0, 2fr); gap: 12px; align-self: stretch; font-size: 12px; }
.breach-task { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.flag { display: flex; align-items: baseline; gap: 16px; padding: 8px 0; }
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
/* the open list is the browser's own: without these it is white under the dark theme's pale ink */
select option, select optgroup { background: var(--panel); color: var(--ink); }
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
.finding-side { min-width: 0; position: sticky; top: 0; align-self: start; max-height: calc(100vh - 128px); overflow-y: auto; }
button.evidence-more { font: inherit; color: var(--muted); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
button.path-more { font: inherit; background: none; border: 0; padding: 0; }
a.stage-row { color: var(--ink); text-decoration: none; }
a.stage-row:hover { background: var(--panel); }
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
.tl-row { position: relative; display: grid; grid-template-columns: 4.5em minmax(0, 2fr) minmax(0, 2fr) 5em; gap: 12px; align-items: center; height: var(--pitch-timeline); padding: 0 0 0 16px; border-bottom: 1px solid var(--hairline); }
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
  .finding-side { position: static; max-height: none; }
  /* wide tables scroll sideways; squeezed, their columns print over each other */
  .agent-head, .agent-row, .agent-axis { min-width: 64em; }
  .compare-view { overflow-x: auto; }
  /* room for every tab */
  .tabs { gap: 16px; }
  .subtitle { flex-basis: 0; }
  .app { grid-template-rows: 64px auto minmax(0, 1fr); }
  .filters { height: auto; flex-wrap: wrap; padding: 8px 24px; }
  .controls { flex-wrap: wrap; row-gap: 8px; }
  .main { flex-direction: column; }
  .side { flex-basis: auto; max-height: 34%; }
  .board-body { grid-template-columns: minmax(0, 1fr); }
  .finding-detail { padding: 16px 0 0; border-left: 0; border-top: 1px solid var(--hairline); }
}
@media (max-width: 600px) {
  .rule-head, .breach { grid-template-columns: minmax(0, 1fr); }
  .applied-rule { grid-template-columns: minmax(0, 1fr); }
  .subtitle { display: none; }
  .top h1 { font-size: 15px; }
  /* a fading edge says there are more tabs to scroll to */
  .tabs { padding-right: 32px; mask-image: linear-gradient(to right, #000 85%, transparent); }
  .filters { flex-wrap: wrap; height: auto; gap: 8px; padding: 8px 16px; }
  .controls { gap: 16px; }
  .graph { padding: 16px; }
  .overview-grid { grid-template-columns: minmax(0, 1fr); }
  /* one column on a phone: what needs attention stays above what to do about it */
  .overview-col { display: contents; }
  .overview-col:first-child .overview-part:last-child { order: 1; }
  .overview-col:last-child .overview-part:last-child { order: 2; }
  .hand-over { align-items: flex-start; }
  .hand-over .muted-note { text-align: left; }
  button.task-head { grid-template-columns: 4em minmax(0, 1fr); }
  .task-marks, .task-count { grid-column: 2; text-align: left; }
  .legend-bar { bottom: -16px; }
  .event-body { grid-template-columns: minmax(0, 1fr); }
  .detail .row { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); }
}
`
