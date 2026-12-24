/** Score · Judge, its side panel, and the sent table on Privacy. Hairlines and whitespace, no boxes. Palette as CSS variables only. */
export const JUDGE_STYLE = `
.tm-privacy-sent td.tm-privacy-off { min-width: 300px; }
.tm-privacy-sent .tm-cmd-box { flex-wrap: wrap; gap: 6px; }
.tm-privacy-sent .tm-cmd-code { overflow-wrap: normal; white-space: nowrap; }
.tm-judge-split { display: grid; grid-template-columns: minmax(0, 720fr) minmax(0, 610fr); gap: 30px; }
.tm-judge-side { min-width: 0; font-size: var(--fs-body); }
.tm-judge-side + .tm-judge-side { padding-left: 30px; border-left: 1px solid var(--hairline); }
.tm-judge-side section + section { margin-top: 32px; }
.tm-judge-head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 12px; }
.tm-judge-settled { display: flex; gap: 2px; height: 18px; margin-bottom: 8px; }
.tm-judge-seg { flex: 1 1 0; min-width: 3px; }
.tm-judge-dot { width: 10px; height: 10px; border-radius: 50%; }
.tm-judge-seg.mark, .tm-judge-dot.mark { background: var(--accent); }
.tm-judge-seg.logs, .tm-judge-dot.logs { background: var(--good); }
.tm-judge-seg.judge, .tm-judge-dot.judge { background: var(--warn); }
.tm-judge-seg.open, .tm-judge-dot.open { background: var(--node-outline); }
.tm-judge-row { display: grid; grid-template-columns: 10px minmax(0, 268fr) minmax(0, 290fr) 96px; gap: 12px; align-items: center; min-height: 41px; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
.tm-judge-row-name { font-size: var(--fs-row); font-weight: 600; }
.tm-judge-row-note, .tm-judge-row-end { color: var(--muted); font-size: var(--fs-body); }
.tm-judge-row-end { text-align: right; }
.tm-judge-row-end.tm-good { color: var(--good); }
a.tm-judge-row:hover, .tm-judge-choice-head:hover { background: var(--track); }
a.tm-judge-row:hover .tm-judge-row-end { color: var(--accent); }
a.tm-judge-row:focus-visible, .tm-judge-choice-head:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-judge-trust .tm-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 14px; }
.tm-judge-trust > p { margin: 0 0 10px; }
.tm-judge-trust > .tm-panel-more { margin-top: 12px; }
.tm-judge-cmd { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 16px; padding: 6px 0; }
.tm-judge-cmd-label { flex: 0 0 170px; font-weight: 600; }
.tm-judge-cmd code { flex: 1 1 0; min-width: 0; font: 400 var(--fs-mono)/1.45 "IBM Plex Mono", ui-monospace, monospace; color: var(--ink); overflow-wrap: anywhere; }
.tm-judge-copy { font-size: var(--fs-body); font-weight: 600; }
.tm-judge-choice { position: relative; border-bottom: 1px solid var(--hairline); }
.tm-judge-choice.open::before { content: ''; position: absolute; left: -12px; top: 8px; bottom: 12px; width: 3px; background: var(--accent); }
.tm-judge-choice-head { appearance: none; display: grid; grid-template-columns: minmax(0, 224fr) minmax(0, 250fr) 84px; gap: 12px; align-items: center; width: 100%; min-height: 43px; padding: 0; background: transparent; border: 0; color: var(--ink); font: 400 var(--fs-body)/1.45 "IBM Plex Sans", system-ui, sans-serif; text-align: left; cursor: pointer; }
.tm-judge-choice.open .tm-judge-row-name { color: var(--accent); font-weight: 700; }
.tm-judge-choice-detail { padding-bottom: 12px; }
.tm-judge-choice-detail[hidden] { display: none; }
.tm-judge-choice-detail p { margin: 4px 0 0; color: var(--muted); }
.tm-judge-choices > .tm-judge-cmd { margin-top: 12px; }
.tm-judge-panel p { margin-top: 8px; }
.tm-judge-panel ul { margin: 8px 0 0; padding-left: 20px; font-size: var(--fs-body); line-height: 1.45; color: var(--muted); }
.tm-judge-panel li + li { margin-top: 8px; }
.tm-judge-panel section:first-child h3 { margin-top: 0; }
.tm-judge-panel .tm-good { color: var(--good); } .tm-judge-panel .tm-bad { color: var(--bad); }
.tm-judge-links { display: flex; flex-wrap: wrap; gap: 4px 24px; }
.tm-judge-each { padding: 12px 0; border-bottom: 1px solid var(--hairline); }
.tm-judge-each h4 { margin: 0; font-size: var(--fs-body); font-weight: 600; }
.tm-judge-each p { margin-top: 2px; }
.tm-judge-each dl { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 4px 12px; margin: 8px 0 0; font-size: var(--fs-body); }
.tm-judge-each dt { color: var(--muted); } .tm-judge-each dd { margin: 0; }
.tm-judge-panel .tm-next-row { margin-top: 32px; }
.tm-score-links { display: flex; flex-wrap: wrap; gap: 4px 28px; }
.tm-score-links a { color: var(--accent); font-size: var(--fs-body); font-weight: 600; text-decoration: none; }
.tm-score-links a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (min-width: 1201px) and (min-height: 700px) {
  .tm-locked > .tm-judge-split { flex: 1 1 0; min-height: 0; grid-template-rows: minmax(0, 1fr); }
  .tm-judge-side { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
}
@media (max-width: 1200px) {
  .tm-judge-split { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  .tm-judge-side + .tm-judge-side { padding-left: 0; border-left: 0; }
  .tm-judge-choice.open::before { left: -9px; }
}
`
