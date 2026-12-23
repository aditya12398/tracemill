/** Owned by the judge page agent (v0.9.3). Hairlines and whitespace, no boxes. Palette as CSS variables only. */
export const JUDGE_STYLE = `
.tm-privacy-sent td.tm-privacy-off { min-width: 300px; }
.tm-privacy-sent .tm-cmd-box { flex-wrap: wrap; gap: 6px; }
.tm-privacy-sent .tm-cmd-code { overflow-wrap: normal; white-space: nowrap; }
.tm-judge-tag { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: 13px; color: var(--muted); }
.tm-judge-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; flex: none; }
.tm-judge-dot.good, .tm-judge-seg.yes { background: var(--good); }
.tm-judge-dot.bad, .tm-judge-seg.no { background: var(--bad); }
.tm-judge-dot.warn { background: var(--warn); }
.tm-judge-dot.node, .tm-judge-seg.unsure { background: var(--node-outline); }
.tm-judge-mark.yes { fill: var(--good); }
.tm-judge-mark.no { fill: var(--bad); }
.tm-judge-mark.unsure { fill: var(--node-outline); }
.tm-judge-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; max-width: 1080px; padding: 18px 0; border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline); }
.tm-judge-col { display: flex; flex-direction: column; gap: 6px; }
.tm-judge-col h3 { margin: 12px 0 2px; font-size: 14px; font-weight: 600; color: var(--ink); }
.tm-judge-col h3:first-child { margin-top: 0; }
.tm-judge-bar { display: flex; gap: 2px; height: 10px; margin: 6px 0 4px; }
.tm-judge-seg { display: block; height: 100%; }
.tm-judge-value { margin: 2px 0; font: 600 22px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); }
.tm-judge-grid { display: block; max-width: 100%; height: auto; margin: 10px 0 8px; }
.tm-judge-legend { display: flex; flex-wrap: wrap; gap: 14px; margin: 0; font-size: 13px; color: var(--ink); }
.tm-judge-key { display: inline-flex; align-items: center; gap: 6px; }
.tm-judge-table td { vertical-align: top; }
.tm-judge-active { color: var(--accent); font-weight: 700; }
`
