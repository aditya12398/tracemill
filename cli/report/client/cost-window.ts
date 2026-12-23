import type { ProcessEvent } from '../../../hooks/process/event'

/** The days the Cost page and its facts look at: the last 60 calendar days that have events, ending at the newest event. */
export class CostWindow {
  static readonly MAX_DAYS = 60

  static of(events: ProcessEvent[]): { from: number; to: number; events: ProcessEvent[] } {
    if (events.length === 0) return { from: 0, to: 0, events: [] }
    const to = events.reduce((max, e) => Math.max(max, e.ts), -Infinity)
    const first = events.reduce((min, e) => Math.min(min, e.ts), Infinity)
    const from = Math.max(first, CostWindow.startBack(to, CostWindow.MAX_DAYS - 1))
    return { from, to, events: events.filter((e) => e.ts >= from && e.ts <= to) }
  }

  private static startBack(to: number, days: number): number {
    const d = new Date(to)
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - days)
    return d.getTime()
  }
}
