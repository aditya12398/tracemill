/** The dot timeline of a story. */
export const HARNESS_FIXES_STYLE = `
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
`
