/** Score page: from 100 down. Palette: CSS variables only.
 * The rule marker mixes a little ink into the warn token, which alone is just under 3:1 on the light page. */
export const SCORE_STYLE = `
.tm-score-top .tm-answer { margin-bottom: 0; }
.tm-score-notes { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: -12px 0 16px; font-size: var(--fs-label); color: var(--muted); }
.tm-score-notes p { margin: 0; }
.tm-side-panel-body .tm-score-scope { margin-bottom: 32px; }
.tm-side-panel-body .tm-score-scope h3 { margin-top: 0; }
.tm-side-panel-body .tm-score-scope p { margin-top: 10px; }
.tm-score-method .tm-grid-2 { grid-template-columns: minmax(0, 1fr); gap: 14px; }
.tm-score-mode-wrap { margin-top: 12px; }
.tm-score-mode-select { font-family: 'IBM Plex Sans', sans-serif; font-size: var(--fs-label); color: var(--ink); background: var(--page); border: 1px solid var(--hairline); padding: 4px 6px; }
/* one part's weekly trend, in its side panel */
.tm-score-trend { margin-top: 24px; padding-top: 12px; border-top: 1px solid var(--hairline); }
.tm-score-trend-svg { width: 100%; height: auto; display: block; }
.tm-score-ref { stroke: var(--hairline); stroke-width: 1; stroke-dasharray: 4 3; }
.tm-score-ref-label, .tm-score-trend-date, .tm-score-trend-n { font: 400 9px 'IBM Plex Mono', ui-monospace, monospace; fill: var(--muted); }
.tm-score-trend-val { font: 400 10px 'IBM Plex Mono', ui-monospace, monospace; fill: var(--ink); }
.tm-score-trend-dot { fill: var(--accent); }
.tm-score-trend-line { stroke: var(--accent); stroke-width: 2; }
.tm-score-part p { margin-top: 10px; }
.tm-score-scope-tabs { display: flex; gap: 16px; margin-top: 8px; border-bottom: 1px solid var(--hairline); }
.tm-wf { --wf-cols: 112px 98px minmax(0, 1fr) 40%; }
.tm-wf-row { display: grid; grid-template-columns: var(--wf-cols); align-items: stretch; border-bottom: 1px solid var(--hairline); }
.tm-wf-row > * { min-width: 0; }
.tm-wf-head { padding-bottom: 8px; font-size: var(--fs-label); color: var(--muted); }
.tm-wf-head .tm-wf-chart { height: 1.3em; }
.tm-wf-tick-label { position: absolute; transform: translateX(-50%); font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.tm-wf-chart { position: relative; margin-right: 56px; }
.tm-wf-grid { position: absolute; top: 0; bottom: 0; border-left: 1px dashed var(--hairline); }
.tm-wf-drop, .tm-wf-missing { min-height: clamp(78px, 9vh, 100px); }
.tm-wf-drop { position: relative; }
.tm-wf-drop.first::before { content: ''; position: absolute; left: -12px; top: 10px; bottom: 10px; width: 3px; background: var(--accent); }
.tm-wf-name { align-self: center; font-size: var(--fs-row); font-weight: 600; overflow-wrap: anywhere; }
.tm-wf-drop.first .tm-wf-name, .tm-wf-score .tm-wf-name { color: var(--accent); font-weight: 700; }
.tm-wf .tm-panel-more { font: inherit; color: inherit; text-align: left; }
.tm-wf .tm-panel-more::after { content: ' ›'; color: var(--accent); }
.tm-wf-rest .tm-panel-more { margin-right: 10px; }
.tm-wf-points { align-self: center; justify-self: start; font-size: 22px; font-weight: 400; color: var(--bad); }
.tm-wf-drop.first .tm-wf-points { font-size: var(--fs-num-sm); }
.tm-wf-bar { position: absolute; z-index: 1; top: calc(50% - 12px); height: 24px; min-width: 2px; border-radius: 2px; background: var(--bad); opacity: .8; }
.tm-wf-drop.first .tm-wf-bar { opacity: 1; }
.tm-wf-bar:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* from this bar's foot to the next bar's top, rows being one height */
.tm-wf-link { position: absolute; top: calc(50% + 12px); height: calc(100% - 23px); width: 1px; background: var(--ink); }
.tm-wf-outline { position: absolute; top: calc(50% - 12px); height: 24px; box-sizing: border-box; padding: 0 10px; border: 1px dashed var(--muted); border-radius: 2px; font-size: var(--fs-label); line-height: 22px; color: var(--muted); white-space: nowrap; }
.tm-wf-behind { display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 7px 0; overflow-wrap: anywhere; }
.tm-wf-head .tm-wf-behind, .tm-wf-head > span { padding: 0; }
.tm-wf-title { font-size: var(--fs-body); }
.tm-wf-detail, .tm-wf-repeat, .tm-wf-behind.tm-muted { font-size: var(--fs-label); color: var(--muted); }
.tm-wf-repeat { display: flex; align-items: center; gap: 14px; }
.tm-wf-track { flex: 0 0 170px; height: 7px; border-radius: 2px; background: var(--track); overflow: hidden; }
.tm-wf-track > span { display: block; height: 100%; background: var(--bad); }
.tm-wf-others { min-height: 42px; font-size: 14px; color: var(--muted); }
.tm-wf-others .tm-wf-name { padding-right: 12px; }
.tm-wf-others:not(:has(.tm-wf-name:empty)) { grid-template-columns: var(--wf-cols); }
.tm-wf-others .tm-wf-name { grid-column: 1 / span 2; }
.tm-wf-rest { grid-column: 3; align-self: center; }
.tm-wf-score { min-height: 62px; }
.tm-wf-total { grid-column: 2 / span 1; display: flex; align-items: baseline; gap: 10px; align-self: center; white-space: nowrap; }
.tm-wf-number { font-size: 40px; font-weight: 400; line-height: 1.2; color: var(--accent); }
.tm-wf-usual { position: relative; z-index: 1; font-size: 14px; color: var(--muted); }
.tm-wf-score .tm-wf-chart { grid-column: 3; }
.tm-wf-you { position: absolute; top: 8px; bottom: 8px; padding-left: 10px; border-left: 3px solid var(--accent); display: flex; align-items: center; font-size: 14px; font-weight: 600; color: var(--accent); }
.tm-score-lower { display: grid; grid-template-columns: minmax(0, 1fr) 40%; margin-top: 14px; }
.tm-score-lower > :only-child { grid-column: 1; }
.tm-wk-chart { padding: 0 24px; }
.tm-wk-plot { position: relative; height: 108px; margin-top: 40px; }
@media (min-height: 1000px) { .tm-wk-plot { height: 180px; } }
.tm-wk-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.tm-wk-line { stroke: var(--accent); stroke-width: 3; }
.tm-wk-dot { position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: var(--accent); }
.tm-wk-dot.newest { width: 12px; height: 12px; margin: -6px 0 0 -6px; }
.tm-wk-value { position: absolute; transform: translate(-50%, calc(-100% - 8px)); font-size: var(--fs-body); color: var(--muted); }
.tm-wk-value.below { transform: translate(-50%, 8px); }
.tm-wk-value.first { transform: translate(12px, -50%); }
.tm-wk-value.newest { color: var(--ink); }
.tm-wk-axis { position: relative; height: 20px; margin-top: 8px; }
.tm-wk-date { position: absolute; transform: translateX(-50%); white-space: nowrap; font: 400 var(--fs-label) 'IBM Plex Mono', ui-monospace, monospace; color: var(--muted); }
.tm-wk-rule { position: absolute; top: -34px; bottom: -6px; border-left: 2px dashed color-mix(in srgb, var(--warn) 85%, var(--ink)); }
.tm-wk-rule::before { content: ''; position: absolute; top: -8px; left: -6px; width: 10px; height: 10px; border-radius: 50%; background: color-mix(in srgb, var(--warn) 85%, var(--ink)); }
.tm-wk-rule-label { position: absolute; top: -13px; left: 12px; white-space: nowrap; font-size: var(--fs-label); font-weight: 600; color: color-mix(in srgb, var(--warn) 85%, var(--ink)); }
.tm-wk-rule.right .tm-wk-rule-label { left: auto; right: 14px; }
.tm-wk-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; }
.tm-wk-mixed { margin: 0; font-size: var(--fs-label); }
.tm-rule p { margin: 4px 0 0; font-size: var(--fs-label); }
.tm-rule-text { margin: 0; font-size: var(--fs-row); font-weight: 600; overflow-wrap: anywhere; }
.tm-rule-rate { display: flex; align-items: center; gap: 20px; margin-top: 16px; font-size: var(--fs-label); }
.tm-rule-rate > span:last-child { display: flex; flex-direction: column; }
.tm-rule-num { font-size: var(--fs-num-sm); font-weight: 400; white-space: nowrap; }
.tm-rule p.tm-rule-score { margin-top: 16px; font-size: 14px; }
@media (max-width: 900px) {
  .tm-wf { --wf-cols: 90px 70px minmax(0, 1fr); }
  .tm-wf-row > .tm-wf-behind { grid-column: 1 / -1; }
  .tm-wf-chart { margin-left: 16px; min-height: 28px; }
  .tm-wf-link { display: none; }
  .tm-wf-head > .tm-wf-behind { display: none; }
  .tm-score-lower { grid-template-columns: minmax(0, 1fr); gap: 24px; }
}
`
