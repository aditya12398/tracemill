import { FLOW_STEP_ORDER } from '../words/flow-words'
import type { FlowStepSummary, WorkFlowData } from '../work-flow-model'
import type { HarnessFix } from './harness-data'

export interface VanishedLoop {
  from: string
  to: string
  before: number
  after: number
}

export interface AlignedProcess {
  before: WorkFlowData
  after: WorkFlowData
  /** loop band share in percent, null when that side has no band */
  loopShare: { before: number | null; after: number | null }
  /** back edges present before and absent (or under half the count) after */
  vanished: VanishedLoop[]
}

/** Puts two Flow maps on the same boxes, and finds what the harness removed or turned into code. */
export class ProcessCompare {
  static align(before: WorkFlowData, after: WorkFlowData): AlignedProcess {
    const ids = new Set<string>([...before.steps.map((s) => s.id), ...after.steps.map((s) => s.id)])
    const order = [...FLOW_STEP_ORDER].filter((id) => ids.has(id))
    for (const id of ids) if (!order.includes(id as typeof order[number])) order.push(id as typeof order[number])
    const fill = (d: WorkFlowData): WorkFlowData => ({
      ...d,
      steps: order.map((id) => d.steps.find((s) => s.id === id) ?? ProcessCompare.empty(id)),
    })
    return {
      before: fill(before),
      after: fill(after),
      loopShare: { before: before.loopBand?.sharePct ?? null, after: after.loopBand?.sharePct ?? null },
      vanished: ProcessCompare.vanished(before, after),
    }
  }

  private static empty(id: string): FlowStepSummary {
    return {
      id, label: id, count: 0, avgMs: 0, totalMs: 0, timeShare: 0, sharePct: 0, level: 'low', failed: 0, loops: 0, tokensOut: 0,
      events: [], intents: [], failedItems: [], paths: [], findings: [],
    }
  }

  private static vanished(before: WorkFlowData, after: WorkFlowData): VanishedLoop[] {
    const out: VanishedLoop[] = []
    for (const e of before.edges) {
      if (!e.back) continue
      const now = after.edges.find((x) => x.back && x.from === e.from && x.to === e.to)?.count ?? 0
      if (now * 2 < e.count) out.push({ from: e.from, to: e.to, before: e.count, after: now })
    }
    return out.sort((a, b) => b.before - a.before || a.from.localeCompare(b.from))
  }

  /**
   * Steps that run as code now. Rule: an enforced fix of level 3 or more, gap 'tool' (a guard only checks a step, it does not do it), whose title
   * (lowercased, not a refusal such as "no edits") holds every stem of the step's key words.
   */
  static codeSteps(fixes: HarnessFix[], steps: string[]): string[] {
    const stems: Record<string, string[]> = {
      'Reads code': ['read'], Plans: ['plan'], 'Edits code': ['edit'], 'Runs tests': ['run', 'test'], Fixes: ['fix'], Commits: ['commit'],
    }
    const code = fixes.filter((f) => f.status === 'enforced' && f.level >= 3 && f.gap === 'tool')
    return steps.filter((step) => {
      const need = stems[step]
      if (!need) return false
      return code.some((f) => {
        const t = f.title.toLowerCase()
        return !/\bno\b/.test(t) && need.every((s) => t.includes(s))
      })
    })
  }
}
