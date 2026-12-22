/** Owned by the files page agent (v0.9.3). Palette via CSS variables only; no boxes. */
export const FILES_STYLE = `
.tm-files-body { display: flex; flex-direction: column; gap: 20px; color: var(--ink); }
.tm-files-window { display: flex; gap: 8px; }
.tm-files-head, .tm-file-row { display: grid; grid-template-columns: minmax(180px, 1.4fr) minmax(160px, 2fr) 150px 120px; gap: 12px; align-items: center; }
.tm-files-head { color: var(--muted); font-size: 13px; padding-bottom: 6px; border-bottom: 1px solid var(--hairline); }
.tm-file-row { padding: 10px 0; border-bottom: 1px solid var(--hairline); cursor: pointer; }
.tm-file-row.selected .tm-files-path { color: var(--accent); }
.tm-files-path { font-family: 'IBM Plex Mono', monospace; font-size: 13px; overflow-wrap: anywhere; }
.tm-files-barcode { display: flex; align-items: flex-end; gap: 1px; height: 20px; }
.tm-files-tick { display: inline-block; width: 3px; height: 8px; background: var(--node-outline); }
.tm-files-tick.bad { height: 20px; background: var(--bad); }
.tm-files-pt { display: flex; flex-direction: column; gap: 4px; }
.tm-files-pt-num { font-family: 'IBM Plex Mono', monospace; font-size: 13px; }
.tm-files-track { position: relative; height: 1px; background: var(--hairline); width: 100%; }
.tm-files-avg-line { position: absolute; top: -4px; bottom: -4px; width: 1px; background: var(--ink); }
.tm-files-avg-text { color: var(--muted); font-size: 13px; margin: 0; }
.tm-files-detail { border-top: 1px solid var(--hairline); padding-top: 16px; display: flex; flex-direction: column; gap: 10px; }
.tm-files-detail-h { font-family: 'IBM Plex Mono', monospace; font-size: 16px; margin: 0; }
.tm-files-tags { display: flex; flex-wrap: wrap; gap: 14px; }
.tm-files-tag { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; color: var(--ink); background: none; border: 0; padding: 2px 0; cursor: pointer; }
.tm-files-tag:hover, .tm-files-tag[aria-expanded="true"] { text-decoration: underline; text-underline-offset: 3px; }
.tm-files-evidence { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 8px 0 4px; font-size: 12px; }
.tm-files-evidence[hidden] { display: none; }
.tm-files-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
.tm-files-dot.bad { background: var(--bad); }
.tm-files-dot.warn { background: var(--warn); }
.tm-files-links { display: flex; gap: 16px; }
.tm-files-low { border-top: 1px solid var(--hairline); padding-top: 12px; display: flex; flex-direction: column; gap: 4px; }
.tm-files-low-title { font-size: 14px; color: var(--muted); margin: 0 0 4px; font-weight: 500; }
.tm-files-low-row { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; padding: 4px 0; }
.tm-files-low-row .tm-files-path { color: var(--muted); }
.tm-files-foot { color: var(--muted); font-size: 13px; margin: 0; }
`
