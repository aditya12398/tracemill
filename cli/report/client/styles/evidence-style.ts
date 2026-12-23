/** Owned by the evidence page agent. Variables only, no boxes: areas are split by hairlines and whitespace. */
export const EVIDENCE_STYLE = `
.tm-evd-bar { display: flex; gap: 2px; height: 18px; }
.tm-evd-seg { position: relative; flex-basis: 0; min-width: 3px; border-radius: 1px; background: var(--muted); }
.tm-evd-seg.tm-evd-node { background: var(--node-outline); }
.tm-evd-seg.tm-evd-bad { background: var(--bad); }
.tm-evd-seg.tm-evd-warn { background: var(--warn); }
.tm-evd-seg.tm-evd-accent { background: var(--accent); }
.tm-evd-seg:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.tm-evd-seg .tm-hint.end { left: auto; right: 0; }
.tm-content:has(.tm-evd-bar) .tm-tone-dot.muted { background: var(--muted); border: 0; }
.tm-evd { min-width: 0; padding-top: 6px; }
.tm-evd-title { margin: 0 0 4px; font-size: 20px; font-weight: 700; }
.tm-evd-sub { margin: 0 0 24px; font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-evd .tm-stats { grid-template-columns: minmax(0, 45%) minmax(0, 1fr); margin-bottom: 0; padding-bottom: 20px; border-bottom: 1px solid var(--hairline); }
.tm-evd h4 { margin: 20px 0 6px; font-size: var(--fs-row); font-weight: 700; }
.tm-evd section p { margin: 0; font-size: var(--fs-body); }
.tm-evd-kv { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 8px 12px; margin: 0; font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; }
.tm-evd-kv dt { color: var(--muted); }
.tm-evd-kv dd { margin: 0; overflow-wrap: anywhere; }
.tm-evd-link { margin: 24px 0 0; padding-top: 16px; border-top: 1px solid var(--hairline); }
.tm-evd-breach { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin: 0; padding: 8px 0; border-top: 1px solid var(--hairline); }
.tm-evd-breach .tm-btn-link { text-align: left; }
`
