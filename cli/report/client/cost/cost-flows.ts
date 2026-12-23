import { ActiveTime } from '../../../../hooks/process/analysis/active-time'
import { TaskProfiler } from '../../../../hooks/process/analysis/task-profiler'
import { TaskTags } from '../../../../hooks/process/analysis/task-tags'
import type { ProcessConfig } from '../../../../hooks/process/config'
import type { ProcessEvent } from '../../../../hooks/process/event'
import { COST_WORDS as W, type CostView } from '../words/cost-words'

/** one task's share of one activity: the unit every node and band adds up */
export interface FlowRecord { task: string; path: [string, string, string]; v: number }
export interface FlowNode { id: string; label: string; tone: string; value: number }
export interface FlowTask { key: string; name: string; firstEventId: string; failing: boolean; finished: boolean; total: number }
export interface RawFlow { task: string; activity: string; v: number }
export interface TimeExtras { youMs: number; activeDays: number; pausesN: number; pausesMs: number; idleMs: number }

export interface CostFlowSet {
  view: CostView
  total: number
  columns: [FlowNode[], FlowNode[], FlowNode[]]
  records: FlowRecord[]
  /** every task in range, with or without any tokens or time */
  tasks: FlowTask[]
  loopRuns: number
  loopFails: number
  time?: TimeExtras
}

const MERGED = 'merged'
/** activities under this share of the total join into one node */
const SMALL = 0.03
/** a rounding allowance: the flows must add up to the total within this */
const SLACK = 0.5

const TONES: Record<string, string> = { you: 'ink', Build: 'accent', Test: 'edge', Fix: 'warn', Explore: 'muted', Ship: 'end' }

/**
 * The three-column flows behind Work › Cost: activity → whether a step kept failing → whether the task finished.
 * Tokens are output tokens, charged to the stage of the step that wrote them. Time is ActiveTime, each counted gap
 * charged to the step that was running in it (the session's previous event), so the tasks add up to Overview's active time.
 */
export class CostFlows {
  static tokens(events: ProcessEvent[], config: ProcessConfig): CostFlowSet {
    const sorted = [...events].sort((a, b) => a.ts - b.ts)
    const tasks = CostFlows.taskFacts(sorted, config)
    const raw: RawFlow[] = []
    let total = 0
    for (const e of sorted) {
      const out = e.tokens.output
      if (!(out > 0)) continue
      total += out
      raw.push({ task: TaskTags.key(e), activity: CostFlows.stageId(e.stage), v: out })
    }
    return CostFlows.assemble('tokens', raw, tasks, total, config)
  }

  static time(events: ProcessEvent[], config: ProcessConfig): CostFlowSet {
    const sorted = [...events].sort((a, b) => a.ts - b.ts)
    const tasks = CostFlows.taskFacts(sorted, config)
    const idleMs = config.thresholds.idleMs
    const clock = new ActiveTime(idleMs)
    const prev = new Map<string, ProcessEvent>()
    const raw: RawFlow[] = []
    const days = new Set<string>()
    let youMs = 0
    let pausesN = 0
    let pausesMs = 0
    for (const e of sorted) {
      const gap = clock.gap(e)
      const worked = clock.worked(e, gap)
      const p = prev.get(e.session_id)
      prev.set(e.session_id, e)
      if (!p) continue
      if (worked === 0 && gap > idleMs && !ActiveTime.startsRequest(e)) {
        pausesN += 1
        pausesMs += gap
      }
      if (worked <= 0) continue
      const you = p.event_type === 'user_prompt' || p.event_type === 'decision'
      if (you) youMs += worked
      raw.push({ task: TaskTags.key(p), activity: you ? 'you' : CostFlows.stageId(p.stage), v: worked })
      days.add(new Date(p.ts).toISOString().slice(0, 10))
    }
    const set = CostFlows.assemble('time', raw, tasks, CostFlows.activeTime(sorted, idleMs), config)
    set.time = { youMs, activeDays: days.size, pausesN, pausesMs, idleMs }
    return set
  }

  /** active time as Overview counts it, on its own clock: the figure the time flows must add up to */
  static activeTime(sorted: ProcessEvent[], idleMs: number): number {
    const clock = new ActiveTime(idleMs)
    let total = 0
    for (const e of sorted) total += Math.max(0, clock.worked(e, clock.gap(e)))
    return total
  }

  /** builds the columns from the raw flows; throws when they do not add up to the total */
  static assemble(view: CostView, raw: RawFlow[], tasks: FlowTask[], total: number, config: Pick<ProcessConfig, 'thresholds'>): CostFlowSet {
    const sum = raw.reduce((a, r) => a + r.v, 0)
    if (Math.abs(sum - total) > SLACK) {
      throw new Error(view === 'time'
        ? `the tasks' time (${sum} ms) does not add up to active time (${total} ms)`
        : `the tasks' tokens (${sum}) do not add up to the total (${total})`)
    }
    const byTask = new Map(tasks.map((t) => [t.key, t]))
    for (const t of tasks) t.total = 0
    const byActivity = new Map<string, number>()
    for (const r of raw) byActivity.set(r.activity, (byActivity.get(r.activity) ?? 0) + r.v)
    const small = [...byActivity.entries()].filter(([, v]) => total > 0 && v / total < SMALL).sort((a, b) => b[1] - a[1])
    const merge = small.length > 1 ? new Set(small.map(([id]) => id)) : new Set<string>()

    const cells = new Map<string, FlowRecord>()
    for (const r of raw) {
      const task = byTask.get(r.task) ?? CostFlows.unknownTask(r.task, byTask, tasks)
      task.total += r.v
      const activity = merge.has(r.activity) ? MERGED : r.activity
      const path: [string, string, string] = [activity, task.failing ? 'loop' : 'ok', task.finished ? 'fin' : 'not']
      const key = `${r.task}\u0000${activity}`
      const cell = cells.get(key)
      if (cell) cell.v += r.v
      else cells.set(key, { task: r.task, path, v: r.v })
    }
    const records = [...cells.values()]

    const activities: FlowNode[] = [...byActivity.entries()]
      .filter(([id]) => !merge.has(id))
      .map(([id, value]) => ({ id, label: W.stageName(id), tone: TONES[id] ?? 'muted', value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    if (merge.size > 0) {
      activities.push({ id: MERGED, label: W.joinNames(small.map(([id]) => W.stageName(id))), tone: 'muted', value: small.reduce((a, [, v]) => a + v, 0) })
    }
    const node = (col: 1 | 2, id: string, tone: string): FlowNode =>
      ({ id, label: W.taskNode(id), tone, value: records.filter((r) => r.path[col] === id).reduce((a, r) => a + r.v, 0) })
    return {
      view,
      total,
      columns: [activities, [node(1, 'ok', 'node'), node(1, 'loop', 'warn')], [node(2, 'fin', 'good'), node(2, 'not', 'bad')]],
      records,
      tasks,
      loopRuns: config.thresholds.loopCount,
      loopFails: config.thresholds.loopFailures,
    }
  }

  /** one task per TaskTags key: its name, whether it finished (the one rule every page uses), whether a step kept failing */
  static taskFacts(sorted: ProcessEvent[], config: ProcessConfig): FlowTask[] {
    const profiles = new Map(TaskProfiler.of(sorted, config).map((p) => [p.key, p]))
    const tasks = new Map<string, FlowTask & { runs: Map<string, [number, number]>; prompt: string }>()
    for (const e of sorted) {
      const key = TaskTags.key(e)
      let t = tasks.get(key)
      if (!t) {
        t = { key, name: '', firstEventId: e.id, failing: false, finished: profiles.get(key)?.finished === true, total: 0, runs: new Map(), prompt: '' }
        tasks.set(key, t)
      }
      if (!t.prompt && e.event_type === 'user_prompt' && e.intent) t.prompt = e.intent
      if (e.event_type !== 'tool_call') continue
      const run = `${e.raw_tool}|${e.command_head}`
      const counts = t.runs.get(run) ?? [0, 0]
      counts[0] += 1
      if (e.outcome.status === 'fail') counts[1] += 1
      t.runs.set(run, counts)
    }
    const { loopCount, loopFailures } = config.thresholds
    return [...tasks.values()].map((t) => ({
      key: t.key,
      name: CostFlows.taskName(profiles.get(t.key)?.request || t.prompt || t.key),
      firstEventId: t.firstEventId,
      failing: [...t.runs.values()].some(([n, f]) => n >= loopCount && f >= loopFailures),
      finished: t.finished,
      total: 0,
    }))
  }

  /** a request as a name: a follow-up's leading "and" dropped, as the board writes it */
  static taskName(request: string): string {
    return request.trim().replace(/^and\s+/i, '')
  }

  /** Explore and Plan are one activity, "exploring and planning" */
  static stageId(stage: string): string {
    return stage === 'Plan' ? 'Explore' : stage
  }

  private static unknownTask(key: string, byTask: Map<string, FlowTask>, tasks: FlowTask[]): FlowTask {
    const t: FlowTask = { key, name: key, firstEventId: '', failing: false, finished: false, total: 0 }
    byTask.set(key, t)
    tasks.push(t)
    return t
  }
}
