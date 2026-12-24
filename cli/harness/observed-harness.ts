import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import type { ProcessEvent } from '../../hooks/process/event'
import { Harness } from '../../hooks/process/harness'
import { GapFinder } from '../mining/gap-finder'
import { MistakeMiner } from '../mining/mistake-miner'
import type { HarnessData } from './harness-data'

/** what the everyday logs alone can say about a harness: its repeated mistakes, seen and not proven; the same ones `gaps` prints */
export class ObservedHarness {
  static of(events: ProcessEvent[]): HarnessData | undefined {
    const traces = TraceBuilder.build(events, 'task')
    const steps = MistakeMiner.steps(traces)
    // no replay was made, so there are no runs to name
    const gaps = GapFinder.find(MistakeMiner.mine(traces)).map((g) => ({ ...g, runs: [], stepIds: steps.get(g.signature ?? '') ?? [] }))
    if (gaps.length === 0) return undefined
    return { source: 'recorded', model: ObservedHarness.model(events), harness: ObservedHarness.harness(events), baseline: null, rounds: [], fixes: [], gaps }
  }

  private static model(events: ProcessEvent[]): string {
    const names = ObservedHarness.ranked(events.map((e) => e.actor.model ?? '').filter((m) => m !== '' && m !== '<synthetic>'))
    if (names.length === 0) return 'a model that was not recorded'
    return names.length === 1 ? names[0]! : `several models, mostly ${names[0]}`
  }

  private static harness(events: ProcessEvent[]): string {
    const names = ObservedHarness.ranked(events.map((e) => Harness.of(e)))
    return names.length === 1 ? names[0]! : `several harnesses, mostly ${names[0]}`
  }

  private static ranked(names: string[]): string[] {
    const counts = new Map<string, number>()
    for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([n]) => n)
  }
}
