/** Harness · growth page styles. */
export const HARNESS_GROWTH_STYLE = `
.tm-hgrow-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; max-width: 1376px; }
.tm-hgrow-stage { flex: none; margin-top: 4px; font-size: 13px; font-weight: 600; color: var(--muted); text-decoration: none; white-space: nowrap; }
.tm-hgrow-stage:hover { color: var(--accent); text-decoration: underline; }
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
.tm-hgchart-pinwrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-hgchart-pinwrap:hover .tm-hgchart-pin-label { text-decoration: underline; }
.tm-hgchart-hit { outline: none; }
.tm-hgchart-hit:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-hgchart-tip { position: absolute; transform: translate(-50%, calc(-100% - 14px)); padding: 4px 8px; font-size: 12px; white-space: nowrap; color: var(--ink); background: var(--page); border: 1px solid var(--hairline); border-radius: 6px; pointer-events: none; }
.tm-hgchart-tip[hidden] { display: none; }

.tm-hgrow-strips { max-width: 1376px; margin-top: 8px; border-top: 1px solid var(--hairline); }
.tm-hgrow-strip { padding: 12px 0 4px; border-bottom: 1px solid var(--hairline); }
.tm-hgrow-strip-text { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 16px; padding-left: 4.07%; }
.tm-hgrow-strip-label { font-size: 14px; font-weight: 600; color: var(--ink); }
.tm-hgrow-strip-change { font: 700 18px "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); }
.tm-hgrow-strip-change.none { font: 400 14px "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); }
.tm-hgrow-strip-meaning { font-size: 13px; color: var(--muted); }
.tm-hgrow-spark { display: block; width: 100%; height: auto; margin-top: 2px; }
.tm-hgrow-foot { max-width: 1080px; margin: 14px 0 0; font-size: 12px; color: var(--muted); }

.tm-hgrow-table { max-width: 1376px; margin: 16px 0 0; font-size: 13px; }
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
