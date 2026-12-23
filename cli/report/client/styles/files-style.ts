/** The Files page: a table of files on the browse template. Palette via CSS variables only; no boxes. */
export const FILES_STYLE = `
.tm-files-body { display: contents; }
.tm-files-plain { display: flex; flex-direction: column; gap: 20px; }
.tm-files-window { display: flex; gap: 8px; }
.tm-page-top > .tm-files-window { margin: 0; }
.tm-page-top:has(> .tm-files-window) { align-items: center; }
.tm-page-top > .tm-files-window { order: 1; }
.tm-page-top:has(> .tm-files-window) > .tm-panel-more { order: 2; margin: 0; }
.tm-files-head, .tm-file-row { display: grid; grid-template-columns: clamp(201px, calc(13vw - 14px), 236px) minmax(0, 1fr) 130px; column-gap: 24px; align-items: center; }
.tm-files-head { flex: 0 0 auto; overflow: hidden; scrollbar-gutter: stable; color: var(--muted); font-size: var(--fs-label); padding: 0 0 8px 14px; border-bottom: 1px solid var(--hairline); }
.tm-files-head .tm-files-strip > span { display: flex; align-items: center; gap: 6px; min-width: 0; }
.tm-files-head .tm-files-strip > span:first-child { flex: 0 0 var(--bad-col, 190px); }
.tm-t3-table .tm-t3-list { scrollbar-gutter: stable; }
.tm-file-row { flex: 0 0 auto; min-height: 51px; padding-left: 14px; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
.tm-files-head > :first-child { margin-left: -14px; }
.tm-file-row:hover { background: var(--track); }
.tm-file-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-file-row.selected { box-shadow: inset 3px 0 0 var(--accent); }
.tm-file-row.selected .tm-files-path { color: var(--accent); font-weight: 700; }
.tm-files-path { font-family: 'IBM Plex Mono', monospace; font-size: var(--fs-mono); overflow-wrap: anywhere; min-width: 0; padding: 6px 0; }
.tm-files-strip { display: flex; align-items: center; gap: 30px; min-width: 0; overflow: hidden; }
.tm-files-run { display: flex; gap: 2px; height: 27px; }
.tm-files-strip > .tm-files-run:first-child { flex: 0 0 var(--bad-col, 190px); }
.tm-files-tick { flex: 0 0 var(--tick-w, 3px); height: 100%; }
.tm-files-tick.bad { background: var(--bad); }
.tm-files-tick.good { background: var(--good); }
.tm-files-hinted { position: relative; cursor: help; }
/* the head and its strip hide what overflows, so its notes are placed against the window */
.tm-files-head .tm-hint { position: fixed; top: auto; left: auto; margin-top: 24px; }
.tm-files-head .tm-files-strip { overflow: visible; }
.tm-files-wrong > h4 { margin: 0; font-size: var(--fs-row); font-weight: 700; }
.tm-files-pt-num { font-size: var(--fs-row); }
.tm-files-detail { display: flex; flex-direction: column; gap: 16px; }
.tm-files-detail-h { font-size: var(--fs-h2); margin: 0; overflow-wrap: anywhere; }
.tm-files-detail .tm-stats { grid-template-columns: minmax(0, 1fr); margin: 0; }
.tm-files-meter { position: relative; height: 8px; margin: -4px 0 6px; border-radius: 4px; background: var(--track); }
.tm-files-meter-fill { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 4px; background: var(--bad); }
.tm-files-meter-avg { position: absolute; top: -6px; bottom: -6px; width: 2px; background: var(--ink); }
.tm-files-wrong { border-top: 1px solid var(--hairline); padding-top: 16px; display: flex; flex-direction: column; gap: 6px; }
.tm-files-tags { display: flex; flex-direction: column; }
.tm-files-tag { display: flex; align-items: center; gap: 10px; width: 100%; font: inherit; font-size: var(--fs-body); color: var(--ink); background: none; border: 0; padding: 4px 0; cursor: pointer; text-align: left; }
.tm-files-tag:hover .tm-files-tag-name, .tm-files-tag[aria-expanded="true"] .tm-files-tag-name { text-decoration: underline; text-underline-offset: 3px; }
.tm-files-tag-name { flex: 1 1 auto; }
.tm-files-evidence { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: var(--fs-label); }
.tm-files-evidence[hidden] { display: none; }
.tm-files-dot { flex: 0 0 auto; display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--muted); }
.tm-files-dot.bad { background: var(--bad); }
.tm-files-dot.good { background: var(--good); }
.tm-files-dot.warn { background: var(--warn); }
.tm-files-links { border-top: 1px solid var(--hairline); padding-top: 16px; margin: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
.tm-files-low > .tm-btn-link { align-self: flex-start; padding-left: 14px; }
.tm-files-low { flex: 0 0 auto; padding-top: 16px; display: flex; flex-direction: column; gap: 4px; }
.tm-files-low-title { font-size: var(--fs-body); color: var(--muted); margin: 0 0 4px; font-weight: 500; }
.tm-files-low-row { display: flex; justify-content: space-between; gap: 12px; font-size: var(--fs-label); padding: 4px 0 4px 14px; }
.tm-files-low-row .tm-files-path { color: var(--muted); padding: 0; }
@media (max-width: 700px) {
  .tm-files-head, .tm-file-row { grid-template-columns: minmax(0, 1fr) auto; }
  .tm-files-head .tm-files-strip { grid-column: 1 / -1; grid-row: 2; }
  .tm-file-row .tm-files-strip { grid-column: 1 / -1; grid-row: 2; }
  .tm-file-row .tm-files-strip { padding-bottom: 8px; }
  .tm-files-head > :last-child, .tm-file-row > :last-child { grid-column: 2; grid-row: 1; }
}
`
