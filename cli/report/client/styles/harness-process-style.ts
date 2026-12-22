/** Harness · process page styles. */
export const HARNESS_PROCESS_STYLE = `
.tm-hp { max-width: 1280px; }
.tm-hp-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 32px; margin: 18px 0 8px; }
.tm-hp-col { min-width: 0; }
.tm-hp-title { margin: 0 0 8px; font-size: 15px; font-weight: 700; color: var(--ink); }
.tm-hp-diagram > div { overflow-x: visible !important; }
.tm-hp-diagram svg { width: 100% !important; height: auto !important; }
.tm-hp-sub { margin: 12px 0 4px; font-size: 13px; color: var(--muted); }
.tm-hp-list { margin: 6px 0 0; padding: 0; list-style: none; font-size: 13px; color: var(--ink); }
.tm-hp-list li { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
.tm-hp-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--accent); flex: none; }
.tm-hp-table { margin: 16px 0; font-size: 13px; color: var(--muted); }
.tm-hp-table table { margin-top: 8px; border-collapse: collapse; font-family: 'IBM Plex Mono', monospace; color: var(--ink); }
.tm-hp-table th, .tm-hp-table td { padding: 4px 16px 4px 0; text-align: left; border-bottom: 1px solid var(--hairline); font-weight: 400; }
@media (max-width: 900px) { .tm-hp-cols { grid-template-columns: minmax(0, 1fr); } }
`
