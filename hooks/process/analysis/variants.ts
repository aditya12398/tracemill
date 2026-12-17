import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'
import type { Detail } from './flow-graph'
import type { Trace } from './trace-builder'

export interface Variant { path: string[]; count: number; traceIds: string[]; meanMs: number }

/** a round of steps longer than this is not looked for */
const ROUND_MAX = 12
/** the steps that say how a task went about its change; reading and searching are left out */
const KEY_STEPS: Record<string, string> = { 'Edit code': 'Change', 'Edit test': 'Change', 'Run tests': 'Test', Commit: 'Commit' }

interface Group { path: string[]; traceIds: string[]; total: number }

export class Variants {
  /** `shape` compares paths without their stage changes and back-to-back repeats */
  static of(traces: Trace[], mapper: ActivityMapper, detail: Detail, shape = false): Variant[] {
    return Variants.group(traces, (t) => {
      const steps = t.events.filter((e) => !Variants.isSession(e) && !(shape && e.event_type === 'stage_move')).map((e) => Variants.label(mapper.map(e), detail))
      return shape ? Variants.condense(steps) : steps
    })
  }

  /** paths of changing, testing and committing only; a task that did none of them has an empty one */
  static key(traces: Trace[], mapper: ActivityMapper): Variant[] {
    return Variants.group(traces, (t) => Variants.condense(Variants.keySteps(t, mapper)))
  }

  /** a task's changes, test runs and commits, every one of them, in order */
  static keySteps(t: Trace, mapper: ActivityMapper): string[] {
    return t.events.flatMap((e) => KEY_STEPS[mapper.map(e).group] ?? [])
  }

  private static group(traces: Trace[], pathOf: (t: Trace) => string[]): Variant[] {
    const groups = new Map<string, Group>()
    for (const t of traces) {
      const path = pathOf(t)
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

  /** A A B B A B → A B: a step, or a round of steps, done again at once is counted once */
  private static condense(steps: string[]): string[] {
    const out: string[] = []
    for (const step of steps) {
      out.push(step)
      for (let n = 1; n <= ROUND_MAX && 2 * n <= out.length; n++) {
        let same = true
        for (let k = out.length - n; same && k < out.length; k++) same = out[k] === out[k - n]
        if (!same) continue
        out.length -= n
        n = 0
      }
    }
    return out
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
