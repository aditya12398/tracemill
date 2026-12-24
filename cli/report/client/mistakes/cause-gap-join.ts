import type { ProcessEvent } from '../../../../hooks/process/event'
import { FailureEcho } from '../../../../hooks/process/failure-echo'
import { StepSignature } from '../../../mining/step-signature'
import type { FailureModeSummary } from '../../report-data'
import type { HarnessGap } from '../harness/harness-data'

export interface Entry {
  cause: FailureModeSummary | null
  gap: HarnessGap | null
  /** gaps with every failed call already under this cause: named in its side panel, not listed on their own */
  covered: HarnessGap[]
}
interface Pair { cause: FailureModeSummary; gap: HarnessGap; steps: number }

/**
 * One entry per mistake. A gap that says which calls failed goes under a cause only when that cause holds them all.
 * On older data, which does not say, a cause and a gap are the same mistake when a step of the cause has the gap's step signature.
 */
export class CauseGapJoin {
  /** most lost time first, then most tasks hit; each cause and each gap appears once */
  static of(causes: FailureModeSummary[], gaps: HarnessGap[], events: ProcessEvent[]): Entry[] {
    const byId = new Map(events.map((e) => [e.id, e]))
    const joined = new Map<FailureModeSummary, HarnessGap>()
    const taken = new Set<HarnessGap>()
    const under = new Map(causes.map((cause) => [cause, gaps.filter((gap) => CauseGapJoin.covers(cause, gap))]))
    const covered = new Set([...under.values()].flat())
    for (const p of CauseGapJoin.pairs(causes, gaps.filter((gap) => gap.stepIds === undefined), byId)) {
      if (joined.has(p.cause) || taken.has(p.gap)) continue
      joined.set(p.cause, p.gap)
      taken.add(p.gap)
    }
    const entries: Entry[] = [
      ...causes.map((cause): Entry => ({ cause, gap: joined.get(cause) ?? null, covered: under.get(cause)! })),
      ...gaps.filter((gap) => !taken.has(gap) && !covered.has(gap)).map((gap): Entry => ({ cause: null, gap, covered: [] })),
    ]
    return entries
      .map((entry) => ({ entry, tasks: CauseGapJoin.tasks(entry, byId) }))
      // a gap alone has no measured time: -1 puts it after a measured 0
      .sort((a, b) => (b.entry.cause?.lostMs ?? -1) - (a.entry.cause?.lostMs ?? -1) || b.tasks - a.tasks)
      .map((x) => x.entry)
  }

  /** every failed call of the gap is a step of the cause */
  private static covers(cause: FailureModeSummary, gap: HarnessGap): boolean {
    if (!gap.stepIds?.length) return false
    const steps = new Set((cause.stepIds ?? []).map(FailureEcho.callId))
    return gap.stepIds.every((id) => steps.has(FailureEcho.callId(id)))
  }

  /** every cause and gap that share steps, the strongest first */
  private static pairs(causes: FailureModeSummary[], gaps: HarnessGap[], byId: Map<string, ProcessEvent>): Pair[] {
    const bySignature = new Map<string, HarnessGap[]>()
    for (const gap of gaps) {
      const signature = CauseGapJoin.step(gap)
      if (signature === '') continue
      const list = bySignature.get(signature)
      if (list) list.push(gap)
      else bySignature.set(signature, [gap])
    }
    const out: Pair[] = []
    for (const cause of causes) {
      const steps = new Map<HarnessGap, number>()
      for (const e of CauseGapJoin.calls(cause, byId)) {
        for (const gap of bySignature.get(StepSignature.of(e)) ?? []) steps.set(gap, (steps.get(gap) ?? 0) + 1)
      }
      for (const [gap, n] of steps) out.push({ cause, gap, steps: n })
    }
    return out.sort((a, b) => b.steps - a.steps || a.cause.id.localeCompare(b.cause.id) || a.gap.id.localeCompare(b.gap.id))
  }

  /** the step part of `kind|tool|head|sub|ext[|errorKind]`; '' on older data */
  private static step(gap: HarnessGap): string {
    return gap.signature?.split('|').slice(1, 5).join('|') ?? ''
  }

  private static tasks({ cause, gap }: Entry, byId: Map<string, ProcessEvent>): number {
    if (gap !== null) return gap.tasksHit
    return new Set(cause === null ? [] : CauseGapJoin.calls(cause, byId).map((e) => e.task_id)).size
  }

  /** the cause's steps, each call once: a friction echo (`<callId>:err`) stands for its call */
  private static calls(cause: FailureModeSummary, byId: Map<string, ProcessEvent>): ProcessEvent[] {
    const events = (cause.stepIds ?? []).map((id) => byId.get(FailureEcho.callId(id)) ?? byId.get(id))
    return [...new Set(events.filter((e) => e !== undefined))]
  }
}
