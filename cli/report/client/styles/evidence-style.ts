/** Owned by the evidence page agent (v0.9.3). Variables only, no boxes: areas are split by hairlines and whitespace. */
export const EVIDENCE_STYLE = `
.tm-evidence-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; padding: 10px 0; border-bottom: 1px solid var(--hairline); }
.tm-evidence-tab { background: transparent; border: 0; border-bottom: 2px solid transparent; padding: 4px 0; font: inherit; color: var(--ink); cursor: pointer; }
.tm-evidence-tab.active { font-weight: 700; color: var(--accent); border-bottom-color: var(--accent); }
.tm-evidence-tab-count { color: var(--muted); font-family: 'IBM Plex Mono', monospace; font-size: 12px; margin-left: 2px; }
.tm-evidence-rule { margin-left: auto; color: var(--muted); font-size: 13px; }
.tm-evidence-rule-select { font: inherit; color: var(--ink); background: var(--page); border: 1px solid var(--hairline); padding: 2px 6px; }
.tm-evidence-layout { display: grid; grid-template-columns: minmax(0, 62%) minmax(0, 1fr); gap: 0; }
.tm-evidence-list { padding-right: 24px; border-right: 1px solid var(--hairline); min-width: 0; }
.tm-evidence-pane-host { padding-left: 24px; min-width: 0; }
.tm-evidence-group-head { font-size: 13px; font-weight: 600; color: var(--ink); margin: 18px 0 4px; }
.tm-evidence-row { display: grid; grid-template-columns: 62px 96px minmax(0, 1fr); gap: 2px 12px; padding: 7px 0 7px 10px; border-bottom: 1px solid var(--hairline); cursor: pointer; position: relative; }
.tm-evidence-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-evidence-row.selected { box-shadow: inset 2px 0 0 var(--accent); }
.tm-evidence-row.selected .tm-evidence-tool { color: var(--accent); }
.tm-evidence-time { font-size: 12px; }
.tm-evidence-tool { font-weight: 700; color: var(--ink); }
.tm-evidence-target { font-size: 12px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tm-evidence-reason { grid-column: 2 / span 2; font-size: 13px; }
.tm-evidence-more { margin-top: 6px; }
.tm-evidence-pane { min-width: 0; }
.tm-evidence-pane-title { font-size: 18px; font-weight: 600; color: var(--ink); margin: 0 0 4px; }
.tm-evidence-tag { margin: 0 0 12px; color: var(--muted); font-size: 13px; }
.tm-evidence-dot { display: inline-block; width: 8px; height: 8px; border-radius: 999px; margin-right: 6px; vertical-align: middle; background: var(--node-outline); }
.tm-evidence-dot-bad { background: var(--bad); }
.tm-evidence-dot-warn { background: var(--warn); }
.tm-evidence-dot-neutral { background: var(--node-outline); }
.tm-evidence-h { font-size: 13px; font-weight: 600; color: var(--ink); margin: 18px 0 6px; }
.tm-evidence-rule-block { border-left: 2px solid var(--accent); padding-left: 12px; }
.tm-evidence-rule-id { font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: var(--ink); }
.tm-evidence-kv { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 4px 12px; margin: 0; font-size: 12px; color: var(--ink); }
.tm-evidence-kv dt { color: var(--muted); }
.tm-evidence-kv dd { margin: 0; overflow-wrap: anywhere; }
.tm-evidence-links p { margin: 6px 0; }
.tm-evidence-foot { margin-top: 18px; }
@media (max-width: 760px) {
  .tm-evidence-layout { grid-template-columns: minmax(0, 1fr); }
  .tm-evidence-list { padding-right: 0; border-right: 0; }
  .tm-evidence-pane-host { padding-left: 0; }
}
`
