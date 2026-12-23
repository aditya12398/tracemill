import { ActiveTime } from '../../../hooks/process/analysis/active-time'
import type { ProcessEvent } from '../../../hooks/process/event'

/** ms is active time, counted as everywhere else by ActiveTime */
export interface SessionRow { id: string; name: string; branch: string; start: number; ms: number; events: number }

export class SessionList {
  /** one row per session, earliest first */
  static rows(events: ProcessEvent[], names: Record<string, string> = {}, branches: Record<string, string> = {}, idleMs: number): SessionRow[] {
    const sessions = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const list = sessions.get(e.session_id)
      if (list) list.push(e)
      else sessions.set(e.session_id, [e])
    }
    return [...sessions].map(([id, all]): SessionRow => {
      all.sort((a, b) => a.ts - b.ts)
      const clock = new ActiveTime(idleMs)
      const ms = all.reduce((sum, e) => sum + clock.worked(e, clock.gap(e)), 0)
      return { id, name: names[id] ?? id, branch: branches[id] ?? '', start: all[0].ts, ms, events: all.length }
    }).sort((a, b) => a.start - b.start)
  }
}
