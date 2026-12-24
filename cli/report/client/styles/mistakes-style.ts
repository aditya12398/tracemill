/** Troubleshoot · Mistakes: one mistake's story, fix and costs. No boxes; the terminal panel is the one exception. */
export const MISTAKES_STYLE = `
.tm-mistake { grid-template-columns: minmax(200px, 0.8fr) minmax(420px, 1.8fr) minmax(230px, 0.9fr); row-gap: 20px; }
.tm-mistake-title { grid-column: 1 / -1; margin: 0; font-size: var(--fs-h2); font-weight: 700; line-height: 1.3; }
.tm-mistake-col { min-width: 0; }
.tm-mistake-h { margin: 0 0 14px; font-size: var(--fs-row); font-weight: 700; }
.tm-mistake .tm-fixstory-name { font-size: var(--fs-row); }
.tm-mistake .tm-fixstory-round { font-size: var(--fs-mono); }
.tm-mistake .tm-fixstory-note { font-size: var(--fs-body); line-height: 1.4; }
.tm-mistake .tm-fixstory-row { padding-bottom: 14px; }
.tm-mistake .tm-fixstory-row.pending .tm-fixstory-note { color: var(--muted); }
.tm-mistake-fix .tm-term { margin: 0 0 28px; max-width: 100%; }
.tm-mistake-fix .tm-term-body { font-size: var(--fs-mono); }
.tm-mistake-muted { margin: 0 0 24px; font-size: var(--fs-body); color: var(--muted); }
.tm-mistake-levels-wrap { margin-bottom: 28px; }
.tm-mistake-levels { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding-top: 4px; }
.tm-mistake-levels::before { content: ""; position: absolute; left: 8px; right: 12%; top: 11px; height: 2px; background: var(--hairline); }
.tm-mistake-level { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; font-size: var(--fs-label); color: var(--muted); }
.tm-mistake-level-dot { width: 12px; height: 12px; margin: 2px 0 0 2px; border-radius: 50%; background: var(--node-outline); }
.tm-mistake-level.on { color: var(--accent); font-weight: 700; }
.tm-mistake-level.on .tm-mistake-level-dot { width: 18px; height: 18px; margin: -1px 0 0 -1px; background: var(--accent); }
.tm-mistake-seen .tm-panel-more, .tm-mistake-link { margin-top: 10px; padding: 0; background: none; border: 0; color: var(--accent); font: 600 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; text-decoration: none; cursor: pointer; }
.tm-mistake-ev { display: grid; grid-template-columns: max-content minmax(0, max-content) max-content; gap: 16px; padding: 3px 0; font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); text-decoration: none; }
.tm-mistake-ev:hover .tm-mistake-ev-step { color: var(--ink); text-decoration: underline; }
.tm-mistake-ev-out.bad { color: var(--bad); font-weight: 600; }
.tm-mistake-nums .tm-stats { grid-template-columns: minmax(0, 1fr); gap: 22px; margin-bottom: 28px; }
.tm-mistake-nums .tm-num { font-size: var(--fs-num-sm); }
.tm-mistake-nums .tm-num.missing { font-size: var(--fs-h2); }
.tm-mistake-bar { display: block; width: 100%; height: 8px; margin-top: 10px; border-radius: 4px; background: var(--track); overflow: hidden; }
.tm-mistake-bar-fill { display: block; height: 100%; border-radius: 4px; background: var(--bad); }
.tm-mistake-copy { width: 100%; padding: 11px 16px; font-size: var(--fs-body); }
.tm-copy-wrap { flex: 0 0 auto; max-width: 100%; }
.tm-mistake-note { margin: 10px 0 0; font-size: var(--fs-label); line-height: 1.45; color: var(--muted); }
.tm-mistake-more { display: flex; gap: 20px; margin-top: 18px; }
.tm-mistake-more .tm-btn-link { font-size: var(--fs-body); font-weight: 600; }
.tm-mistake-cmd .tm-cmd-box { flex-wrap: wrap; } .tm-mistake-cmd .tm-cmd-code { white-space: normal; overflow-wrap: anywhere; flex: 1 1 100%; }
.tm-mistake-panel .tm-mistake-ev { padding: 5px 0; border-bottom: 1px solid var(--hairline); }
.tm-mistake-fix > .tm-panel-more { display: inline-block; margin: -16px 0 24px; padding: 0; background: none; border: 0; color: var(--accent); font: 600 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; }
.tm-mistake-pred { margin: -14px 0 22px; font-size: var(--fs-label); color: var(--muted); }
.tm-mistake-copy-field { width: 100%; box-sizing: border-box; margin-top: 6px; padding: 6px 8px; font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); background: transparent; border: 0; border-bottom: 1px solid var(--hairline); }
.tm-mistake-option { padding: 10px 0; border-bottom: 1px solid var(--hairline); }
.tm-mistake-option-title { margin: 0 0 4px; font-weight: 600; }
.tm-mistake-overlap { margin-top: 16px; font-size: var(--fs-label); color: var(--muted); }
@media (min-width: 1201px) and (max-width: 1379px) {
  .tm-mistake { grid-template-columns: minmax(170px, 0.8fr) minmax(0, 1.8fr) minmax(210px, 1fr); }
}
@media (max-width: 1200px) { .tm-mistake { grid-template-columns: minmax(0, 1fr); } }
`
