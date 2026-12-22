/** Owned by the overview-answers page agent (v0.9.3). */
export const OVERVIEW_ANSWERS_STYLE = `
.tm-answers { margin: 0 0 22px; padding-top: 14px; border-top: 1px solid var(--hairline); max-width: 1080px; }
.tm-answers-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--ink); }
.tm-answers-sub { margin: 4px 0 10px; font-size: 13px; color: var(--muted); }
.tm-answers-row { display: grid; grid-template-columns: 220px minmax(0, 1fr) 160px; gap: 4px 18px; align-items: baseline; padding: 10px 0; border-bottom: 1px solid var(--hairline); }
.tm-answers-q { font-size: 13px; color: var(--muted); }
.tm-answers-a { font-size: 14px; color: var(--ink); }
.tm-answers-a.first { font-weight: 600; }
.tm-answers-missing { font-size: 13px; color: var(--muted); }
.tm-answers-link { justify-self: end; font-size: 13px; font-weight: 600; color: var(--accent); text-decoration: none; white-space: nowrap; }
.tm-answers-link:hover { text-decoration: underline; }
.tm-answers-a { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; }
.tm-answers-bars { display: inline-flex; flex-direction: column; gap: 3px; width: 72px; flex: 0 0 72px; }
.tm-answers-bar { display: block; height: 4px; border-radius: 2px; background: var(--node-outline); max-width: 100%; }
.tm-answers-bar.lead { background: var(--bad); }
.tm-answers-row { animation: tm-answers-in 0.4s ease-out both; animation-delay: calc(var(--i, 0) * 60ms + 200ms); transition: background-color 0.15s; }
.tm-answers-row .tm-answers-link { transition: transform 0.15s; }
.tm-answers-row:hover .tm-answers-link { transform: translateX(3px); }
@keyframes tm-answers-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .tm-answers-row { animation: none; } .tm-answers-row .tm-answers-link { transition: none; } }
.tm-answers-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 720px) { .tm-answers-row { grid-template-columns: 1fr; } }
`
