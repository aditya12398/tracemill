import type { ProcessEvent } from '../../../hooks/process/event'

/** The date a report is "as of": its last recorded event, so the same events give the same report. */
export class ReportDate {
  /** `clock` is read only when nothing was recorded, since then there is no input to date it by */
  static of(events: readonly ProcessEvent[], clock: () => number): number {
    let last = -Infinity
    for (const e of events) if (e.ts > last) last = e.ts
    return last === -Infinity ? clock() : last
  }
}
