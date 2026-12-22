/** Harness tab: shared frame (tag, sample link). Page agents add their own harness-*-style.ts files. */
export const HARNESS_STYLE = `
.tm-harness-tag { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: 12px; font-weight: 600; color: var(--muted); }
.tm-harness-tag.sample { color: var(--warn); }
.tm-harness-tag-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--muted); }
.tm-harness-tag.sample .tm-harness-tag-dot { background: var(--warn); }
.tm-harness-sample-link a { font-size: 14px; font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-harness-sample-link a:hover { text-decoration: underline; }
`
