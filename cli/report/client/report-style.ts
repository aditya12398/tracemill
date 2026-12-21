export const REPORT_STYLE = `
.tm-app { display: flex; flex-direction: column; min-height: 100vh; background: var(--page); color: var(--ink); font: 400 14px/1.45 "IBM Plex Sans", system-ui, sans-serif; }
.tm-top { display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 0 32px; border-bottom: 1px solid var(--hairline); background: var(--page); position: relative; z-index: 20; }
.tm-brand { display: flex; align-items: baseline; gap: 12px; min-width: 0; flex: 0 1 auto; }
.tm-brand h1 { margin: 0; font-size: 17px; font-weight: 700; color: var(--ink); white-space: nowrap; }
.tm-subtitle { font-size: 13px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 280px; }
.tm-tabs { display: flex; align-items: stretch; gap: 22px; margin-left: 16px; flex: 1 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tm-tab { position: relative; display: inline-flex; align-items: center; padding: 20px 0; font-size: 14px; font-weight: 500; color: var(--muted); text-decoration: none; white-space: nowrap; }
.tm-tab:hover { color: var(--ink); }
.tm-tab.active { color: var(--accent); font-weight: 700; }
.tm-tab.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--accent); }
.tm-hdr-controls { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; position: relative; }
.tm-hdr-btn { appearance: none; background: transparent; border: 0; color: var(--ink); font: 500 13px "IBM Plex Sans", system-ui, sans-serif; padding: 6px 8px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
.tm-hdr-btn:hover, .tm-hdr-btn[aria-expanded="true"] { background: var(--panel); color: var(--accent); }
.tm-hdr-btn:focus-visible, .tm-tab:focus-visible, .tm-section-link:focus-visible, .tm-btn-primary:focus-visible, .tm-btn-link:focus-visible, .tm-hover-trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-sections { display: flex; align-items: center; gap: 20px; min-height: 44px; padding: 0 32px; border-bottom: 1px solid var(--hairline); background: var(--page); position: relative; z-index: 15; }
.tm-section-links { display: flex; align-items: center; gap: 20px; flex: 1 1 auto; overflow-x: auto; scrollbar-width: none; }
.tm-section-link { position: relative; padding: 11px 0; font-size: 13px; color: var(--muted); text-decoration: none; white-space: nowrap; }
.tm-section-link:hover { color: var(--ink); }
.tm-section-link.active { color: var(--accent); font-weight: 700; }
.tm-section-link.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--accent); }
.tm-section-controls { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
.tm-content { min-width: 0; padding: 24px 32px 48px; max-width: 1440px; width: 100%; margin: 0 auto; }
.tm-overlay { position: relative; height: 0; z-index: 40; }
.tm-popover { position: absolute; top: 4px; right: 32px; width: min(420px, calc(100vw - 32px)); max-height: 70vh; overflow-y: auto; padding: 16px; background: var(--panel); border: 1px solid var(--hairline); border-radius: 10px; box-shadow: 0 10px 28px var(--shadow); color: var(--ink); }
.tm-popover.tm-popover-wide { width: min(560px, calc(100vw - 32px)); }
.tm-popover[hidden] { display: none; }
.tm-pop-title { font-size: 13px; font-weight: 700; margin: 0 0 10px; color: var(--ink); }
.tm-pop-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--hairline); font-size: 13px; }
.tm-pop-row:last-child { border-bottom: 0; }
.tm-pop-link { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 4px; color: var(--ink); text-decoration: none; border-bottom: 1px solid var(--hairline); font-size: 13px; cursor: pointer; background: transparent; border-left: 0; border-right: 0; border-top: 0; width: 100%; text-align: left; font-family: inherit; }
.tm-pop-link:hover { color: var(--accent); }
.tm-pop-note { margin: 10px 0 0; font-size: 12px; color: var(--muted); }
.tm-pop-input { width: 100%; padding: 7px 10px; font: inherit; font-size: 13px; background: var(--page); color: var(--ink); border: 1px solid var(--hairline); border-radius: 6px; margin-bottom: 10px; }
.tm-pop-tabs { display: flex; gap: 16px; border-bottom: 1px solid var(--hairline); margin-bottom: 10px; }
.tm-pop-tab { background: none; border: 0; padding: 6px 0; font: 500 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); cursor: pointer; border-bottom: 2px solid transparent; }
.tm-pop-tab.active { color: var(--accent); font-weight: 700; border-bottom-color: var(--accent); }
.tm-btn-primary { appearance: none; display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px; border: 0; border-radius: 6px; background: var(--accent); color: var(--page); font: 600 13px "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; text-decoration: none; white-space: nowrap; }
.tm-btn-link { appearance: none; background: none; border: 0; padding: 0; color: var(--accent); font: 500 13px "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; text-decoration: none; }
.tm-btn-subtle { appearance: none; background: transparent; border: 1px solid var(--hairline); color: var(--ink); padding: 5px 10px; border-radius: 6px; font: 500 12px "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; }
.tm-btn-subtle.active { border-color: var(--accent); color: var(--accent); font-weight: 600; }
.tm-dot { display: inline-block; width: 7px; height: 7px; border-radius: 999px; margin-right: 6px; background: var(--muted); vertical-align: middle; }
.tm-dot.good { background: var(--good); }
.tm-dot.warn { background: var(--warn); }
.tm-dot.bad { background: var(--bad); }
.tm-dot.accent { background: var(--accent); }
.tm-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; padding: 10px 0; margin-bottom: 16px; border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline); background: transparent; font-size: 13px; color: var(--ink); }
.tm-banner.bad { border-bottom-color: var(--bad); color: var(--bad); }
.tm-banner.info { border-bottom-color: var(--hairline); }
.tm-banner.tm-banner-demo { padding: 8px 0; margin-bottom: 14px; }
.tm-banner-text { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; flex: 1 1 280px; }
.tm-banner-action { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; flex: 0 0 auto; }
.tm-banner-action .tm-cmd-box { margin: 0; padding: 4px 0; border-bottom: 1px solid var(--hairline); background: transparent; border-radius: 0; }
.tm-demo-btn { display: inline-flex; align-items: center; gap: 4px; color: var(--warn); font-weight: 600; }
.tm-demo-btn .tm-dot { margin-right: 2px; }
.tm-cmd-copy { flex: 0 0 auto; }
.tm-hover-wrap { position: relative; display: inline-block; }
.tm-hover-trigger { appearance: none; background: transparent; border: 0; border-bottom: 1px dotted var(--muted); padding: 0 2px; font: 500 12px "IBM Plex Sans", system-ui, sans-serif; color: var(--warn); cursor: help; }
.tm-hover-tip { position: absolute; left: 0; top: calc(100% + 6px); z-index: 60; width: 280px; padding: 10px 12px; background: var(--panel); border: 1px solid var(--hairline); border-radius: 8px; box-shadow: 0 8px 24px var(--shadow); color: var(--ink); font-size: 12px; line-height: 1.45; font-weight: 400; text-align: left; }
.tm-hover-tip[hidden] { display: none; }
.tm-hover-title { display: block; margin-bottom: 4px; font-weight: 700; }
.tm-hover-body { display: block; color: var(--muted); }
.tm-mono { font-family: "IBM Plex Mono", ui-monospace, monospace; }
.tm-cmd-box { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; background: var(--panel); border-bottom: 1px solid var(--hairline); margin: 6px 0; }
.tm-cmd-code { font: 400 12px/1.4 "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); overflow-x: auto; white-space: nowrap; }
.tm-page-h { margin: 0 0 4px; font-size: 21px; font-weight: 700; color: var(--ink); letter-spacing: -0.01em; }
.tm-page-sub { margin: 0 0 18px; font-size: 13px; color: var(--muted); }
.tm-divider { border: 0; border-top: 1px solid var(--hairline); margin: 20px 0; }
.tm-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.tm-table th { text-align: left; padding: 8px 10px 8px 0; font-size: 12px; font-weight: 600; color: var(--muted); border-bottom: 1px solid var(--hairline); white-space: nowrap; }
.tm-table td { padding: 10px 10px 10px 0; border-bottom: 1px solid var(--hairline); vertical-align: top; }
.tm-table tr.selected td { background: var(--panel); }
.tm-kpi-row { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline); margin: 16px 0 8px; }
.tm-kpi { display: flex; flex-direction: column; gap: 2px; padding: 16px 16px 14px 0; margin-right: 16px; border-right: 1px solid var(--hairline); text-decoration: none; color: inherit; position: relative; }
.tm-kpi:last-child { border-right: 0; margin-right: 0; }
.tm-kpi-val { font: 700 28px/1.15 "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); }
.tm-kpi-val.accent { color: var(--accent); }
.tm-kpi-lbl { font-size: 12px; color: var(--muted); }
.tm-kpi-trend { font-size: 12px; font-weight: 600; color: var(--muted); }
.tm-kpi-trend.good { color: var(--good); }
.tm-kpi-trend.bad { color: var(--bad); }
.tm-kpi-chev { position: absolute; right: 14px; top: 20px; color: var(--muted); font-size: 18px; }
.tm-grid-2 { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 36px; align-items: start; }
.tm-grid-5 { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 20px; }
.tm-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
.tm-bar-track { height: 6px; background: var(--hairline); border-radius: 3px; overflow: hidden; }
.tm-bar-fill { height: 100%; background: var(--accent); }
.tm-bar-fill.bad { background: var(--bad); }
.tm-bar-fill.good { background: var(--good); }
.tm-bar-fill.warn { background: var(--warn); }
.tm-muted { color: var(--muted); }
.tm-good { color: var(--good); }
.tm-bad { color: var(--bad); }
.tm-warn { color: var(--warn); }
.tm-placeholder { padding: 32px 0; color: var(--muted); font-size: 14px; }
.tm-empty-note { color: var(--muted); font-size: 13px; padding: 12px 0; }
.sessions-list { max-height: 45vh; overflow-y: auto; }
.sessions-row { display: flex; align-items: center; gap: 8px; padding: 6px 4px; font-size: 13px; border-bottom: 1px solid var(--hairline); }
.sessions-group { padding: 8px 4px 4px; font-size: 12px; font-weight: 700; color: var(--muted); }
.sessions-meta { margin-left: auto; font-size: 11px; color: var(--muted); white-space: nowrap; }
.tm-pill-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 16px; }
.tm-details { border-bottom: 1px solid var(--hairline); padding: 8px 0; }
.tm-details summary { cursor: pointer; font-weight: 600; font-size: 13px; color: var(--ink); }
.tm-causes-layout { grid-template-columns: minmax(240px, 320px) minmax(0, 1fr); gap: 40px; }
.tm-causes-rail { display: flex; flex-direction: column; }
.tm-causes-list { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); margin-top: 8px; }
.tm-cause-item { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 6px; border: 0; border-bottom: 1px solid var(--hairline); background: transparent; color: var(--ink); font: 500 13px "IBM Plex Sans", system-ui, sans-serif; text-align: left; cursor: pointer; }
.tm-cause-item:hover { background: var(--panel); }
.tm-cause-item.active { background: var(--panel); color: var(--accent); font-weight: 700; }
.tm-cause-name { flex: 1 1 auto; min-width: 0; }
.tm-cause-count { flex: 0 0 auto; font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 12px; }
.tm-cause-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.tm-cause-events { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); }
.tm-cause-events > div, .tm-cause-event { display: flex; align-items: center; gap: 16px; padding: 8px 0; border-bottom: 1px solid var(--hairline); font-size: 13px; }
.tm-subtabs { display: flex; align-items: center; gap: 20px; border-bottom: 1px solid var(--hairline); margin-bottom: 16px; }
.tm-subtab { appearance: none; background: transparent; border: 0; border-bottom: 2px solid transparent; padding: 10px 0; font: 500 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); cursor: pointer; }
.tm-subtab.active { color: var(--accent); font-weight: 700; border-bottom-color: var(--accent); }
/* Work > Paths (board 09) */
.tm-work-paths { display: flex; flex-direction: column; gap: 10px; }
.tm-paths-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; padding: 8px 0 14px; border-bottom: 1px solid var(--hairline); }
.tm-paths-toggle { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.tm-paths-caption { font-size: 12px; color: var(--muted); margin-left: 6px; }
.tm-paths-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; font-size: 13px; color: var(--ink); }
.tm-paths-legend-item { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; }
.tm-paths-table th, .tm-paths-table td { padding: 14px 16px 14px 0; }
.tm-paths-table th:last-child, .tm-paths-table td:last-child { padding-right: 0; }
.tm-path-cell { min-width: 260px; max-width: 440px; }
.tm-path-label { font-weight: 600; color: var(--ink); margin-bottom: 4px; line-height: 1.4; }
.tm-path-examples { margin-top: 2px; }
.tm-path-examples summary { cursor: pointer; font-size: 12px; color: var(--muted); list-style: none; }
.tm-path-examples summary::-webkit-details-marker { display: none; }
.tm-path-task-list { margin: 8px 0 0; padding-left: 16px; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.tm-ending-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; min-width: 240px; }
.tm-ending-bar { display: flex; align-items: stretch; gap: 2px; width: 180px; height: 10px; border-radius: 2px; overflow: hidden; background: var(--hairline); flex: 0 0 auto; }
.tm-ending-part { display: block; height: 100%; min-width: 3px; }
.tm-ending-part.corrected { background: var(--bad); }
.tm-ending-part.failing { background: var(--warn); }
.tm-ending-part.committed { background: var(--good); }
.tm-ending-part.none { background: var(--node-stroke); }
.tm-paths-oneoff { margin-top: 6px; }
.tm-paths-footer { margin: 8px 0 0; font-size: 12px; }
/* Work > Tasks (board 08) */
.tm-work-tasks { display: flex; flex-direction: column; gap: 12px; }
.tm-tasks-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; padding-bottom: 12px; border-bottom: 1px solid var(--hairline); }
.tm-work-pills { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
.tm-work-pill { appearance: none; background: transparent; border: 0; border-bottom: 2px solid transparent; border-radius: 0; padding: 6px 4px; color: var(--muted); font: 500 13px "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; }
.tm-work-pill:hover { color: var(--ink); }
.tm-work-pill.active { border-color: transparent; border-bottom-color: var(--accent); color: var(--accent); font-weight: 700; }
.tm-task-search { flex: 0 1 280px; min-width: 200px; padding: 7px 10px; font: 400 13px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: var(--panel); border: 1px solid var(--hairline); border-radius: 6px; }
.tm-tasks-list { display: flex; flex-direction: column; }
.tm-task-row { border-bottom: 1px solid var(--hairline); }
.tm-task-head { appearance: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; width: 100%; padding: 12px 6px; border: 0; background: transparent; color: var(--ink); font: 400 14px/1.4 "IBM Plex Sans", system-ui, sans-serif; text-align: left; cursor: pointer; }
.tm-task-head:hover { background: var(--panel); }
.tm-task-glyph { display: inline-block; width: 14px; color: var(--muted); flex: 0 0 14px; }
.tm-task-title { font-weight: 600; color: var(--ink); flex: 1 1 260px; min-width: 0; }
.tm-task-tag { display: inline-flex; align-items: center; font-size: 12px; font-weight: 600; white-space: nowrap; }
.tm-task-dur, .tm-task-count, .tm-task-failed { font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 12px; white-space: nowrap; }
.tm-task-events { display: flex; flex-direction: column; padding: 0 0 10px 28px; }
.tm-task-event { display: grid; grid-template-columns: 76px 120px minmax(0, 1fr) 56px; gap: 12px; align-items: baseline; padding: 6px 8px; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; font-size: 13px; }
.tm-task-event:last-child { border-bottom: 0; }
.tm-task-event:hover { background: var(--panel); }
.tm-ev-time { font-size: 12px; white-space: nowrap; }
.tm-ev-activity { font-weight: 600; color: var(--ink); }
.tm-ev-detail { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 12px; }
.tm-ev-status { font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 12px; font-weight: 600; text-align: right; }
.tm-tasks-footer { margin: 8px 0 0; font-size: 12px; }
/* Work > Helpers (board 10) */
.tm-work-helpers { display: flex; flex-direction: column; gap: 16px; }
.tm-agent-table th, .tm-agent-table td { padding: 12px 14px 12px 0; vertical-align: middle; }
.tm-agent-row { cursor: pointer; }
.tm-agent-row:hover td { background: var(--panel); }
.tm-agent-axis-head { text-align: right; font-size: 11px; color: var(--muted); min-width: 180px; }
.tm-agent-timeline-cell { min-width: 180px; padding-right: 0 !important; }
.tm-agent-track { position: relative; display: block; width: 100%; height: 10px; border-radius: 3px; background: var(--hairline); overflow: hidden; }
.tm-agent-bar { position: absolute; top: 0; bottom: 0; border-radius: 3px; }
.tm-agent-detail { padding: 18px 0 0; border-top: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 8px; }
.tm-agent-detail-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; }
.tm-agent-detail-stats { font-size: 13px; color: var(--ink); }
/* Work > Event detail (board 11) & Step drawer (board 12) */
.tm-event-split { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(300px, 1fr); gap: 32px; align-items: start; }
.tm-event-trace { display: flex; flex-direction: column; gap: 8px; }
.tm-event-trace-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.tm-trace-list { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); }
.tm-trace-row { display: grid; grid-template-columns: 74px 110px minmax(0, 1fr) 52px; gap: 10px; padding: 8px 6px; border-bottom: 1px solid var(--hairline); font-size: 12px; color: var(--ink); text-decoration: none; }
.tm-trace-row:hover, .tm-trace-row.selected { background: var(--panel); }
.tm-event-drawer, .tm-step-drawer { background: transparent; border-left: 1px solid var(--hairline); padding: 4px 0 4px 24px; display: flex; flex-direction: column; gap: 12px; }
.tm-event-drawer-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.tm-event-kv { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 6px 12px; padding: 8px 0; border-bottom: 1px solid var(--hairline); font-size: 13px; }
.tm-event-k { color: var(--muted); }
.tm-event-v { color: var(--ink); word-break: break-word; }
.tm-event-nav { display: flex; gap: 14px; }
/* Work > Flow: embedded full state graph */
.tm-full-graph { display: flex; flex-direction: column; gap: 14px; }
.tm-full-graph-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; padding-bottom: 10px; border-bottom: 1px solid var(--hairline); }
.tm-full-graph-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
.tm-full-graph-group { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
.tm-full-graph-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 320px); gap: 24px; align-items: start; }
.tm-full-graph-canvas { min-width: 0; overflow: auto; background: var(--page); padding: 8px 0; }
.tm-full-graph-canvas .graph-svg { display: block; max-width: 100%; height: auto; }
.tm-full-graph-canvas .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; margin-top: 10px; font-size: 12px; color: var(--muted); }
.tm-full-graph-node-panel { background: transparent; border-left: 1px solid var(--hairline); padding: 4px 0 4px 22px; display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
/* Score, Problems, Compare, First-run shared layout helpers */
.tm-score-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px; }
.tm-score-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 12px 0; }
.tm-score-axes-list, .tm-score-scope-list { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); }
.tm-findings-layout, .tm-files-layout { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr); gap: 28px; align-items: start; }
.tm-findings-side { display: flex; flex-direction: column; gap: 12px; }
.tm-files-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.tm-signal-row, .tm-rule-row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--hairline); font-size: 13px; }
.tm-guard-row td { padding: 12px 14px 12px 0; vertical-align: top; }
.tm-guard-row td:last-child { padding-right: 0; }
.tm-guard-row .tm-pill-row { margin: 0; }
.tm-signal-track, .tm-rule-track { flex: 1 1 auto; height: 6px; background: var(--hairline); border-radius: 3px; overflow: hidden; }
.tm-why-chain { display: flex; flex-direction: column; gap: 0; padding: 4px 0; border-top: 1px solid var(--hairline); }
.tm-why-step { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 16px; padding: 10px 0; border-bottom: 1px solid var(--hairline); font-size: 13px; }
.tm-why-step-last { font-weight: 600; color: var(--ink); }
.tm-fix-item { padding: 12px 0; border-bottom: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 6px; }
.tm-fix-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.tm-fix-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.tm-compare-controls, .tm-compare-selectors { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; margin: 12px 0; }
.tm-compare-stats { display: flex; flex-wrap: wrap; gap: 24px; padding: 12px 0; border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline); }
.tm-mirror-row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.tm-first-run { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr); gap: 36px; align-items: start; }
.tm-first-steps { display: flex; flex-direction: column; gap: 12px; margin: 12px 0; }
.tm-first-step { display: flex; align-items: baseline; gap: 12px; }
.tm-first-step-num { font-weight: 700; color: var(--accent); font-family: "IBM Plex Mono", ui-monospace, monospace; }
.tm-first-cmd-item { display: flex; flex-direction: column; gap: 4px; margin: 10px 0; }
.tm-first-preview { display: flex; flex-direction: column; gap: 8px; }
.tm-radar-svg { display: block; max-width: 100%; height: auto; }
.tm-radar-label.clickable { cursor: pointer; }
@media (max-width: 960px) {
  .tm-event-split, .tm-full-graph-layout, .tm-findings-layout, .tm-files-layout, .tm-first-run { grid-template-columns: 1fr; }
  .tm-task-event, .tm-trace-row { grid-template-columns: 64px 92px minmax(0, 1fr) 48px; gap: 8px; }
}
@media (max-width: 960px) {
  .tm-top, .tm-sections, .tm-content { padding-left: 16px; padding-right: 16px; }
  .tm-kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tm-kpi { border-right: 0; border-bottom: 1px solid var(--hairline); }
  .tm-grid-2, .tm-grid-3, .tm-grid-5 { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
}
`
