/** Diagnostics · Causes page (v0.9.3). Variables only, no boxes: areas are split by hairlines and whitespace. */
export const CAUSES_STYLE = `
.tm-causes-rail .tm-cause-item { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; grid-template-areas: 'dot name min' '. track track'; align-items: center; gap: 4px 12px; width: 100%; padding: 10px 0; background: transparent; border: 0; border-bottom: 1px solid var(--hairline); text-align: left; font: inherit; color: var(--ink); cursor: pointer; }
.tm-cause-item:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-cause-item.active .tm-cause-name { color: var(--accent); font-weight: 600; }
.tm-causes-rail .tm-causes-dot { grid-area: dot; }
.tm-causes-rail .tm-cause-name { grid-area: name; }
.tm-causes-rail .tm-causes-track { grid-area: track; }
.tm-causes-rail .tm-cause-min { grid-area: min; }
.tm-causes-dot { display: inline-block; width: 8px; height: 8px; border-radius: 999px; background: var(--node-outline); }
.tm-causes-dot-top { background: var(--bad); }
.tm-causes-track { display: block; height: 4px; background: var(--track); }
.tm-causes-fill { display: block; height: 100%; background: var(--node-outline); }
.tm-causes-fill.active { background: var(--bad); }
.tm-cause-min { color: var(--muted); text-align: right; font-size: 13px; }
.tm-causes-spend { margin-top: 24px; padding-top: 14px; border-top: 1px solid var(--hairline); }
.tm-causes-spend-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin: 8px 0 0; }
.tm-causes-anchors { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 6px 0 14px; color: var(--muted); font-size: 14px; }
.tm-causes-conf { margin-left: 10px; font-size: 13px; color: var(--muted); }
.tm-causes-happened { margin: 8px 0 0; padding-left: 12px; border-left: 2px solid var(--bad); }
.tm-causes-detail .tm-pop-title { margin-top: 26px; }
.tm-causes-ev { display: grid; grid-template-columns: 74px 100px minmax(0, 1fr) auto; gap: 10px; padding: 3px 0; font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 13px; color: var(--ink); text-decoration: none; }
.tm-causes-ev:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-causes-why { margin: 6px 0; }
.tm-causes-help { color: var(--good); }
.tm-causes-copy .tm-cmd-copy { background: var(--accent); color: var(--page); border: 0; font-weight: 600; }
.tm-causes-other { padding: 8px 0; border-bottom: 1px solid var(--hairline); }
.tm-causes-other p { margin: 2px 0; }
`
