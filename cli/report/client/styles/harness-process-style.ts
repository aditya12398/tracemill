/** Harness · process page styles. */
export const HARNESS_PROCESS_STYLE = `
.tm-hp .tm-page-top { flex: 0 0 auto; }
.tm-hp-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 32px; align-content: start; padding-top: 12px; border-top: 1px solid var(--hairline); }
.tm-hp-col { min-width: 0; }
.tm-hp-title { margin: 0 0 8px; font-size: 15px; font-weight: 700; color: var(--ink); }
.tm-hp-diagram > div { overflow: hidden !important; }
.tm-hp-diagram svg { width: var(--tm-hp-zoom, 100%) !important; max-width: none !important; height: auto !important; }
.tm-hp-sub { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
.tm-hp-list { margin: 6px 0 0; padding: 0; list-style: none; font-size: 13px; color: var(--ink); }
.tm-hp-list li { display: flex; align-items: center; gap: 8px; padding: 2px 0; }
.tm-hp-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--accent); flex: none; }
.tm-hp-table { margin: 16px 0; overflow-x: auto; font-size: 13px; color: var(--muted); }
.tm-hp-table table { margin-top: 8px; border-collapse: collapse; font-family: 'IBM Plex Mono', monospace; color: var(--ink); }
.tm-hp-table th, .tm-hp-table td { padding: 4px 16px 4px 0; text-align: left; border-bottom: 1px solid var(--hairline); font-weight: 400; }
/* side by side the maps are drawn smaller, so their words are set larger to stay 13px on screen */
/* capped so both maps and the list under them fit one screen */
@media (min-width: 1201px) { .tm-hp-diagram { max-width: 580px; margin: 0 auto; } .tm-hp-diagram svg text { font-size: 16px; } }
@media (max-width: 1200px) { .tm-hp-cols { grid-template-columns: minmax(0, 1fr); } }
`
