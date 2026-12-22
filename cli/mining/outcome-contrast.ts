import type { ActivityMapper } from '../../hooks/process/activity-map'
import type { Ending } from '../../hooks/process/analysis/task-endings'
import type { Trace } from '../../hooks/process/analysis/trace-builder'
import { FisherExact } from './fisher-exact'

export interface ContrastPattern { pattern: string; label: string; badWith: number; badTotal: number; goodWith: number; goodTotal: number; p: number; q: number; predictive: boolean }

const MIN_FINISHED = 10
const MIN_PRESENT = 5
const ALPHA = 0.05
const ROW = 3
const LEFT_OUT = 'Commit'
const ABSENT_GROUPS = ['Run tests', 'Read code']

interface Task { bad: boolean; present: Map<string, string> }

/** What goes with failed tasks (corrected or failing) against finished ones (committed). */
export class OutcomeContrast {
  static compare(traces: Trace[], endings: Map<string, Ending>, mapper: ActivityMapper): ContrastPattern[] {
    const tasks: Task[] = []
    for (const t of traces) {
      const ending = endings.get(t.id)
      if (ending === 'corrected' || ending === 'failing') tasks.push({ bad: true, present: OutcomeContrast.patterns(t, mapper) })
      else if (ending === 'committed') tasks.push({ bad: false, present: OutcomeContrast.patterns(t, mapper) })
    }
    const badTotal = tasks.filter((t) => t.bad).length
    const goodTotal = tasks.length - badTotal
    if (badTotal < MIN_FINISHED || goodTotal < MIN_FINISHED) return []

    const labels = new Map<string, string>()
    const withCount = new Map<string, { badWith: number; goodWith: number }>()
    for (const task of tasks) {
      for (const [key, label] of task.present) {
        labels.set(key, label)
        const c = withCount.get(key) ?? { badWith: 0, goodWith: 0 }
        withCount.set(key, c)
        if (task.bad) c.badWith += 1
        else c.goodWith += 1
      }
    }
    const tested = [...withCount].filter(([, c]) => c.badWith + c.goodWith >= MIN_PRESENT).map(([key, c]): ContrastPattern => {
      const p = FisherExact.p(c.badWith, c.goodWith, badTotal - c.badWith, goodTotal - c.goodWith)
      return {
        pattern: key,
        label: labels.get(key) ?? key,
        badWith: c.badWith,
        badTotal,
        goodWith: c.goodWith,
        goodTotal,
        p,
        q: 1,
        predictive: false,
      }
    })
    OutcomeContrast.benjaminiHochberg(tested)
    for (const r of tested) r.predictive = r.q <= ALPHA && r.badWith * goodTotal > r.goodWith * badTotal
    return tested.sort((x, y) => x.q - y.q || x.p - y.p || (x.pattern < y.pattern ? -1 : x.pattern > y.pattern ? 1 : 0))
  }

  /** the patterns a task has, present or absent: a row of 3 or more of one group, a group then directly another, or no group */
  private static patterns(t: Trace, mapper: ActivityMapper): Map<string, string> {
    const groups = t.events.filter((e) => e.event_type === 'tool_call').map((e) => mapper.map(e).group)
    const out = new Map<string, string>()
    for (let i = 0; i < groups.length;) {
      let j = i
      while (j < groups.length && groups[j] === groups[i]) j++
      if (j - i >= ROW && groups[i] !== LEFT_OUT) out.set(`run:${groups[i]}`, `${groups[i]} 3 or more times in a row`)
      i = j
    }
    const merged = groups.filter((g, i) => i === 0 || g !== groups[i - 1])
    for (let k = 0; k + 1 < merged.length; k++) {
      const [a, b] = [merged[k], merged[k + 1]]
      if (a !== LEFT_OUT && b !== LEFT_OUT) out.set(`${a}>${b}`, `${a} then directly ${b}`)
    }
    for (const x of ABSENT_GROUPS) if (!groups.includes(x)) out.set(`no:${x}`, `no ${x}`)
    return out
  }

  /** sets q on each pattern, in place: Benjamini-Hochberg over all tested */
  private static benjaminiHochberg(tests: ContrastPattern[]): void {
    const m = tests.length
    const order = [...tests].sort((x, y) => x.p - y.p)
    let running = 1
    for (let i = m - 1; i >= 0; i--) {
      running = Math.min(running, (order[i].p * m) / (i + 1))
      order[i].q = running
    }
  }
}
