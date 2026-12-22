import type { ProcessEvent } from '../../hooks/process/event'
import type { Trace } from '../../hooks/process/analysis/trace-builder'
import { JudgeText } from '../judge/judge-text'
import { StepSignature } from './step-signature'

export interface Routine { steps: string[]; label: string; tasksHit: number; occurrences: number; tokensPerRun: number; evidence: string[] }

export interface RoutineOptions { minTasks?: number; minLength?: number; maxLength?: number }

const LIST_MAX = 20
const EVIDENCE_MAX = 20

/** commands that look around, or that run code written for the moment: they do not make a routine */
const LOOKING = new Set(['cat', 'sed', 'awk', 'grep', 'rg', 'ls', 'head', 'tail', 'find', 'wc', 'echo', 'printf', 'cd', 'pwd', 'sort', 'which', 'stat', 'file', 'tree', 'diff', 'jq', 'sleep', 'for', 'while', 'if', 'python', 'python3', 'node', 'bash', 'sh'])
const DOING_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const LOOKING_GIT = new Set(['status', 'log', 'diff', 'show', 'branch', ''])

interface Step { sig: string; tokens: number; id: string; run: number }
interface Found { steps: string[]; tasksHit: number; perRun: number[]; evidence: string[] }

export class RoutineMiner {
  /** closed sequences of successful tool calls seen in at least `minTasks` tasks, highest tasks times median tokens first */
  static mine(traces: Trace[], opts: RoutineOptions = {}): Routine[] {
    const minTasks = opts.minTasks ?? 3
    const minLength = opts.minLength ?? 3
    const maxLength = opts.maxLength ?? 10
    const found = new Map<string, Found>()
    for (const t of traces) RoutineMiner.addTask(found, t, minLength, maxLength)
    const candidates = new Map([...found].filter(([, f]) => f.tasksHit >= minTasks && RoutineMiner.doing(f.steps) >= 2))
    const closed = RoutineMiner.closed(candidates, minLength)
    return [...closed]
      .map(([, f]): Routine => {
        const tokensPerRun = RoutineMiner.median(f.perRun)
        return {
          steps: f.steps,
          label: JudgeText.clean(f.steps.map((s) => StepSignature.label(s)).join(', ')),
          tasksHit: f.tasksHit,
          occurrences: f.perRun.length,
          tokensPerRun,
          evidence: f.evidence.slice(0, EVIDENCE_MAX),
        }
      })
      .sort((x, y) => y.tasksHit * y.tokensPerRun - x.tasksHit * x.tokensPerRun || y.tasksHit - x.tasksHit || (x.label < y.label ? -1 : x.label > y.label ? 1 : 0))
      .slice(0, LIST_MAX)
  }

  private static addTask(found: Map<string, Found>, t: Trace, minLength: number, maxLength: number): void {
    const steps = RoutineMiner.steps([...t.events].sort((a, b) => a.ts - b.ts))
    const byKey = new Map<string, number[]>()
    for (let i = 0; i < steps.length; i++) {
      for (let len = minLength; len <= maxLength && i + len <= steps.length; len++) {
        if (steps[i + len - 1].run !== steps[i].run) break
        const key = JSON.stringify(steps.slice(i, i + len).map((s) => s.sig))
        const list = byKey.get(key)
        if (list) list.push(i)
        else byKey.set(key, [i])
      }
    }
    for (const [key, starts] of byKey) {
      const len = JSON.parse(key).length as number
      const chosen: number[] = []
      let free = 0
      for (const start of starts) {
        if (start < free) continue
        chosen.push(start)
        free = start + len
      }
      const f = found.get(key) ?? { steps: JSON.parse(key) as string[], tasksHit: 0, perRun: [], evidence: [] }
      found.set(key, f)
      f.tasksHit += 1
      for (const start of chosen) {
        f.perRun.push(steps.slice(start, start + len).reduce((sum, s) => sum + s.tokens, 0))
        f.evidence.push(steps[start].id)
      }
    }
  }

  /** how many different steps change or check something */
  private static doing(steps: string[]): number {
    return new Set(steps.filter((s) => {
      const [tool = '', head = '', sub = ''] = s.split('|')
      if (tool !== 'Bash') return DOING_TOOLS.has(tool)
      return head !== '' && !LOOKING.has(head) && !(head === 'git' && LOOKING_GIT.has(sub))
    })).size
  }

  /** successful tool calls in order; a failure or an unknown outcome starts a new run */
  private static steps(events: ProcessEvent[]): Step[] {
    const out: Step[] = []
    let run = 0
    let open = false
    for (const e of events) {
      if (e.event_type !== 'tool_call') continue
      if (e.outcome.status !== 'ok' || e.friction_kind !== undefined) {
        open = false
        run += 1
        continue
      }
      if (!open) {
        run += 1
        open = true
      }
      const sig = StepSignature.of(e)
      const tokens = e.tokens.input + e.tokens.output
      const last = out[out.length - 1]
      // the same step again is still that step
      if (last !== undefined && last.run === run && last.sig === sig) last.tokens += tokens
      else out.push({ sig, tokens, id: e.id, run })
    }
    return out
  }

  /** drops a sequence that sits inside a longer kept one seen in the same number of tasks */
  private static closed(candidates: Map<string, Found>, minLength: number): Map<string, Found> {
    const dropped = new Set<string>()
    for (const f of candidates.values()) {
      const n = f.steps.length
      for (let i = 0; i < n; i++) {
        for (let j = i + minLength; j <= n; j++) {
          if (j - i >= n) continue
          const key = JSON.stringify(f.steps.slice(i, j))
          const inner = candidates.get(key)
          if (inner && inner.tasksHit === f.tasksHit) dropped.add(key)
        }
      }
    }
    return new Map([...candidates].filter(([key]) => !dropped.has(key)))
  }

  private static median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    if (sorted.length === 0) return 0
    return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
  }
}
