/** Styles for the Overview process strip and the live AI check column (v1). */
export const OVERVIEW_FLOW_STYLE = `
.tm-ofs-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--ink); }
.tm-ofs-sub { margin: 4px 0 8px; font-size: 13px; color: var(--muted); }
.tm-ofs-question { margin: 0 0 6px; font-size: 13px; color: var(--muted); }
.tm-ofs { margin: 0 0 8px; }
.tm-ofs-stage { position: relative; }
.tm-ofs-svg { display: block; width: 100%; height: auto; max-width: 1376px; overflow: visible; }
.tm-ofs-band { fill: var(--loop-band); opacity: 0.7; }
.tm-ofs-fwd { stroke: var(--asagi); stroke-linecap: round; transition: stroke-dashoffset 0.25s ease-out; }
.tm-ofs-arc { stroke: var(--bad); stroke-linecap: round; transition: stroke-dashoffset 0.3s ease-out; }
.tm-ofs-arc-label { fill: var(--bad); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; transition: opacity 0.3s; }
.tm-ofs-node { cursor: pointer; outline: none; }
.tm-ofs-box { fill: var(--panel); stroke: var(--hairline); stroke-width: 1; }
.tm-ofs-box-tint { fill: var(--loop-band); stroke: none; }
.tm-ofs-node:hover .tm-ofs-box, .tm-ofs-node:focus-visible .tm-ofs-box { stroke: var(--accent); stroke-width: 2; }
.tm-ofs-label { fill: var(--ink); font-size: 15px; font-weight: 600; }
.tm-ofs-meta { fill: var(--muted); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; }
.tm-ofs-tip { transform: translateX(-50%); width: auto; max-width: 280px; white-space: nowrap; pointer-events: none; }
.tm-ofs-caption { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 18px; padding-top: 6px; }
.tm-ofs-loopnote { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; }
.tm-ofs-loopname { color: var(--bad); font-weight: 700; }
.tm-ofs-loopshare { color: var(--ink); font-size: 14px; }
.tm-ofs-open { font-size: 13px; font-weight: 600; }
.tm-ofs-details { margin: 8px 0 0; font-size: 13px; }
.tm-ofs-details summary { cursor: pointer; color: var(--accent); }
.tm-ofs-table { border-collapse: collapse; margin: 8px 0; font-size: 12px; font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.tm-ofs-table th, .tm-ofs-table td { padding: 4px 16px 4px 0; text-align: left; border-bottom: 1px solid var(--hairline); }
.tm-ofs-table caption { text-align: left; font-family: inherit; color: var(--muted); padding: 6px 0 2px; }
.tm-ov-cols { display: grid; grid-template-columns: minmax(0, 860px) minmax(280px, 1fr); gap: 32px; align-items: start; }
.tm-ov-cols .tm-answers { max-width: none; margin-bottom: 0; border-top: 0; padding-top: 0; }
.tm-ov-live-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--ink); }
.tm-ov-live-sub { margin: 4px 0 6px; font-size: 13px; color: var(--muted); }
.tm-ov-live-counts { margin: 0; font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; color: var(--muted); }
.tm-ov-live-trust { display: inline-block; margin-top: 6px; font-size: 13px; text-decoration: none; }
.tm-ov-live-trust.warn { color: var(--warn); }
.tm-ov-live-trust.good { color: var(--good); }
.tm-ov-live-trust.bad { color: var(--bad); }
.tm-ov-live-trust.unknown { color: var(--muted); }
.tm-ov-live-none { margin: 6px 0; font-size: 13px; color: var(--muted); }
.tm-ov-live .tm-overview-radar { margin-top: 22px; }
@media (max-width: 960px) { .tm-ov-cols { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .tm-ofs-fwd, .tm-ofs-arc, .tm-ofs-arc-label { transition: none; } }
`
