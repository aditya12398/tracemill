import type { ProcessEvent } from '../../../hooks/process/event'

/** ms is active time: the gaps between events, leaving out idle ones */
export interface SessionRow { id: string; name: string; branch: string; start: number; ms: number; events: number }

export class SessionList {
  /** one row per session, earliest first */
  static rows(events: ProcessEvent[], names: Record<string, string> = {}, branches: Record<string, string> = {}, idleMs: number): SessionRow[] {
    const times = new Map<string, number[]>()
    for (const e of events) {
      const list = times.get(e.session_id)
      if (list) list.push(e.ts)
      else times.set(e.session_id, [e.ts])
    }
    return [...times].map(([id, all]): SessionRow => {
      all.sort((a, b) => a - b)
      let ms = 0
      for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] < idleMs) ms += all[i] - all[i - 1]
      return { id, name: names[id] ?? id, branch: branches[id] ?? '', start: all[0], ms, events: all.length }
    }).sort((a, b) => a.start - b.start)
  }
}
