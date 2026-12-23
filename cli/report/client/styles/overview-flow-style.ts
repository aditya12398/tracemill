/** Styles for the Overview process strip and the live AI check column (v1). */
export const OVERVIEW_FLOW_STYLE = `
.tm-ofs-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--ink); }
.tm-ofs-sub { margin: 4px 0 8px; font-size: 13px; color: var(--muted); }
.tm-ofs-question { margin: 0 0 6px; font-size: 13px; color: var(--muted); }
.tm-ofs { margin: 0 0 8px; }
.tm-ofs-stage { position: relative; }
.tm-ofs-svg { display: block; width: 100%; height: auto; max-width: 1376px; overflow: visible; }
.tm-ofs-follows { font: italic 400 11px 'IBM Plex Sans', system-ui, sans-serif; fill: var(--muted); }
.tm-ofs-band { stroke: var(--bad); stroke-width: 2; fill: none; }
.tm-ofs-fwd { stroke: var(--asagi); stroke-linecap: round; transition: stroke-dashoffset 0.25s ease-out, opacity 0.2s; }
.tm-ofs-skip { stroke: var(--muted); stroke-linecap: round; opacity: 0.7; transition: stroke-dashoffset 0.25s ease-out, opacity 0.2s; }
.tm-ofs-arc { stroke: var(--bad); stroke-linecap: round; transition: stroke-dashoffset 0.3s ease-out, opacity 0.2s; }
.tm-ofs-arc-label { fill: var(--bad); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; font-weight: 600; transition: opacity 0.3s; }
.tm-ofs-flow { fill: var(--accent); opacity: 0.85; pointer-events: none; }
.tm-ofs-arrow.fwd { fill: var(--asagi); }
.tm-ofs-arrow.back { fill: var(--bad); }
.tm-ofs-arrow.skip { fill: var(--muted); }
.tm-ofs-loopdot { fill: var(--bad); pointer-events: none; }
.tm-ofs-node { cursor: pointer; outline: none; transition: opacity 0.2s; }
.tm-ofs-hit { fill: transparent; }
.tm-ofs-box { fill: var(--node-outline); transition: transform 0.2s; transform-box: fill-box; transform-origin: center; }
.tm-ofs-box.loop { fill: var(--bad); }
.tm-ofs-node:hover .tm-ofs-box, .tm-ofs-node:focus-visible .tm-ofs-box { transform: scale(1.12); }
.tm-ofs-node:focus-visible .tm-ofs-box { stroke: var(--accent); stroke-width: 3; }
/* hover one step: the others step back */
.tm-ofs-svg:has(.tm-ofs-node:hover) .tm-ofs-node:not(:hover),
.tm-ofs-svg:has(.tm-ofs-node:hover) .tm-ofs-fwd,
.tm-ofs-svg:has(.tm-ofs-node:hover) .tm-ofs-flow { opacity: 0.3; }
.tm-ofs-anim .tm-ofs-node { animation: tm-ofs-pop 0.45s ease-out both; animation-delay: calc(var(--i, 0) * 110ms); }
@keyframes tm-ofs-pop { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.tm-ofs-label { fill: var(--ink); font-size: 15px; font-weight: 600; }
.tm-ofs-meta { fill: var(--muted); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; }
.tm-ofs-tip { transform: translateX(-50%); width: auto; max-width: 280px; white-space: nowrap; pointer-events: none; }
.tm-ofs-caption { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 18px; padding-top: 6px; }
.tm-ofs-loopnote { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; }
.tm-ofs-loopname { color: var(--bad); font-weight: 700; }
.tm-ofs-loopshare { color: var(--ink); font-size: 14px; }
.tm-ofs-open { font-size: 13px; font-weight: 600; }
.tm-ofs-details { margin: 0 0 0 auto; font-size: 13px; }
.tm-ofs-details[open] { flex-basis: 100%; order: 10; margin: 4px 0 0; }
.tm-ofs-details summary { cursor: pointer; color: var(--accent); }
.tm-ofs-table { border-collapse: collapse; margin: 8px 0; font-size: 12px; font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.tm-ofs-table th, .tm-ofs-table td { padding: 4px 16px 4px 0; text-align: left; border-bottom: 1px solid var(--hairline); }
.tm-ofs-table caption { text-align: left; font-family: inherit; color: var(--muted); padding: 6px 0 2px; }
.tm-ov-cols { display: grid; grid-template-columns: minmax(0, 860px) minmax(280px, 1fr); gap: 32px; align-items: start; }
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
.tm-ov-live > .tm-overview-radar:first-child { margin-top: 0; }
.tm-ov-hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 28px 64px; align-items: start; padding: 4px 0 14px; }
.tm-ov-hero-text { min-width: 0; }
.tm-ov-score { display: flex; align-items: baseline; gap: 12px; }
.tm-ov-big { font-size: 88px; font-weight: 700; line-height: 1; color: var(--ink); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
.tm-ov-grade { font-size: 34px; font-weight: 700; color: var(--accent); }
.tm-ov-anchor { margin: 8px 0 18px; font-size: 13px; color: var(--muted); }
.tm-ov-h { margin: 0 0 8px; font-size: 24px; line-height: 1.25; max-width: 30ch; }
.tm-ov-h.plain { font-size: 26px; max-width: none; }
.tm-ov-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; margin-top: 18px; }
.tm-ocf { min-width: 0; }
.tm-ocf-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
.tm-ocf-sub { margin: 2px 0 12px; font-size: 13px; color: var(--muted); }
.tm-ocf-grid { display: grid; grid-template-columns: repeat(auto-fill, 16px); gap: 9px; }
.tm-ocf-dot { display: block; width: 16px; height: 16px; border-radius: 50%; cursor: pointer; transition: opacity 0.25s, transform 0.15s; }
.tm-ocf-dot.ok, .tm-ocf-swatch.ok { background: var(--good); }
.tm-ocf-dot.fail, .tm-ocf-swatch.fail { background: var(--bad); }
.tm-ocf-dot.none, .tm-ocf-swatch.none { background: var(--node-outline); }
.tm-ocf-dot.pending { opacity: 0.12; transform: scale(0.6); }
.tm-ocf-dot:hover { transform: scale(1.35); }
.tm-ocf-dot.picked { box-shadow: 0 0 0 3px var(--page), 0 0 0 5px var(--ink); }
.tm-ocf-legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 14px 0 12px; font-size: 13px; color: var(--ink); }
.tm-ocf-key { display: inline-flex; align-items: center; gap: 6px; }
.tm-ocf-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; }
.tm-ocf-callout { min-height: 62px; padding: 2px 0 2px 12px; border-left: 2px solid var(--bad); }
.tm-ocf-callout.ok { border-left-color: var(--good); }
.tm-ocf-callout.none { border-left-color: var(--node-outline); }
.tm-ocf-line { margin: 0; font: 600 13px 'IBM Plex Mono', ui-monospace, monospace; color: var(--ink); overflow-wrap: anywhere; }
.tm-ocf-what { margin: 4px 0 2px; font-size: 15px; color: var(--ink); }
.tm-ocf-note { margin: 0; font-size: 12px; color: var(--muted); }
@media (max-width: 1000px) { .tm-ov-hero { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .tm-ocf-dot { transition: none; } }
.tm-ov-onescreen .tm-ov-hero { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); padding: 0 0 6px; gap: 20px 56px; }
.tm-ov-onescreen .tm-ov-big { font-size: 64px; }
.tm-ov-onescreen .tm-ov-grade { font-size: 28px; }
.tm-ov-onescreen .tm-ov-anchor { margin: 6px 0 12px; }
.tm-ov-onescreen .tm-ov-h { font-size: 22px; }
.tm-ov-onescreen .tm-ov-actions { margin-top: 14px; }
.tm-ov-strip { margin-top: 10px; padding-top: 14px; border-top: 1px solid var(--hairline); }
.tm-ov-onescreen .tm-ocf { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 340px); column-gap: 48px; align-items: start; margin-top: 8px; padding-top: 14px; border-top: 1px solid var(--hairline); }
.tm-ov-onescreen .tm-ocf > * { grid-column: 1; }
.tm-ov-onescreen .tm-ocf > .tm-ocf-callout { grid-column: 2; grid-row: 1 / span 4; align-self: center; }
.tm-ov-onescreen .tm-ocf-grid { grid-template-columns: repeat(auto-fill, 12px); gap: 6px; }
.tm-ov-onescreen .tm-ocf-dot { width: 12px; height: 12px; }
.tm-ov-onescreen .tm-ocf-sub { margin-bottom: 8px; }
.tm-ov-onescreen .tm-ocf-legend { margin: 8px 0 0; }
.tm-otp { min-width: 0; }
.tm-otp-title { margin: 0 0 6px; font-size: 14px; font-weight: 600; color: var(--ink); }
.tm-otp-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 16px; padding: 9px 0; border-bottom: 1px solid var(--hairline); animation: tm-ofs-pop 0.4s ease-out both; animation-delay: calc(var(--i, 0) * 80ms + 150ms); }
.tm-otp-name { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; min-width: 0; }
.tm-otp-name.bad { color: var(--bad); }
.tm-otp-name.warn { color: var(--warn); }
.tm-otp-stat { justify-self: end; font-size: 12px; color: var(--muted); white-space: nowrap; }
.tm-otp-example { grid-column: 1; font: 400 12px 'IBM Plex Mono', ui-monospace, monospace; color: var(--ink); overflow-wrap: anywhere; min-width: 0; }
.tm-otp-detail { grid-column: 1; font-size: 12px; color: var(--muted); min-width: 0; }
.tm-otp-fix { grid-column: 2; grid-row: 2; justify-self: end; text-align: right; font-size: 13px; max-width: 34ch; }
.tm-otp-saves { grid-column: 2; justify-self: end; text-align: right; font-size: 12px; max-width: 34ch; }
.tm-otp-all { display: inline-block; margin-top: 10px; font-size: 13px; }
@media (max-width: 1000px) { .tm-ov-onescreen .tm-ov-hero { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 560px) { .tm-otp-row { grid-template-columns: minmax(0, 1fr); } .tm-otp-row > * { grid-column: 1; grid-row: auto; justify-self: start; text-align: left; } }
@media (prefers-reduced-motion: reduce) { .tm-otp-row { animation: none; } }
@media (max-width: 1000px) { .tm-ov-onescreen .tm-ocf { grid-template-columns: minmax(0, 1fr); } .tm-ov-onescreen .tm-ocf > .tm-ocf-callout { grid-column: 1; grid-row: auto; margin-top: 12px; } }
.tm-ocf-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 14px; }
.tm-ov-onescreen .tm-ocf-head .tm-ocf-sub { margin: 0 0 8px; }
.tm-ov-onescreen .tm-ov-strip > .tm-ofs-title { display: inline; }
.tm-ov-onescreen .tm-ov-strip > .tm-ofs-sub { display: inline; margin-left: 14px; }
.tm-ov-onescreen .tm-ov-strip { margin-top: 6px; padding-top: 12px; }
.tm-ov-onescreen .tm-ocf { margin-top: 4px; padding-top: 12px; }
.tm-ov-onescreen .tm-ocf > .tm-ocf-callout { grid-row: 1 / span 3; }
@media (max-width: 960px) { .tm-ov-cols { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .tm-ofs-fwd, .tm-ofs-arc, .tm-ofs-arc-label, .tm-ofs-node, .tm-ofs-box { transition: none; animation: none; } .tm-ofs-flow, .tm-ofs-loopdot { display: none; } }
`
