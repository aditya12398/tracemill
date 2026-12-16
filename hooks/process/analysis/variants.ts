import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'
import type { Detail } from './flow-graph'
import type { Trace } from './trace-builder'

export interface Variant { path: string[]; count: number; traceIds: string[]; meanMs: number }

interface Group { path: string[]; traceIds: string[]; total: number }

export class Variants {
  static of(traces: Trace[], mapper: ActivityMapper, detail: Detail): Variant[] {
    const groups = new Map<string, Group>()
    for (const t of traces) {
      const path = t.events.filter((e) => !Variants.isSession(e)).map((e) => Variants.label(mapper.map(e), detail))
      const key = JSON.stringify(path)
      const group = groups.get(key) ?? { path, traceIds: [], total: 0 }
      group.traceIds.push(t.id)
      group.total += Variants.duration(t.events)
      groups.set(key, group)
    }
    // the sort reads each group's key, which is the JSON of its path, so the path is not re-serialised per comparison
    return [...groups]
      .map(([key, g]): { key: string; variant: Variant } => ({ key, variant: { path: g.path, count: g.traceIds.length, traceIds: g.traceIds, meanMs: g.total / g.traceIds.length } }))
      .sort((a, b) => b.variant.count - a.variant.count || a.variant.path.length - b.variant.path.length || Variants.text(a.key, b.key))
      .map((r) => r.variant)
  }

  static loops(trace: Trace, mapper: ActivityMapper, minCount: number): { activity: string; count: number }[] {
    const counts = new Map<string, number>()
    for (const e of trace.events) {
      if (Variants.isSession(e)) continue
      const { group } = mapper.map(e)
      counts.set(group, (counts.get(group) ?? 0) + 1)
    }
    return [...counts].filter(([, n]) => n >= minCount).map(([activity, count]) => ({ activity, count }))
  }

  private static label(a: { group: string; step: string }, detail: Detail): string {
    return detail === 'group' ? a.group : `${a.group}/${a.step}`
  }

  private static isSession(e: ProcessEvent): boolean {
    return e.event_type.startsWith('session_')
  }

  private static duration(events: ProcessEvent[]): number {
    return events.length === 0 ? 0 : events[events.length - 1].ts - events[0].ts
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
