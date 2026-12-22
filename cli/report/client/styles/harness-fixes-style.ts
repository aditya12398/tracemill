/** Harness · fixes page styles. */
export const HARNESS_FIXES_STYLE = `
.tm-fixes { display: grid; grid-template-columns: 280px 1fr; gap: 32px; align-items: start; }
.tm-fixes-rail { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); }
.tm-fixes-item { display: grid; grid-template-columns: 14px 1fr; gap: 10px; align-items: start; padding: 10px 6px; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
.tm-fixes-item:hover { background: var(--track); }
.tm-fixes-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-fixes-item.selected .tm-fixes-item-title { color: var(--accent); font-weight: 700; }
.tm-fixes-item-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tm-fixes-item-title { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.tm-fixes-item-meta { font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-fixes-dot { width: 10px; height: 10px; margin-top: 5px; border-radius: 50%; box-sizing: border-box; }
.tm-fixes-dot.good { background: var(--good); } .tm-fixes-dot.warn { background: var(--warn); }
.tm-fixes-dot.hollow-bad { border: 2px solid var(--bad); }
.tm-fixes-detail { display: grid; grid-template-columns: minmax(190px, 0.8fr) minmax(460px, 1.8fr) minmax(260px, 1fr); gap: 28px; align-items: start; min-width: 0; }
.tm-fixes-col { min-width: 0; }
.tm-fixes-h { margin: 0 0 10px; font-size: 15px; font-weight: 700; }
.tm-fixes-code .tm-term { margin-top: 0; max-width: 100%; }
.tm-fixes-code .tm-term-line { min-height: 1.6em; }
.tm-fixes-evidence { margin: 0; font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-fixstory { position: relative; list-style: none; margin: 0; padding: 0 0 0 0; }
.tm-fixstory::before { content: ""; position: absolute; left: 6px; top: 8px; bottom: 8px; width: 2px; background: var(--hairline); }
.tm-fixstory-row { position: relative; display: grid; grid-template-columns: 14px 1fr; gap: 12px; padding: 0 0 16px; }
.tm-fixstory-dot { position: relative; width: 14px; height: 14px; margin-top: 2px; border-radius: 50%; box-sizing: border-box; background: var(--page); }
.tm-fixstory-dot.bad { background: var(--bad); } .tm-fixstory-dot.accent { background: var(--accent); } .tm-fixstory-dot.good { background: var(--good); }
.tm-fixstory-dot.hollow-bad { border: 2px solid var(--bad); }
.tm-fixstory-dot.pending { border: 2px solid var(--node-outline); }
.tm-fixstory-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tm-fixstory-name { font-size: 15px; font-weight: 700; }
.tm-fixstory-row.pending .tm-fixstory-name { color: var(--muted); font-weight: 500; }
.tm-fixstory-round { font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-fixstory-note { font-size: 13px; overflow-wrap: anywhere; }
.tm-fixes-label { margin: 0 0 4px; font-size: 14px; font-weight: 600; }
.tm-fixes-pred { margin: 0 0 18px; font-size: 13px; color: var(--muted); }
.tm-fixes-track { position: relative; width: 380px; max-width: 100%; height: 6px; margin: 8px 0 12px; background: var(--track); border-radius: 3px; }
.tm-fixes-mark { position: absolute; top: -4px; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; box-sizing: border-box; }
.tm-fixes-mark.before { background: var(--node-outline); } .tm-fixes-mark.after { background: var(--accent); }
.tm-fixes-values { display: flex; gap: 20px; margin: 0 0 14px; font: 12px "IBM Plex Mono", ui-monospace, monospace; }
.tm-fixes-before { color: var(--muted); } .tm-fixes-after { font-weight: 700; color: var(--ink); }
.tm-fixes-sample { margin: 0 0 4px; font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-fixes-rule { margin: 20px 0 16px; border: 0; border-top: 1px solid var(--hairline); }
.tm-fixes-muted { margin: 0 0 8px; font-size: 13px; color: var(--muted); }
.tm-fixes-note { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
.tm-fixes-measured .tm-cmd-box { flex-wrap: wrap; gap: 8px; }
.tm-fixes-measured .tm-cmd-code { white-space: normal; overflow-wrap: anywhere; flex: 1 1 100%; }
@media (max-width: 1200px) { .tm-fixes { grid-template-columns: 1fr; } .tm-fixes-detail { grid-template-columns: 1fr; } }
.tm-fixes-detail .tm-term-body { overflow-x: auto; } .tm-fixes-detail .tm-term-line { white-space: pre; }
`
