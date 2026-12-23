/** Owned by the score page agent (v0.9.3). Palette: CSS variables only. */
export const SCORE_STYLE = `
.tm-score-layout {
  display: grid;
  grid-template-columns: minmax(200px, 1fr) minmax(260px, 1.4fr) minmax(240px, 1.1fr);
  gap: 28px;
  align-items: start;
  padding-top: 16px;
  border-top: 1px solid var(--hairline);
}
@media (max-width: 900px) {
  /* three minimum widths plus gaps no longer fit: stack them */
  .tm-score-layout { grid-template-columns: minmax(0, 1fr); }
}
.tm-score-summary,
.tm-score-centre,
.tm-score-detail {
  min-width: 0;
}
.tm-score-hero {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.tm-score-big {
  font-size: 72px;
  font-weight: 700;
  line-height: 1;
  color: var(--ink);
  font-family: 'IBM Plex Sans', sans-serif;
}
.tm-score-grade {
  font-size: 28px;
  font-weight: 600;
  color: var(--accent);
}
.tm-score-meta,
.tm-score-muted {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--muted);
}
.tm-score-scope-tabs {
  display: flex;
  gap: 16px;
  margin-top: 18px;
  border-bottom: 1px solid var(--hairline);
}
.tm-score-mode-wrap {
  margin-top: 12px;
}
.tm-score-mode-select {
  font-family: 'IBM Plex Sans', sans-serif;
  font-size: 13px;
  color: var(--ink);
  background: var(--page);
  border: 1px solid var(--hairline);
  padding: 4px 6px;
}
.tm-score-method-link {
  margin: 14px 0 0;
  font-size: 13px;
}
.tm-score-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 12px;
  font-size: 12px;
  color: var(--muted);
}
.tm-score-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.tm-score-swatch {
  display: inline-block;
  width: 12px;
  height: 8px;
}
.tm-score-swatch.poor { background: var(--band-poor); }
.tm-score-swatch.mid { background: var(--band-mid); }
.tm-score-swatch.good { background: var(--band-good); }
.tm-score-detail-h {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 6px;
  font-size: 22px;
  font-weight: 600;
  color: var(--ink);
}
.tm-score-source {
  margin: 14px 0 0;
  font-size: 13px;
  color: var(--muted);
}
.tm-score-source strong {
  color: var(--ink);
  font-weight: 600;
}
.tm-score-trend {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--hairline);
}
.tm-score-trend-svg {
  width: 100%;
  height: auto;
  display: block;
}
.tm-score-ref {
  stroke: var(--hairline);
  stroke-width: 1;
  stroke-dasharray: 4 3;
}
.tm-score-ref-label { font: 400 9px 'IBM Plex Mono', ui-monospace, monospace; fill: var(--muted); }
.tm-score-trend-val { font: 600 10px 'IBM Plex Mono', ui-monospace, monospace; fill: var(--ink); }
.tm-score-trend-date { font: 400 9px 'IBM Plex Mono', ui-monospace, monospace; fill: var(--muted); }
.tm-score-trend-n { font: 400 9px 'IBM Plex Mono', ui-monospace, monospace; fill: var(--muted); }
.tm-score-trend-dot { fill: var(--accent); }
.tm-score-trend-line {
  stroke: var(--accent);
  stroke-width: 2;
}
`
