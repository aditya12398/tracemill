/** Work > Tasks, on the browse template. Palette via CSS variables only; no boxes. */
export const TASKS_STYLE = `
.tm-tasks-toolbar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px 32px; margin-bottom: 12px; }
.tm-work-pills { display: flex; flex-wrap: wrap; gap: 4px 28px; }
.tm-work-pill { appearance: none; background: transparent; border: 0; border-bottom: 3px solid transparent; padding: 4px 0 6px; color: var(--muted); font: 500 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; cursor: pointer; }
.tm-work-pill:hover { color: var(--ink); }
.tm-work-pill.active { border-bottom-color: var(--accent); color: var(--accent); font-weight: 700; }
.tm-task-search { flex: 0 1 280px; min-width: 200px; padding: 6px 0; font: 400 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); background: transparent; border: 0; border-bottom: 1px solid var(--muted); border-radius: 0; }
.tm-work-pill:focus-visible, .tm-task-search:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tm-tasks-context { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 9px 0; border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline); font-size: var(--fs-label); color: var(--ink); }
.tm-tasks-context > span:nth-child(2) { flex: 1 1 240px; }
.tm-tasks-context { margin-bottom: 8px; }
.tm-tasks-context[hidden] { display: none; }
.tm-tasks-body { display: flex; flex-direction: column; min-width: 0; }
.tm-tasks-date, .tm-task-time, .tm-task-dur, .tm-task-failed { font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; white-space: nowrap; }
.tm-tasks-date, .tm-task-time, .tm-task-dur { color: var(--muted); }
.tm-tasks .tm-t3-count { min-width: 72px; text-align: right; white-space: nowrap; }
.tm-tasks .tm-task-row { appearance: none; box-sizing: border-box; width: calc(100% - 42px); display: flex; flex-wrap: wrap; gap: 4px 16px; border-width: 1px 0 0; border-style: solid; border-color: var(--hairline); background: transparent; font: 400 var(--fs-body) "IBM Plex Sans", system-ui, sans-serif; text-align: left; cursor: pointer; }
.tm-tasks .tm-task-row:hover { background: var(--track); }
.tm-task-row .tm-task-time { min-width: 44px; }
.tm-task-row .tm-task-dur { min-width: 56px; text-align: right; }
.tm-task-row .tm-t3-title { flex: 1 1 180px; min-width: 0; }
.tm-task-tag { display: inline-flex; align-items: center; margin: 0; font-size: var(--fs-label); font-weight: 600; white-space: nowrap; }
.tm-tasks-detail { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.tm-tasks-title { margin: 0; font-size: var(--fs-h2); }
.tm-tasks-sub { margin: 4px 0 12px; font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; color: var(--muted); }
.tm-tasks-detail .tm-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 16px; }
.tm-tasks-events { display: flex; flex-direction: column; border-top: 1px solid var(--hairline); }
.tm-task-event { display: grid; flex: 0 0 auto; grid-template-columns: 76px 120px minmax(0, 1fr) 56px; gap: 12px; align-items: baseline; padding: 6px 8px; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; font-size: var(--fs-label); }
.tm-task-event:hover, .tm-task-event.highlighted { background: var(--track); }
.tm-task-event:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tm-ev-time, .tm-ev-detail, .tm-ev-status { font: var(--fs-mono) "IBM Plex Mono", ui-monospace, monospace; }
.tm-ev-time { white-space: nowrap; }
.tm-ev-activity { font-weight: 600; }
.tm-ev-detail { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tm-ev-status { font-weight: 600; text-align: right; }
.tm-task-more { flex: 0 0 auto; align-self: flex-start; padding: 8px 0 2px; font-size: var(--fs-label); }
@media (max-width: 640px) { .tm-task-event { grid-template-columns: 64px 92px minmax(0, 1fr) 48px; gap: 8px; } }
@media (min-width: 1201px) and (min-height: 700px) {
  .tm-locked > .tm-tasks-body { flex: 1 1 0; min-height: 0; }
  .tm-tasks-body > .tm-t3 { flex: 1 1 0; min-height: 0; grid-template-rows: minmax(0, 1fr); align-items: stretch; }
  .tm-locked .tm-tasks-body .tm-t3-detail { display: flex; flex-direction: column; overflow: hidden; }
  .tm-tasks-body .tm-tasks-detail { flex: 1 1 0; }
  .tm-tasks-body .tm-tasks-events { flex: 1 1 0; }
}
`
