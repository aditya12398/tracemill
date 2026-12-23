/** The four page templates (T1 answer, T2 list and story, T3 browse, T4 compare). No boxes. */
export const TEMPLATES_STYLE = `
.tm-wrap { min-width: 0; overflow-wrap: anywhere; }
.tm-page-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px 32px; flex-wrap: wrap; margin-bottom: 20px; }
.tm-page-top .tm-answer { flex: 1 1 480px; min-width: 0; margin: 0; }
.tm-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px 24px; margin-bottom: 24px; }
.tm-stat { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.tm-stat:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
.tm-stat:hover .tm-num-label, .tm-stat:focus .tm-num-label { text-decoration: underline dotted var(--accent); text-underline-offset: 4px; }
.tm-num { max-width: 100%; overflow-wrap: anywhere; }
.tm-num.key { font-size: var(--fs-hero); }
.tm-grade { margin-left: 12px; font-size: var(--fs-num-sm); font-weight: 400; color: var(--accent); }
.tm-stats:has(.tm-num.key) .tm-num { display: flex; flex-wrap: wrap; align-items: baseline; align-content: flex-end; min-height: calc(var(--fs-hero) * 1.1); }
.tm-num.good { color: var(--good); } .tm-num.bad { color: var(--bad); } .tm-num.warn { color: var(--warn); }
.tm-num.missing { color: var(--muted); font-size: var(--fs-num-sm); }
.tm-hint { position: absolute; top: calc(100% + 6px); left: 0; z-index: 60; width: max-content; max-width: min(320px, 80vw); padding: 7px 12px; background: var(--ink); color: var(--page); border-radius: 4px; font-size: var(--fs-label); line-height: 1.4; animation: tm-hint-in 1ms linear 150ms both; }
.tm-stats .tm-stat:nth-child(4) .tm-hint { left: auto; right: 0; }
.tm-hint[hidden] { display: none; }
@keyframes tm-hint-in { from { visibility: hidden; } to { visibility: visible; } }
.tm-page-hero { margin-bottom: 24px; }
.tm-tone-dot { flex: 0 0 auto; width: 10px; height: 10px; border-radius: 50%; box-sizing: border-box; }
.tm-tone-dot.bad { background: var(--bad); } .tm-tone-dot.warn { background: var(--warn); } .tm-tone-dot.good { background: var(--good); }
.tm-tone-dot.node { background: var(--node-outline); } .tm-tone-dot.accent { background: var(--accent); }
.tm-tone-dot.plain { background: var(--muted); }
.tm-tone-dot.muted { margin: 0; border: 2px solid var(--muted); }
.tm-scroll-own { position: relative; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.tm-t2 { display: grid; grid-template-columns: 280px 1fr; gap: 32px; align-items: start; }
.tm-t2-rail { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); }
.tm-t2-left { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.tm-t2-left > .tm-t2-rail { flex: 1 1 auto; min-height: 0; }
.tm-t2-filters { display: flex; flex-wrap: wrap; gap: 4px 24px; margin-bottom: 8px; }
.tm-t2-filter { padding: 4px 0 6px; font-size: var(--fs-body); color: var(--muted); text-decoration: none; border-bottom: 3px solid transparent; }
.tm-t2-filter.active { color: var(--accent); font-weight: 700; border-bottom-color: var(--accent); }
.tm-t2-filter:hover { color: var(--ink); }
.tm-t2-filter:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-t2-cols { display: grid; grid-template-columns: minmax(190px, 0.8fr) minmax(460px, 1.8fr) minmax(260px, 1fr); gap: 28px; align-items: start; min-width: 0; }
.tm-t2-detail { min-width: 0; }
.tm-t2-empty { margin: 8px 0 0; font-size: var(--fs-body); color: var(--muted); }
.tm-t2 .tm-t2-cols .tm-term-line { white-space: pre-wrap; overflow-wrap: anywhere; }
.tm-t2-item { position: relative; flex: 0 0 auto; display: flex; align-items: flex-start; gap: 12px; padding: 12px; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
.tm-t2-item .tm-tone-dot { margin-top: 6px; }
.tm-t2-item.selected { box-shadow: inset 3px 0 0 var(--accent); }
.tm-t2-item-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tm-t2-item-title { font-size: var(--fs-row); font-weight: 600; }
.tm-t2-item.selected .tm-t2-item-title { color: var(--accent); font-weight: 700; }
.tm-t2-item-meta { font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-t3 { display: grid; grid-template-columns: minmax(0, 54%) minmax(0, 1fr); gap: 20px; align-items: start; }
.tm-t3-list { display: flex; flex-direction: column; }
.tm-t3-group { flex: 0 0 auto; border-bottom: 1px solid var(--hairline); }
.tm-t3-head { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 0; cursor: pointer; font-size: var(--fs-row); font-weight: 600; list-style: none; }
.tm-t3-head::-webkit-details-marker { display: none; }
.tm-t3-head::before { content: "▸"; font-size: var(--fs-label); color: var(--muted); }
.tm-t3-group[open] > .tm-t3-head::before { content: "▾"; }
.tm-t3-group[open] > .tm-t3-head { font-weight: 700; }
.tm-t3-tag { flex: 1 1 auto; }
.tm-t3-count { font: var(--fs-body) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-t3-item { display: grid; grid-template-columns: minmax(96px, max-content) minmax(0, 1fr); gap: 12px; align-items: baseline; margin-left: 42px; padding: 9px 12px 9px 0; border-top: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
.tm-t3-meta { max-width: 240px; font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-t3-item.selected { box-shadow: -12px 0 0 -9px var(--accent); }
.tm-t3-item.selected .tm-t3-title { color: var(--accent); font-weight: 700; }
.tm-t3-detail { min-width: 0; min-height: 0; padding-left: 20px; border-left: 1px solid var(--hairline); }
.tm-t2-item:hover, .tm-t3-item:hover, .tm-t3-head:hover { background: var(--track); }
.tm-t2-item:focus-visible, .tm-t3-item:focus-visible, .tm-t3-head:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-more-rows { appearance: none; flex: 0 0 auto; align-self: flex-start; background: transparent; border: 0; padding: 10px 12px; cursor: pointer; color: var(--accent); font: 600 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; }
.tm-more-rows:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-rows-left { flex: 0 0 auto; margin: 0; padding: 10px 12px; font-size: var(--fs-label); color: var(--muted); }
.tm-t3-group > .tm-more-rows, .tm-t3-group > .tm-rows-left { display: block; margin-left: 42px; padding-left: 0; }
.tm-t3-side { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.tm-t3-rows { display: flex; flex-direction: column; flex: 0 0 auto; }
.tm-t4-sides { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px 40px; margin-bottom: 24px; }
.tm-t4-side { flex: 0 1 auto; min-width: 210px; max-width: 100%; }
.tm-t4-head { display: flex; align-items: baseline; gap: 8px; margin: 0 0 8px; font-size: var(--fs-row); font-weight: 600; color: var(--accent); }
.tm-t4-side.first .tm-t4-head { color: var(--ink); }
.tm-t4-dot { flex: 0 0 auto; width: 14px; height: 14px; border-radius: 50%; background: var(--accent); }
.tm-t4-side.first .tm-t4-dot { background: var(--muted); }
.tm-t4-side .tm-stats { display: flex; flex-wrap: wrap; margin: 0; }
.tm-t4-rows { min-width: 0; }
.tm-t4-sub { margin: -4px 0 8px 22px; font-size: var(--fs-label); color: var(--muted); }
.tm-t4-split { display: grid; grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr); gap: 44px; align-items: start; }
.tm-t4-main { min-width: 0; }
@media (max-width: 1200px) { .tm-t4-split { grid-template-columns: minmax(0, 1fr); } }
@media (min-width: 1201px) and (min-height: 700px) {
  .tm-content:has(.tm-locked) { height: calc(100vh - var(--hdr-h)); display: flex; flex-direction: column; padding-bottom: 16px; }
  .tm-content:has(.tm-locked) > .tm-page-host, .tm-locked { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
  .tm-locked > .tm-t2, .tm-locked > .tm-t3 { flex: 1 1 0; min-height: 0; grid-template-rows: minmax(0, 1fr); align-items: stretch; }
  .tm-locked > .tm-t2 { grid-template-columns: clamp(280px, 20.6vw, 330px) minmax(0, 1fr); gap: clamp(32px, 2.9vw, 56px); }
  .tm-locked .tm-t2-detail, .tm-locked .tm-t3-detail { min-height: 0; overflow-y: auto; }
  .tm-locked .tm-t3-side > .tm-t3-list { flex: 1 1 0; }
  .tm-locked > .tm-t2 > .tm-t2-left > .tm-t2-rail { flex: 1 1 0; }
}
/* a table keeps the width; its detail is a narrow column */
@media (min-width: 1201px) {
  .tm-t3.tm-t3-table { grid-template-columns: minmax(0, 1fr) clamp(380px, 23vw, 442px); gap: clamp(40px, 2.5vw, 48px); }
  .tm-t3-table > .tm-t3-detail { padding-left: clamp(20px, 1.45vw, 28px); }
}
/* the three columns need 966px: up to here a narrower rail and columns keep cost and time in sight */
@media (min-width: 1201px) and (max-width: 1379px) {
  .tm-t2, .tm-locked > .tm-t2 { grid-template-columns: 240px minmax(0, 1fr); gap: 32px; }
  .tm-t2-cols { grid-template-columns: minmax(180px, 0.8fr) minmax(0, 1.8fr) minmax(230px, 1fr); gap: 24px; }
}
@media (max-width: 1200px) {
  .tm-t2, .tm-t2-cols, .tm-t3 { grid-template-columns: minmax(0, 1fr); }
  .tm-t3-detail { padding-left: 0; border-left: 0; }
  .tm-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`
