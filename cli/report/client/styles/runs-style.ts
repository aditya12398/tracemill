/** Compare → Before and after (board 5). Classes prefixed tm-runs- and tm-cmp-. */
export const RUNS_STYLE = `
.tm-runs-by-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; margin: 0 0 10px; font-size: var(--fs-label); }
.tm-runs-by { background: none; border: 0; padding: 0; font: inherit; color: var(--muted); cursor: pointer; }
.tm-runs-by:hover { color: var(--ink); }
.tm-runs-by-on { font-weight: 700; color: var(--accent); }
.tm-compare-runs .tm-t4-sides { margin-bottom: 8px; }
.tm-compare-runs .tm-t4-side { min-width: 260px; }
.tm-cmp-select { max-width: min(420px, 100%); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 var(--fs-row) "IBM Plex Sans", system-ui, sans-serif; background: var(--page); color: inherit; border: 0; padding: 0 22px 0 0; cursor: pointer; field-sizing: content; }
.tm-cmp-tally { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; margin: 0 0 8px; color: var(--muted); }
.tm-cmp-count { color: var(--ink); }
.tm-cmp-count .tm-num { font-size: var(--fs-num); margin-right: 4px; }
.tm-cmp-count.better { color: var(--good); } .tm-cmp-count.worse { color: var(--bad); } .tm-cmp-count.missing { color: var(--muted); }
.tm-cmp-count .tm-num { color: inherit; }
.tm-cmp-thin-count { font-size: var(--fs-label); }
.tm-cmp-line { display: grid; grid-template-columns: minmax(140px, 190px) minmax(56px, 90px) minmax(56px, 90px) minmax(0, 1fr); gap: 0 10px; align-items: center; }
.tm-cmp-axis-title { margin: 0 0 4px; padding-left: 40%; text-align: center; font-size: var(--fs-body); }
.tm-cmp-headings { font-size: var(--fs-label); font-weight: 600; }
.tm-cmp-ends { display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; }
.tm-cmp-ends > :first-child { text-align: right; }
.tm-cmp-group { grid-column: span 3; margin: 0; padding: 8px 0 2px; font-size: var(--fs-row); font-weight: 700; }
.tm-cmp-row { width: calc(100% + 10px); box-sizing: border-box; min-height: 40px; padding: 0 0 0 7px; margin: 0 0 0 -10px; border: 0; border-left: 3px solid transparent; background: none; color: var(--ink); font: var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; text-align: left; cursor: pointer; }
.tm-cmp-group-line { margin-left: -10px; padding-left: 7px; border-left: 3px solid transparent; }
.tm-cmp-row:hover { background: var(--track); }
.tm-cmp-row:focus-visible, .tm-cmp-tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-cmp-row.selected { border-left-color: var(--accent); }
.tm-cmp-label { font-size: var(--fs-row); font-weight: 600; }
.tm-cmp-row.selected .tm-cmp-label { color: var(--accent); font-weight: 700; }
.tm-cmp-a, .tm-cmp-b { font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; }
.tm-cmp-a { color: var(--muted); }
.tm-cmp-headings .tm-cmp-b { color: var(--accent); }
.tm-cmp-both { grid-column: span 2; }
.tm-cmp-plot { display: grid; grid-template-columns: 1fr 1fr; align-self: stretch; }
.tm-cmp-half { display: flex; align-items: center; gap: 10px; min-width: 0; }
.tm-cmp-half.worse { justify-content: flex-end; border-right: 1.5px solid var(--ink); }
.tm-cmp-half.better { justify-content: flex-start; }
.tm-cmp-bar { flex: 0 1 auto; height: 22px; width: calc(52% * var(--size)); min-width: 3px; border-radius: 2px; }
.tm-cmp-bar.better { background: var(--good); } .tm-cmp-bar.worse { background: var(--bad); }
.tm-cmp-row.thin .tm-cmp-bar { opacity: 0.35; }
.tm-cmp-row.thin .tm-cmp-change { color: var(--muted); }
.tm-cmp-change { line-height: 1.2; }
.tm-cmp-words { padding-left: 14px; color: var(--muted); }
.tm-cmp-aside { min-width: 0; padding-left: 22px; border-left: 1px solid var(--hairline); }
.tm-cmp-tabs { display: flex; flex-wrap: wrap; gap: 4px 28px; margin-bottom: 14px; border-bottom: 1px solid var(--hairline); }
.tm-cmp-tab { background: none; border: 0; border-bottom: 3px solid transparent; padding: 0 0 6px; color: var(--muted); font: var(--fs-row) "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; }
.tm-cmp-tab[aria-selected="true"] { color: var(--accent); font-weight: 700; border-bottom-color: var(--accent); }
.tm-cmp-pane-title { margin: 0 0 4px; font-size: var(--fs-row); font-weight: 700; }
.tm-cmp-pane-side { margin: 14px 0 4px; font-size: var(--fs-row); font-weight: 600; white-space: pre-wrap; }
.tm-cmp-pane-side.a { color: var(--muted); } .tm-cmp-pane-side.b { color: var(--accent); }
.tm-cmp-note { margin: 0 0 8px; font-size: var(--fs-label); color: var(--muted); }
.tm-cmp-none, .tm-cmp-reading { margin: 10px 0; font-size: var(--fs-body); line-height: 1.45; }
.tm-cmp-strip, .tm-cmp-scatter { display: block; width: 100%; height: auto; overflow: visible; }
.tm-cmp-strip circle.a { fill: none; stroke: var(--muted); stroke-width: 2; pointer-events: all; }
.tm-cmp-strip circle.b { fill: var(--accent); }
.tm-cmp-tick { fill: var(--ink); }
.tm-cmp-grid { stroke: var(--hairline); stroke-width: 1; }
.tm-cmp-tickline { stroke: var(--muted); stroke-width: 1; }
.tm-cmp-mid, .tm-cmp-usual { stroke: var(--muted); stroke-width: 1.5; stroke-dasharray: 6 5; }
.tm-cmp-val { fill: var(--muted); font: var(--fs-label) "IBM Plex Mono", ui-monospace, monospace; }
.tm-cmp-val.mid { fill: var(--ink); }
.tm-cmp-scatter circle.other { fill: var(--muted); opacity: 0.75; }
.tm-cmp-scatter circle.a { fill: var(--muted); } .tm-cmp-scatter circle.b { fill: var(--accent); }
.tm-cmp-scatter circle.open { fill: var(--page); stroke: var(--muted); stroke-width: 2; opacity: 1; }
.tm-cmp-scatter circle.b.open { stroke: var(--accent); stroke-width: 3; }
.tm-cmp-scatter circle.a.open { stroke-width: 3; }
.tm-cmp-arrow { stroke: var(--ink); stroke-width: 2; }
.tm-cmp-head { fill: var(--ink); }
.tm-cmp-letter { font: 700 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; fill: var(--muted); }
.tm-cmp-letter.b { fill: var(--accent); }
.tm-cmp-care { margin-top: 18px; padding-top: 12px; border-top: 1px solid var(--hairline); }
.tm-cmp-care h3 { margin: 0 0 4px; font-size: var(--fs-row); font-weight: 700; }
.tm-cmp-care p { margin: 0; color: var(--muted); font-size: var(--fs-body); line-height: 1.45; }
.tm-setups-table th { font-size: var(--fs-label); }
.tm-setups-table td { font-size: var(--fs-row); padding-top: 9px; padding-bottom: 9px; }
.tm-runs-h { margin: 0 0 10px; font-size: var(--fs-row); font-weight: 600; }
.tm-runs-links { display: flex; flex-wrap: wrap; gap: 12px 20px; margin: 16px 0 0; font-size: var(--fs-label); }
.tm-runs-link { color: var(--muted); text-decoration: none; }
.tm-runs-link:hover { color: var(--ink); }
`
