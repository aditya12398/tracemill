import { ActivityMapper } from '../../../hooks/process/activity-map'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { FinishedTasks } from './finished-tasks'

export interface DayBar { day: string /* YYYY-MM-DD local */; thinkingMs: number; waitingMs: number; otherMs: number }
export interface ActivityShare { name: string; ms: number; output: number; calls: number; share: number /* 0..1 of the chosen measure */ }
export interface PerFinishedTask { output: number /* total output tokens */; finished: number; perTask: number /* output / finished */; tasks: number; perAnyTask: number /* output / tasks, shown below 5 finished */ }

type Kind = 'thinking' | 'waiting' | 'other'

const WAITING = new Set(['Prompt/prompt', 'Ask user/decision'])
const MODEL_TURN_OR_TOOL = new Set<ProcessEvent['event_type']>(['model_turn', 'tool_call'])

/** Numbers behind the Compare · Cost page. Activity names follow the config passed in (default: shipped config). */
export class CostModel {
  static days(events: ProcessEvent[], from: number, to: number, config: ProcessConfig = DEFAULT_CONFIG): DayBar[] {
    const bars = new Map<string, DayBar>()
    const last = CostModel.startOfDay(to)
    for (let cur = CostModel.startOfDay(from); cur <= last; cur.setUTCDate(cur.getUTCDate() + 1)) {
      const day = CostModel.dayKey(cur)
      bars.set(day, { day, thinkingMs: 0, waitingMs: 0, otherMs: 0 })
    }
    for (const e of events) {
      if (e.ts < from || e.ts > to) continue
      const bar = bars.get(CostModel.dayKey(new Date(e.ts)))
      if (!bar) continue
      const ms = Math.max(0, e.duration_ms)
      const kind = CostModel.kind(e, config)
      if (kind === 'thinking') bar.thinkingMs += ms
      else if (kind === 'waiting') bar.waitingMs += ms
      else bar.otherMs += ms
    }
    return [...bars.values()]
  }

  static activities(events: ProcessEvent[], measure: 'time' | 'output' | 'calls', by: 'activity' | 'stage' | 'agent' | 'model', config: ProcessConfig = DEFAULT_CONFIG): ActivityShare[] {
    const rows = new Map<string, ActivityShare>()
    for (const e of events) {
      const name = CostModel.groupKey(e, by, config)
      const row = rows.get(name) ?? { name, ms: 0, output: 0, calls: 0, share: 0 }
      row.ms += Math.max(0, e.duration_ms)
      row.output += e.tokens.output
      const t = e.tokens
      if (t.input + t.output + t.cache_read + t.cache_write > 0 || MODEL_TURN_OR_TOOL.has(e.event_type)) row.calls += 1
      rows.set(name, row)
    }
    const value = (r: ActivityShare): number => (measure === 'time' ? r.ms : measure === 'output' ? r.output : r.calls)
    const list = [...rows.values()]
    const total = list.reduce((sum, r) => sum + value(r), 0)
    for (const r of list) r.share = total === 0 ? 0 : value(r) / total
    return list.sort((a, b) => value(b) - value(a) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  }

  /** time between one step ending and the next starting, per session, with nothing logged: you away, or the agent idle. No share counts it. */
  static pausesMs(events: ProcessEvent[]): number {
    const bySession = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const list = bySession.get(e.session_id)
      if (list) list.push(e)
      else bySession.set(e.session_id, [e])
    }
    let total = 0
    for (const list of bySession.values()) {
      const sorted = [...list].sort((a, b) => a.ts - b.ts)
      let end = -Infinity
      for (const e of sorted) {
        if (end !== -Infinity && e.ts > end) total += e.ts - end
        end = Math.max(end, e.ts + Math.max(0, e.duration_ms))
      }
    }
    return total
  }

  /** null only when there are no tasks; finished counts tasks as the score does */
  static perFinishedTask(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): PerFinishedTask | null {
    const tasks = new Set(events.map((e) => TaskTags.key(e)))
    if (tasks.size === 0) return null
    const finished = FinishedTasks.count(events, config)
    const output = events.reduce((sum, e) => sum + e.tokens.output, 0)
    return { output, finished, perTask: finished === 0 ? 0 : output / finished, tasks: tasks.size, perAnyTask: output / tasks.size }
  }

  private static kind(e: ProcessEvent, config: ProcessConfig): Kind {
    if (WAITING.has(CostModel.activity(e, config))) return 'waiting'
    if (e.event_type === 'model_turn') return 'thinking'
    return 'other'
  }

  private static groupKey(e: ProcessEvent, by: 'activity' | 'stage' | 'agent' | 'model', config: ProcessConfig): string {
    if (by === 'activity') return CostModel.activity(e, config)
    if (by === 'stage') return e.stage
    if (by === 'agent') return e.actor.agent_type || 'main'
    return e.actor.model || 'unknown'
  }

  private static activity(e: ProcessEvent, config: ProcessConfig): string {
    const a = ActivityMapper.shared(config.mapping).map(e)
    return `${a.group}/${a.step}`
  }

  private static startOfDay(ms: number): Date {
    const d = new Date(ms)
    d.setUTCHours(0, 0, 0, 0)
    return d
  }

  private static dayKey(d: Date): string {
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
}
