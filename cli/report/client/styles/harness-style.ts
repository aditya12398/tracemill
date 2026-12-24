/** Harness tab: shared frame (tag, sample link). Page agents add their own harness-*-style.ts files. */
export const HARNESS_STYLE = `
.tm-harness-tag { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: var(--fs-label); font-weight: 600; color: var(--muted); }
.tm-harness-tag.sample { color: var(--warn); }
.tm-harness-tag-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--muted); }
.tm-harness-tag.sample .tm-harness-tag-dot { background: var(--warn); }
.tm-sample-line { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 24px; padding: 0 0 8px; margin-bottom: 8px; background: var(--page); border-bottom: 1px solid var(--hairline); }
.tm-sample-line .tm-harness-tag { margin: 0; font-size: 14px; }
.tm-sample-back { font-size: 14px; font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-sample-back:hover { text-decoration: underline; }
.tm-soon .tm-answer-q { font-size: var(--fs-body); }
.tm-soon .tm-answer-sub { margin-top: 10px; font-size: var(--fs-body); color: var(--ink); }
.tm-harness-sample-link a { font-size: var(--fs-body); font-weight: 600; color: var(--accent); text-decoration: none; }
.tm-harness-sample-link a:hover { text-decoration: underline; }
`
