/** Work → Flow: the diagram on the left, the findings and the picked step on the right. No boxes. */
export const FLOW_STYLE = `
.tm-flow-modes { display: flex; align-items: center; gap: 24px; flex: 0 0 auto; }
.tm-flow-mode { appearance: none; background: transparent; border: 0; border-bottom: 3px solid transparent; padding: 6px 0; cursor: pointer; font: 400 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; color: var(--muted); white-space: nowrap; }
.tm-flow-mode.active { color: var(--accent); font-weight: 700; border-bottom-color: var(--accent); }
.tm-flow-mode[data-flow-mode="full"] { margin-left: 16px; color: var(--accent); font-weight: 600; }
.tm-flow-mode:focus-visible, .tm-flow-link:focus-visible, .tm-flow-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-flow-cols { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 20px; }
.tm-flow-left { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; padding-right: 20px; border-right: 1px solid var(--hairline); }
.tm-flow-map svg { display: block; width: 100%; height: auto; }
.tm-flow-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 40px; font-size: var(--fs-label); color: var(--muted); }
.tm-flow-legend .tm-panel-more { margin-left: auto; }
.tm-flow-key::before { content: ""; display: inline-block; width: 28px; margin-right: 10px; vertical-align: middle; border-top: 3px solid var(--asagi); }
.tm-flow-key.back::before { border-top: 2px dashed var(--bad); }
.tm-flow-side { min-width: 0; font-size: var(--fs-body); line-height: 1.45; color: var(--ink); }
.tm-flow-side p { margin: 0; }
.tm-flow-side .tm-flow-sub { margin-bottom: 16px; }
.tm-flow-finding { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding-bottom: 16px; margin-bottom: 16px; border-bottom: 1px solid var(--hairline); }
.tm-flow-figure { display: flex; align-items: flex-start; gap: 24px; }
.tm-flow-figure > .tm-num { min-width: 86px; }
.tm-flow-also { color: var(--muted); }
.tm-flow-link { color: var(--accent); font-weight: 600; text-decoration: none; }
.tm-flow-picked { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.tm-flow-picked-head { display: flex; align-items: center; justify-content: space-between; align-self: stretch; gap: 16px; }
.tm-flow-picked .tm-stats { align-self: stretch; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 8px 0 12px; }
.tm-flow-close { appearance: none; background: transparent; border: 0; padding: 0 4px; cursor: pointer; font-size: 20px; color: var(--muted); }
.tm-flow-colour { display: inline-flex; align-items: center; gap: 6px; margin-left: 12px; }
.tm-flow-dot { width: 8px; height: 8px; border-radius: 999px; }
@media (min-width: 1201px) and (min-height: 700px) {
  .tm-locked > .tm-flow-cols { flex: 1 1 0; min-height: 0; grid-template-rows: minmax(0, 1fr); }
  .tm-flow-cols .tm-flow-map { flex: 1 1 0; min-height: 0; }
  .tm-flow-cols .tm-flow-map svg { height: 100%; }
}
@media (max-width: 1200px) {
  .tm-flow-cols { grid-template-columns: minmax(0, 1fr); }
  .tm-flow-left { padding-right: 0; border-right: 0; }
}
`
