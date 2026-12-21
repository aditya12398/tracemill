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
.tm-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 14px; margin-bottom: 16px; border-left: 3px solid var(--warn); background: var(--panel); font-size: 13px; color: var(--ink); }
.tm-banner.bad { border-left-color: var(--bad); }
.tm-banner.info { border-left-color: var(--accent); }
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
