/** Owned by the cost page agent (v0.9.3). */
export const COST_STYLE = `
.tm-cost-switch { margin: 6px 0; font-size: 13px; color: var(--muted); }
.tm-cost-switch-btn { background: none; border: 0; padding: 0 4px; font: inherit; color: var(--muted); cursor: pointer; }
.tm-cost-switch-btn.active { font-weight: 700; color: var(--accent); }
.tm-cost-h { font-size: 15px; font-weight: 600; color: var(--ink); margin: 0 0 8px; }
.tm-cost-rule { height: 1px; background: var(--hairline); margin: 20px 0; }
.tm-cost-strip { width: 100%; height: auto; display: block; }
.tm-cost-seg { stroke: var(--page); stroke-width: 2; }
.tm-cost-thinking { fill: var(--accent); }
.tm-cost-waiting { fill: var(--asagi); }
.tm-cost-other { fill: var(--node-outline); }
.tm-cost-stub { fill: var(--hairline); }
.tm-cost-axis { fill: var(--muted); font-family: 'IBM Plex Mono', monospace; font-size: 11px; }
.tm-cost-yline { stroke: var(--hairline); stroke-width: 1; }
.tm-cost-legend { font-size: 12px; color: var(--muted); margin: 8px 0 4px; }
.tm-cost-legend span { margin-right: 14px; }
.tm-cost-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }
.tm-cost-dot.tm-cost-thinking { background: var(--accent); }
.tm-cost-dot.tm-cost-waiting { background: var(--asagi); }
.tm-cost-dot.tm-cost-other { background: var(--node-outline); }
.tm-cost-busiest { font-size: 13px; color: var(--muted); margin: 4px 0 0; }
.tm-cost-cols { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 32px; }
@media (max-width: 760px) { .tm-cost-cols { grid-template-columns: 1fr; } }
.tm-cost-row { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(80px, 2fr) 84px 48px; gap: 10px; align-items: center; padding: 5px 0; font-size: 13px; }
.tm-cost-name { color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tm-cost-row.tm-cost-top .tm-cost-name { font-weight: 700; color: var(--accent); }
.tm-cost-track { height: 10px; background: var(--track); border-radius: 2px; }
.tm-cost-bar { display: block; height: 10px; border-radius: 2px; background: var(--node-outline); }
.tm-cost-row.tm-cost-top .tm-cost-bar { background: var(--accent); }
.tm-cost-num, .tm-cost-share { font-family: 'IBM Plex Mono', monospace; color: var(--muted); font-size: 12px; text-align: right; white-space: nowrap; }
.tm-cost-big { font-size: 26px; font-weight: 600; color: var(--ink); margin: 0 0 4px; }
.tm-cost-anchor { font-size: 13px; color: var(--muted); margin: 0 0 6px; }
.tm-cost-anchor.good { color: var(--good); }
.tm-cost-anchor.bad { color: var(--bad); }
.tm-cost-note { font-size: 12px; color: var(--muted); margin: 0 0 14px; }
.tm-cost-steps { list-style: none; padding: 0; margin: 0 0 8px; font-size: 13px; }
.tm-cost-steps li { padding: 4px 0; border-top: 1px solid var(--hairline); }
.tm-cost-steps .tm-cost-num { display: inline; }
.tm-cost-link { font-size: 13px; color: var(--accent); }
.tm-cost-details { margin-top: 8px; font-size: 12px; }
.tm-cost-details summary { cursor: pointer; color: var(--accent); }
`
