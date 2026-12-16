import type { ProcessEvent } from './event'

type Fields = Record<string, unknown>

export class EventMerger {
  static merge(lists: ProcessEvent[][]): ProcessEvent[] {
    const byId = new Map<string, ProcessEvent>()
    for (const e of lists.flat()) {
      const have = byId.get(e.id)
      byId.set(e.id, have === undefined ? e : EventMerger.combine(have, e))
    }
    return [...byId.values()].sort(EventMerger.order)
  }

  private static combine(first: ProcessEvent, next: ProcessEvent): ProcessEvent {
    const merged = EventMerger.fill(first as unknown as Fields, next as unknown as Fields) as unknown as ProcessEvent
    merged.source = first.source === 'live' || next.source === 'live' ? 'live' : 'backfill'
    return merged
  }

  private static fill(first: Fields, next: Fields): Fields {
    const out: Fields = { ...first }
    for (const key of Object.keys(next)) {
      const a = out[key]
      const b = next[key]
      if (EventMerger.plain(a) && EventMerger.plain(b)) out[key] = EventMerger.fill(a, b)
      else if (EventMerger.empty(a) && !EventMerger.empty(b)) out[key] = b
    }
    return out
  }

  private static plain(v: unknown): v is Fields {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
  }

  private static empty(v: unknown): boolean {
    return v === undefined || v === '' || v === 0 || v === false || (Array.isArray(v) && v.length === 0)
  }

  private static order(a: ProcessEvent, b: ProcessEvent): number {
    return a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  }
}
