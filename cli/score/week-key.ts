const DAY = 86_400_000
/** 1970-01-01 was a Thursday; Monday of that week is 1969-12-29 */
const FIRST_MONDAY = -3 * DAY

/** the Monday of a timestamp's UTC week */
export class WeekKey {
  static of(ts: number): string {
    const monday = FIRST_MONDAY + Math.floor((ts - FIRST_MONDAY) / (7 * DAY)) * 7 * DAY
    return new Date(monday).toISOString().slice(0, 10)
  }

  /** start of the week in ms, or null when the id is not a Monday date */
  static start(id: string): number | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return null
    const ms = Date.parse(`${id}T00:00:00.000Z`)
    return Number.isFinite(ms) && WeekKey.of(ms) === id ? ms : null
  }
}
