/** Shared v0.9.3 parts: answer header, empty states, next links. No boxes, no all-caps. */
export const UI_STYLE = `
:root { --term-bg: #1F1C19; --term-ink: #EDE6D8; --term-muted: #A89E8E; --term-good: #A9BF70; --term-bad: #E8705A; --term-accent: #8FB3DE; --band-poor: #EBD3C9; --band-mid: #EFE3C4; --band-good: #DCE3CC; --track: #E7DFCD; --usual: #9A8F80; }
:root[data-theme="dark"] { --term-bg: #1F1C19; --term-ink: #EDE6D8; --term-muted: #A89E8E; --term-good: #A9BF70; --term-bad: #E8705A; --term-accent: #8FB3DE; --band-poor: #46271f; --band-mid: #3d3320; --band-good: #2f3624; --track: #3b352e; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --term-bg: #1F1C19; --term-ink: #EDE6D8; --term-muted: #A89E8E; --term-good: #A9BF70; --term-bad: #E8705A; --term-accent: #8FB3DE; --band-poor: #46271f; --band-mid: #3d3320; --band-good: #2f3624; --track: #3b352e; } }
.tm-answer { margin: 4px 0 20px; }
.tm-answer-q { margin: 0 0 4px; font-size: var(--fs-label); color: var(--muted); }
.tm-answer-h { margin: 0; font-size: var(--fs-h1); line-height: 1.35; font-weight: 700; color: var(--ink); }
.tm-answer-sub { margin: 6px 0 0; font-size: var(--fs-label); color: var(--muted); }
.tm-empty-state { margin: 8px 0 20px; }
.tm-empty-title { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: var(--fs-row); font-weight: 700; }
.tm-empty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--node-outline); flex: 0 0 auto; }
.tm-empty-body { margin: 0 0 0 16px; font-size: var(--fs-body); }
.tm-empty-hint { margin: 6px 0 0 16px; font-size: var(--fs-label); color: var(--muted); }
.tm-next-row { display: flex; flex-wrap: wrap; gap: 8px 32px; margin-top: 28px; padding-top: 16px; border-top: 1px solid var(--hairline); }
.tm-next { display: flex; gap: 10px; margin: 0; font-size: var(--fs-label); }
.tm-next-q { font-weight: 600; color: var(--ink); }
.tm-next-a { font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-next-a:hover { text-decoration: underline; }
.tm-next-a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-dotfield-wrap { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin: 10px 0 8px; }
.tm-dotfield { position: relative; max-width: 100%; }
.tm-dotfield-svg { display: block; max-width: 100%; height: auto; }
.tm-dotfield-dot { fill: none; stroke: var(--track); stroke-width: 1; }
.tm-dotfield-dot.good { fill: var(--good); stroke: var(--good); }
.tm-dotfield-dot.bad { fill: var(--bad); stroke: var(--bad); }
.tm-dotfield-dot.node { fill: var(--node-outline); stroke: var(--node-outline); }
.tm-dotfield-counts { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.tm-term { max-width: 760px; margin: 8px 0 14px; padding: 12px 16px 14px; background: var(--term-bg); color: var(--term-ink); border-radius: 8px; font: 14px/1.6 "IBM Plex Mono", ui-monospace, monospace; }
:root[data-theme="dark"] .tm-term { outline: 1px solid var(--hairline); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .tm-term { outline: 1px solid var(--hairline); } }
.tm-term-bar { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.tm-term-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--term-muted); opacity: 0.6; }
.tm-term-title { margin-left: 8px; font-size: var(--fs-label); color: var(--term-muted); }
.tm-term-line { white-space: pre-wrap; overflow-wrap: anywhere; }
.tm-term-seg.ink { color: var(--term-ink); } .tm-term-seg.muted { color: var(--term-muted); }
.tm-term-seg.good { color: var(--term-good); } .tm-term-seg.bad { color: var(--term-bad); } .tm-term-seg.accent { color: var(--term-accent); }
.tm-term-off { opacity: 0; }
.tm-term-action { margin-top: 12px; }
.tm-term-action[data-wait] { opacity: 0; }
.tm-term .tm-cmd-box { background: transparent; border: 0; border-top: 1px solid var(--term-muted); padding-left: 0; padding-right: 0; }
.tm-term .tm-cmd-code { color: var(--term-ink); background: transparent; }
.tm-term .tm-cmd-copy { border-color: var(--term-muted); color: var(--term-ink); }
`
