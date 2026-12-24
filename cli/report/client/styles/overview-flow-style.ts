/** Styles for the Overview process strip and the live AI check column (v1). */
export const OVERVIEW_FLOW_STYLE = `
.tm-ofs { margin: 0 0 8px; }
.tm-ofs-stage { position: relative; }
.tm-ofs-svg { display: block; width: 100%; height: auto; overflow: visible; }
.tm-ofs-fwd { stroke: var(--asagi); stroke-linecap: round; transition: stroke-dashoffset 0.25s ease-out, opacity 0.2s; }
.tm-ofs-skip { stroke: var(--muted); stroke-linecap: round; opacity: 0.7; transition: stroke-dashoffset 0.25s ease-out, opacity 0.2s; }
.tm-ofs-arc { stroke: var(--bad); stroke-linecap: round; transition: stroke-dashoffset 0.3s ease-out, opacity 0.2s; }
.tm-ofs-arc-label { fill: var(--bad); font-family: 'IBM Plex Sans', system-ui, sans-serif; font-size: var(--fs-row); font-weight: 400; transition: opacity 0.3s; }
.tm-ofs-flow { fill: var(--accent); opacity: 0.85; pointer-events: none; }
.tm-ofs-arrow.fwd { fill: var(--asagi); }
.tm-ofs-arrow.back { fill: var(--bad); }
.tm-ofs-arrow.skip { fill: var(--muted); }
.tm-ofs-chevron { fill: var(--accent); pointer-events: none; }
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
.tm-ofs-label { fill: var(--ink); font-size: var(--fs-row); font-weight: 600; }
.tm-ofs-meta { fill: var(--muted); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: var(--fs-mono); }
.tm-ofs-tip { transform: translateX(-50%); width: max-content; max-width: 320px; white-space: normal; pointer-events: none; }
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
@media (max-width: 960px) { .tm-ov-cols { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .tm-ofs-fwd, .tm-ofs-arc, .tm-ofs-arc-label, .tm-ofs-node, .tm-ofs-box { transition: none; animation: none; } .tm-ofs-flow, .tm-ofs-loopdot { display: none; } }
.tm-ov .tm-stats { margin-bottom: 14px; }
.tm-ov .tm-page-top { margin-bottom: 8px; }
.tm-ov .tm-ofs { margin: 0; }
.tm-ov-two { display: grid; grid-template-columns: minmax(0, 50%) minmax(0, 1fr); column-gap: clamp(32px, 3.6vw, 52px); border-top: 1px solid var(--hairline); }
.tm-otp { min-width: 0; padding-top: 16px; }
.tm-otp-title { margin-bottom: 10px; }
.tm-otp-row { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; min-height: 66px; border-bottom: 1px solid var(--hairline); animation: tm-ofs-pop 0.4s ease-out both; animation-delay: calc(var(--i, 0) * 80ms + 150ms); }
.tm-otp-row:last-child { border-bottom: 0; }
/* the entrance animation gives each row its own layer: lift the one in use, so its hover line is not covered by the next */
.tm-otp-row:hover, .tm-otp-row:focus-within { position: relative; z-index: 1; }
.tm-otp-rank { font-size: var(--fs-h1); color: var(--bad); }
.tm-otp-body { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.tm-otp-name { font-size: var(--fs-row); font-weight: 700; color: var(--ink); text-decoration: none; overflow-wrap: anywhere; }
.tm-otp-name:hover { color: var(--accent); }
.tm-otp-stat { font: var(--fs-mono) 'IBM Plex Mono', ui-monospace, monospace; color: var(--muted); }
.tm-otp-row .tm-btn-primary, .tm-otp-row .tm-btn-link { min-width: 132px; min-height: 38px; font-size: var(--fs-body); font-weight: 600; text-align: center; }
.tm-ocf { min-width: 0; padding-top: 16px; }
.tm-ocf-head, .tm-ov-flow-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 14px; }
.tm-hinted { position: relative; cursor: help; }
.tm-hinted:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-hinted .tm-hint { font: 400 var(--fs-label)/1.4 'IBM Plex Sans', system-ui, sans-serif; }
.tm-ocf-sub .tm-hint { left: auto; right: 0; }
.tm-otp-stat { align-self: flex-start; }
.tm-ocf-sub, .tm-ov-flow-note { margin: 0; font-size: var(--fs-label); color: var(--muted); }
.tm-ocf-grid { display: grid; grid-template-columns: repeat(45, minmax(0, 1fr)); margin: 16px 0 10px; }
.tm-ocf-dot { display: block; width: 72%; aspect-ratio: 1; margin: 14% 0; border-radius: 50%; cursor: pointer; transition: opacity 0.25s, transform 0.15s; }
.tm-ocf-dot.ok { background: var(--good); opacity: 0.8; }
.tm-ocf-dot.fail { background: var(--bad); }
.tm-ocf-dot.none { background: var(--node-outline); }
.tm-ocf-dot.pending { opacity: 0.12; transform: scale(0.6); }
.tm-ocf-dot:hover { transform: scale(1.35); }
.tm-ov-flow { border-top: 1px solid var(--hairline); padding-top: 14px; }
.tm-ov-how h3 { margin: 18px 0 6px; font-size: var(--fs-row); }
.tm-ov-how .tm-ofs-caption { justify-content: flex-start; }
.tm-ov-how .tm-ofs-details { margin: 0; flex-basis: 100%; }
.tm-ov-how .tm-ofs-table { display: block; overflow-x: auto; }
.tm-ov-actions { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
@media (min-width: 1600px) { .tm-ov-two { column-gap: 72px; } .tm-otp-row { min-height: 82px; } .tm-ocf-grid { grid-template-columns: repeat(49, minmax(0, 1fr)); } }
@media (max-width: 1000px) { .tm-ov-two { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 560px) { .tm-ocf-grid { grid-template-columns: repeat(30, minmax(0, 1fr)); } .tm-otp-row { grid-template-columns: 22px minmax(0, 1fr); } .tm-otp-row > .tm-copy-wrap, .tm-otp-row > a { grid-column: 2; justify-self: start; } }
@media (prefers-reduced-motion: reduce) { .tm-ocf-dot { transition: none; } .tm-otp-row { animation: none; } }
`
