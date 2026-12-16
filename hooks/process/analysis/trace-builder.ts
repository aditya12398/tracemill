import type { ProcessEvent } from '../event'

export type CaseLevel = 'run' | 'session' | 'task' | 'agent_run'
export interface Trace { id: string; level: CaseLevel; events: ProcessEvent[] }

export class TraceBuilder {
  static build(events: ProcessEvent[], level: CaseLevel, mergeSessions = false): Trace[] {
    const sorted = [...events].sort(TraceBuilder.order)
    if (level === 'agent_run') return TraceBuilder.byAgent(sorted)
    const groups = new Map<string, ProcessEvent[]>()
    for (const e of sorted) {
      const key = TraceBuilder.keyOf(level, e)
      const list = groups.get(key)
      if (list) list.push(e)
      else groups.set(key, [e])
    }
    const bases = [...groups].map(([id, list]): Trace => ({ id, level, events: list }))
    const traces = mergeSessions && level !== 'run' ? TraceBuilder.mergeOverlapping(bases) : bases
    return traces.sort(TraceBuilder.byStart)
  }

  private static keyOf(level: CaseLevel, e: ProcessEvent): string {
    if (level === 'run') return e.run_id
    if (level === 'session') return e.session_id
    return `${e.session_id}/${e.task_id}`
  }

  private static byAgent(sorted: ProcessEvent[]): Trace[] {
    const groups = new Map<string, ProcessEvent[]>()
    for (const e of sorted) {
      const keys = new Set<string>()
      if (e.actor.agent_id) keys.add(e.actor.agent_id)
      if ((e.event_type === 'agent_spawn' || e.event_type === 'agent_return') && e.agent_id) keys.add(e.agent_id)
      for (const key of keys) {
        const list = groups.get(key)
        if (list) list.push(e)
        else groups.set(key, [e])
      }
    }
    return [...groups].map(([id, list]): Trace => ({ id, level: 'agent_run', events: list })).sort(TraceBuilder.byStart)
  }

  private static mergeOverlapping(bases: Trace[]): Trace[] {
    const byRun = new Map<string, Trace[]>()
    for (const t of bases) {
      const run = t.events[0].run_id
      const list = byRun.get(run)
      if (list) list.push(t)
      else byRun.set(run, [t])
    }
    return [...byRun.values()].flatMap((list) => TraceBuilder.sweep(list))
  }

  private static sweep(list: Trace[]): Trace[] {
    const ordered = [...list].sort(TraceBuilder.byStart)
    const runs: Trace[][] = []
    let end = -Infinity
    for (const t of ordered) {
      const start = t.events[0].ts
      const last = runs[runs.length - 1]
      if (last && start <= end) last.push(t)
      else runs.push([t])
      end = Math.max(end, t.events[t.events.length - 1].ts)
    }
    return runs.map((group) => group.length === 1
      ? group[0]
      : { id: group.map((t) => t.id).join('+'), level: group[0].level, events: group.flatMap((t) => t.events).sort(TraceBuilder.order) })
  }

  private static byStart(a: Trace, b: Trace): number {
    return a.events[0].ts - b.events[0].ts || TraceBuilder.text(a.id, b.id)
  }

  private static order(a: ProcessEvent, b: ProcessEvent): number {
    return a.ts - b.ts || TraceBuilder.text(a.id, b.id)
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
