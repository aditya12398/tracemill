/** Shared layout and type tokens: one page width, one type scale. Numbers are regular weight. */
export const LAYOUT_STYLE = `
:root { --w-page: 1600px; --w-margin: clamp(24px, 2.8vw, 40px); --fs-body: 15px; --fs-label: 13px; --fs-row: 16px; --fs-h1: 24px; --fs-h2: 18px; --fs-num: 36px; --fs-num-sm: 28px; --fs-hero: 72px; --fs-mono: 13px; }
/* the header's real height: brand row, tabs and line; a section row adds 40 */
:root { --hdr-h: 91.3px; }
.tm-app:has(.tm-sections) { --hdr-h: 131.3px; }
.tm-num { font-size: var(--fs-num); font-weight: 400; line-height: 1.1; }
.tm-num-label { font-size: var(--fs-label); font-weight: 400; color: var(--muted); }
.tm-h1 { margin: 0; font-size: var(--fs-h1); font-weight: 700; line-height: 1.25; color: var(--ink); }
.tm-h2 { margin: 0; font-size: var(--fs-h2); font-weight: 700; line-height: 1.3; color: var(--ink); }
`
