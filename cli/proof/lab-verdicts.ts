import type { RunRecord } from '../harness/run-record'
import type { LabHarness } from '../lab/lab-plan'
import { MAX_TRIES } from '../lab/lab-runner'
import type { LabJob } from '../lab/lab-schedule'

export interface LabSides { base: RunRecord[]; other: RunRecord[]; /** runs still to do */ left: number; /** tasks that cannot be judged: they kept breaking without the guard */ dropped: string[] }

/** the runs a verdict may use. A run that broke every time counts as failed with the guard; without it, its task is left out, so breaking never helps the guard */
export class LabVerdicts {
  static of(jobs: LabJob[], base: LabHarness, runs: RunRecord[]): LabSides {
    const tries = new Map<string, RunRecord[]>()
    for (const r of runs) {
      // a run tried again after it broke has a longer id
      const id = r.id.replace(/~r\d+$/, '')
      tries.set(id, [...(tries.get(id) ?? []), r])
    }
    const out: LabSides = { base: [], other: [], left: 0, dropped: [] }
    for (const j of jobs) {
      // a line that carries the id of a run but says it was another setup, model or task is not that run
      const all = (tries.get(j.id) ?? []).filter((r) => r.harnessId === j.harness.id && r.model === j.harness.model && r.taskId === j.task.id)
      const done = all.find((r) => r.passed !== null)
      const isBase = j.harness.id === base.id
      if (done !== undefined) (isBase ? out.base : out.other).push(done)
      else if (all.length < MAX_TRIES) out.left++
      else if (!isBase) out.other.push({ ...all[0]!, passed: false })
      else if (!out.dropped.includes(j.task.id)) out.dropped.push(j.task.id)
    }
    const kept = (r: RunRecord): boolean => !out.dropped.includes(r.taskId)
    return { ...out, base: out.base.filter(kept), other: out.other.filter(kept) }
  }
}
