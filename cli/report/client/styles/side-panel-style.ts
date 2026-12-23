/** The side panel (board "panel"): page colour, one hairline on its left, the page dimmed behind it. No box. */
export const SIDE_PANEL_STYLE = `
.tm-panel-more { appearance: none; background: transparent; border: 0; padding: 0; cursor: pointer; color: var(--accent); font: 600 15px "IBM Plex Sans", system-ui, sans-serif; /* token: --fs-body */ }
.tm-side-panel-scrim { position: fixed; inset: 0; z-index: 70; background: rgba(45, 41, 38, 0.28); }
:root[data-theme="dark"] .tm-side-panel-scrim { background: rgba(0, 0, 0, 0.28); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .tm-side-panel-scrim { background: rgba(0, 0, 0, 0.28); } }
.tm-side-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 71; box-sizing: border-box; width: min(520px, 92vw); overflow-y: auto; padding: 28px 32px; background: var(--page); color: var(--ink); border-left: 1px solid var(--hairline); }
.tm-side-panel-in { animation: tm-side-panel-in 180ms ease-out; }
@keyframes tm-side-panel-in { from { transform: translateX(100%); } to { transform: translateX(0); } }
.tm-side-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--hairline); }
.tm-side-panel-title { margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700; }
.tm-side-panel-close { appearance: none; flex: 0 0 auto; background: transparent; border: 0; padding: 2px 0; cursor: pointer; color: var(--accent); font: 600 14px "IBM Plex Sans", system-ui, sans-serif; }
.tm-side-panel-body { padding-top: 20px; overflow-wrap: anywhere; }
.tm-side-panel-body h3 { margin: 40px 0 4px; font-size: 15px; /* token: --fs-body */ line-height: 1.3; font-weight: 700; }
.tm-side-panel-body > h3:first-child, .tm-side-panel-body > :first-child > h3:first-child { margin-top: 0; }
.tm-side-panel-body p { margin: 0; font-size: 15px; /* token: --fs-body */ line-height: 1.45; color: var(--muted); }
.tm-side-panel-body a { color: var(--accent); font-size: 15px; /* token: --fs-body */ font-weight: 600; text-decoration: none; }
.tm-side-panel-body footer { margin-top: 44px; padding-top: 16px; border-top: 1px solid var(--hairline); }
`
