/** Harness · gaps page styles. */
export const HARNESS_GAPS_STYLE = `
.tm-gaps { max-width: 1080px; }
.tm-gaps-head, .tm-gaps-row { display: grid; grid-template-columns: 280px 150px 230px 170px 110px; gap: 16px; align-items: center; }
.tm-gaps-head { padding: 0 0 6px; border-bottom: 1px solid var(--hairline); font-size: 12px; color: var(--muted); }
.tm-gaps-row { width: 100%; padding: 12px 0; background: transparent; border: 0; border-bottom: 1px solid var(--hairline); font: inherit; color: inherit; text-align: left; cursor: pointer; }
.tm-gaps-row:hover { background: var(--track); }
.tm-gaps-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-gaps-failure { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.tm-gaps-part { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.tm-gaps-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; }
.tm-gaps-dot.part { background: var(--accent); } .tm-gaps-dot.limit { background: var(--node-outline); }
.tm-gaps-bar-wrap { display: flex; flex-direction: column; gap: 4px; }
.tm-gaps-bar { display: block; height: 8px; min-width: 4px; border-radius: 2px; }
.tm-gaps-bar.lost { background: var(--bad); } .tm-gaps-bar.seen { background: var(--track); } .tm-gaps-bar.limit { background: var(--node-outline); }
.tm-gaps-count { font: 13px "IBM Plex Mono", ui-monospace, monospace; }
.tm-gaps-row.limit .tm-gaps-count, .tm-gaps-row.limit .tm-gaps-failure { color: var(--muted); }
.tm-gaps-proof { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tm-gaps-proof.muted, .tm-gaps-how.muted { font-size: 12px; color: var(--muted); }
.tm-gaps-ticks { display: inline-flex; gap: 2px; flex-wrap: wrap; }
.tm-gaps-tick { display: block; width: 4px; height: 18px; background: var(--good); }
.tm-gaps-runs { font: 12px "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-gaps-how { font: 13px "IBM Plex Mono", ui-monospace, monospace; }
.tm-gaps-detail { padding: 10px 0 14px 16px; border-bottom: 1px solid var(--hairline); }
.tm-gaps-detail[hidden] { display: none; }
.tm-gaps-runids { margin: 0 0 6px; font: 12px "IBM Plex Mono", ui-monospace, monospace; overflow-wrap: anywhere; }
.tm-gaps-tokens { margin: 0; font-size: 13px; color: var(--muted); }
.tm-gaps-note { margin: 12px 0 0; font-size: 13px; color: var(--muted); }
.tm-gaps-table { margin-top: 20px; font-size: 13px; }
.tm-gaps-table summary { cursor: pointer; font-weight: 600; }
.tm-gaps-table table { margin-top: 8px; border-collapse: collapse; }
.tm-gaps-table th, .tm-gaps-table td { padding: 4px 12px 4px 0; text-align: left; border-bottom: 1px solid var(--hairline); font-size: 12.5px; }
@media (max-width: 1100px) { .tm-gaps-head { display: none; } .tm-gaps-row { grid-template-columns: 1fr 1fr; } }
`
