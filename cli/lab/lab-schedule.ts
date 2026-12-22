import { createHash } from 'node:crypto'

import { Mulberry32 } from '../hotspots/mulberry32'
import type { LabHarness, LabPlan, LabTask } from './lab-plan'

export interface LabJob { id: string; task: LabTask; harness: LabHarness; repeat: number }

/** the order of the runs: by repeat, then tasks and harnesses shuffled with the seed; a stop leaves whole pairs */
export class LabSchedule {
  static jobs(plan: LabPlan): LabJob[] {
    const rng = new Mulberry32(plan.seed)
    const jobs: LabJob[] = []
    for (let repeat = 1; repeat <= plan.repeats; repeat++) {
      for (const task of LabSchedule.shuffle(plan.tasks, rng)) {
        for (const harness of LabSchedule.shuffle(plan.harnesses, rng)) {
          jobs.push({ id: `${harness.id}~${task.id}~${repeat}~${LabSchedule.hash(task, harness)}`, task, harness, repeat })
        }
      }
    }
    return jobs
  }

  private static hash(task: LabTask, harness: LabHarness): string {
    return createHash('sha1').update(JSON.stringify([task.prompt, harness.command, task.check, harness.model, task.protect, harness.env, ...(harness.guard === undefined ? [] : [harness.guard])])).digest('hex').slice(0, 8)
  }

  private static shuffle<T>(items: T[], rng: Mulberry32): T[] {
    const a = [...items]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1))
      const tmp = a[i]
      a[i] = a[j]
      a[j] = tmp
    }
    return a
  }
}
