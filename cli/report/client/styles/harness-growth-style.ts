/** Harness · growth page styles. */
export const HARNESS_GROWTH_STYLE = `
/* the page: numbers over two columns, the chart and the picked fix */
.tm-hg .tm-page-top, .tm-hg > .tm-stats { flex: 0 0 auto; }
.tm-hg .tm-page-top, .tm-hp .tm-page-top { margin-bottom: 12px; }
.tm-hg > .tm-stats { margin-bottom: 16px; }
.tm-hg-cols { display: grid; grid-template-columns: minmax(0, 1fr) clamp(340px, 28vw, 404px); gap: clamp(32px, 3.3vw, 48px); border-top: 1px solid var(--hairline); }
.tm-hg-chart { padding-top: 12px; }
.tm-hg-chart-head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
.tm-hg-fix { padding: 12px 0 0 24px; border-left: 1px solid var(--hairline); }
.tm-hg-meta, .tm-hg-when { font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-hg-meta { margin: 4px 0 16px; }
.tm-hg-fix .tm-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 16px; padding-bottom: 16px; border-bottom: 1px solid var(--hairline); }
.tm-hg-fix .tm-stats .tm-stat:nth-child(2) .tm-hint { left: auto; right: 0; }
.tm-hg-h { margin: 0 0 4px; font-size: var(--fs-row); font-weight: 700; }
.tm-hg-text { margin: 0 0 16px; font-size: var(--fs-body); }
.tm-hg-story { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 24px; align-items: baseline; margin: 0; padding-bottom: 14px; border-bottom: 1px solid var(--hairline); }
.tm-hg-note { margin: 0; font-size: var(--fs-body); }
.tm-hg-code { margin: 14px 0 0; }
.tm-hg-code a { font-size: var(--fs-body); font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-hg-code a:hover { text-decoration: underline; }
.tm-hg-method { display: flex; flex-direction: column; gap: 12px; }
.tm-hg-method h3 { margin: 16px 0 0; }
.tm-hg-method ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
@media (max-width: 1200px) {
  .tm-hg-cols { grid-template-columns: minmax(0, 1fr); }
  .tm-hg-fix { padding-left: 0; border-left: 0; }
}
.tm-hgrow-stage { flex: none; font-size: var(--fs-body); font-weight: 600; color: var(--accent); text-decoration: none; white-space: nowrap; }
.tm-hgrow-stage:hover { text-decoration: underline; }
.tm-hgrow-stage:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.tm-hgchart { position: relative; max-width: 1376px; margin: 8px 0 0; }
.tm-hgchart-svg { display: block; width: 100%; height: auto; overflow: visible; font-family: "IBM Plex Sans", system-ui, sans-serif; }
.tm-hgchart-grid { stroke: var(--hairline); stroke-width: 1; }
.tm-hgchart-tick { font-size: 11px; fill: var(--muted); }
.tm-hgchart .mono, .tm-hgrow-table .mono, .tm-stage .mono { font-family: "IBM Plex Mono", ui-monospace, monospace; }
.tm-hgchart-value { font-size: 16px; font-weight: 700; }
.tm-hgchart-reflabel { font-size: 12px; }
.tm-hgchart-pin-label { font-size: 12px; font-weight: 600; }
.tm-hgchart-pin-sub { font-size: 11px; }
.tm-hgchart-pinwrap { cursor: pointer; }
.tm-hgchart-pinwrap:focus { outline: none; } /* its box would cover the chart from name to pin: the name and the pin show the focus instead */
.tm-hgchart-pinwrap:focus-visible .tm-hgchart-pin-label { fill: var(--accent); text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 3px; }
.tm-hgchart-pinwrap:focus-visible .tm-hgchart-pin { stroke: var(--accent); stroke-width: 5; }
.tm-hgchart-pinwrap:hover .tm-hgchart-pin-label { text-decoration: underline; }
/* drawn at its real size beside the picked fix: nothing under 13px */
.tm-hgchart.compact .tm-hgchart-tick, .tm-hgchart.compact .tm-hgchart-reflabel, .tm-hgchart.compact .tm-hgchart-pin-label, .tm-hgchart.compact .tm-hgchart-pin-sub, .tm-hgchart.compact .tm-hgchart-tip { font-size: 13px; }
.tm-hgchart.compact .tm-hgchart-value { font-size: 18px; }
.tm-hgchart.compact .tm-hgchart-pinwrap[aria-current="true"] .tm-hgchart-pin-label { font-weight: 700; }
/* a narrower window draws the chart smaller, so its words are set larger to stay 13px on screen */
@media (min-width: 1201px) and (max-width: 1420px) { .tm-hgchart.compact .tm-hgchart-tick, .tm-hgchart.compact .tm-hgchart-reflabel, .tm-hgchart.compact .tm-hgchart-pin-label, .tm-hgchart.compact .tm-hgchart-pin-sub { font-size: 15px; } }
.tm-hgchart-hit { outline: none; }
.tm-hgchart-hit:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-hgchart-tip { position: absolute; transform: translate(-50%, calc(-100% - 14px)); padding: 4px 8px; font-size: 12px; white-space: nowrap; color: var(--ink); background: var(--page); border: 1px solid var(--hairline); border-radius: 6px; pointer-events: none; }
.tm-hgchart-tip[hidden] { display: none; }

.tm-hgrow-strips { max-width: 1376px; border-top: 1px solid var(--hairline); }
.tm-hgrow-strip { padding: 12px 0 4px; border-bottom: 1px solid var(--hairline); }
.tm-hgrow-strip-text { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 16px; padding-left: 4.07%; }
.tm-hgrow-strip-label { font-size: 14px; font-weight: 600; color: var(--ink); }
.tm-hgrow-strip-change { font: 700 18px "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); }
.tm-hgrow-strip-change.none { font: 400 14px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); }
.tm-hgrow-strip-meaning { font-size: 13px; color: var(--muted); }
.tm-hgrow-spark { display: block; width: 100%; height: auto; margin-top: 2px; }
.tm-hgrow-foot { max-width: 1080px; margin: 0; }

.tm-hgrow-table { max-width: 1376px; overflow-x: auto; font-size: 13px; }
.tm-hgrow-table summary { cursor: pointer; font-weight: 600; color: var(--muted); }
.tm-hgrow-table table { width: 100%; margin-top: 8px; border-collapse: collapse; }
.tm-hgrow-table th { text-align: left; font-weight: 600; color: var(--muted); padding: 6px 12px 6px 0; border-bottom: 1px solid var(--hairline); }
.tm-hgrow-table td { padding: 6px 12px 6px 0; border-bottom: 1px solid var(--hairline); vertical-align: top; }

.tm-hgrow-early { max-width: 760px; margin: 8px 0 0; }
.tm-hgrow-early-title { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 16px; font-weight: 600; color: var(--ink); }
.tm-hgrow-early-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--warn); }
.tm-hgrow-early-list { margin: 0 0 8px; padding-left: 18px; font-size: 14px; color: var(--ink); }
.tm-hgrow-early-note { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
`
