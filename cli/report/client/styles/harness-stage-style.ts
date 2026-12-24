/** Harness · stage view styles. The slide is laid out for 1280 × 720 and scales with the window: sizes are in cqw of the stage width (1280px = 100cqw). */
export const HARNESS_STAGE_STYLE = `
.tm-stage-app { min-height: 100vh; background: var(--page); display: grid; place-items: center; }
.tm-stage-host { width: 100%; display: grid; place-items: center; }
.tm-stage-empty { max-width: 640px; padding: 48px 24px; text-align: center; }
.tm-stage { container-type: inline-size; width: min(100vw, calc(100vh * 16 / 9)); aspect-ratio: 16 / 9; }
.tm-stage-slide { box-sizing: border-box; width: 100%; height: 100%; padding: 3.1cqw 4.7cqw 2.4cqw; display: flex; flex-direction: column; color: var(--ink); font-family: "IBM Plex Sans", system-ui, sans-serif; overflow: hidden; }
.tm-stage-top { display: flex; align-items: center; justify-content: space-between; }
.tm-stage .tm-harness-tag { margin: 0; font-size: 1.1cqw; }
.tm-stage .tm-harness-tag-dot { width: 0.7cqw; height: 0.7cqw; }
.tm-stage .tm-sample-line { position: static; flex: 1; justify-content: flex-start; gap: 2cqw; margin: 0 2cqw 0 0; padding: 0; border: 0; }
.tm-stage .tm-sample-back { font-size: 1.1cqw; }
.tm-stage-count { font-size: 1.25cqw; color: var(--muted); }
.tm-stage .mono { font-family: "IBM Plex Mono", ui-monospace, monospace; }
.tm-stage-h { margin: 1.6cqw 0 0; font-size: 3.75cqw; line-height: 1.12; font-weight: 700; color: var(--ink); }
.tm-stage-sub { margin: 0.6cqw 0 0; font-size: 1.72cqw; line-height: 1.3; color: var(--muted); }
.tm-stage-body { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; padding: 1cqw 0; }
.tm-stage-keys { margin: 0; font-size: 1.09cqw; color: var(--muted); }
.tm-stage-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

.tm-stage .tm-hgchart { margin: 0; max-width: none; }
.tm-stage .tm-hgchart-tick { font-size: 14px; }
.tm-stage .tm-hgchart-value { font-size: 22px; }
.tm-stage .tm-hgchart-reflabel, .tm-stage .tm-hgchart-pin-label { font-size: 13px; }
.tm-stage .tm-hgchart-pin-sub { font-size: 11px; }
.tm-stage .tm-hgchart-pinwrap { cursor: default; }

.tm-stage-gaps { list-style: none; margin: 0; padding: 0; display: grid; gap: 2.2cqw; }
.tm-stage-gap { display: grid; grid-template-columns: 1fr auto auto; gap: 0.5cqw 2cqw; align-items: baseline; }
.tm-stage-gap-name { font-size: 2.2cqw; font-weight: 600; color: var(--ink); }
.tm-stage-gap-track { grid-column: 1 / -1; grid-row: 2; display: block; height: 2.2cqw; background: var(--track); border-radius: 0.3cqw; }
.tm-stage-gap-bar { display: block; height: 100%; background: var(--accent); border-radius: 0.3cqw; }
.tm-stage-gap.neutral .tm-stage-gap-bar { background: var(--node-outline); }
.tm-stage-gap-count { font-size: 1.6cqw; font-weight: 700; color: var(--ink); }
.tm-stage-gap-basis { display: inline-flex; align-items: center; gap: 0.5cqw; font-size: 1.3cqw; color: var(--muted); }
.tm-stage-dot { width: 0.6cqw; height: 0.6cqw; border-radius: 999px; background: var(--muted); }
.tm-stage-gap-name { grid-column: 1; grid-row: 1; }
.tm-stage-gap-count { grid-column: 2; grid-row: 1; }
.tm-stage-gap-basis { grid-column: 3; grid-row: 1; min-width: 8cqw; }

.tm-stage-fix { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 3cqw; align-items: center; }
.tm-stage .tm-term { max-width: none; margin: 0; font-size: 1.15cqw; }
.tm-stage-gain { margin: 0; font-size: 4.4cqw; font-weight: 700; color: var(--accent); }
.tm-stage-gain-note { margin: 0.4cqw 0 0; font-size: 1.4cqw; color: var(--muted); }
.tm-stage-fix .tm-stage-gain { grid-column: 2; grid-row: 1; align-self: end; }
.tm-stage-fix .tm-term { grid-column: 1; grid-row: 1 / span 2; }
.tm-stage-fix .tm-stage-gain-note { grid-column: 2; grid-row: 2; align-self: start; }

.tm-stage-bigs { display: flex; align-items: center; justify-content: center; gap: 5cqw; }
.tm-stage-big { display: flex; flex-direction: column; align-items: center; }
.tm-stage-big-n { font-size: 11cqw; font-weight: 700; line-height: 1; color: var(--muted); }
.tm-stage-big.today .tm-stage-big-n { color: var(--accent); }
.tm-stage-big-l { margin-top: 1cqw; font-size: 1.9cqw; color: var(--muted); }
.tm-stage-arrow { font-size: 5cqw; color: var(--muted); }
`
