import type { ActivityMapper } from '../activity-map'
import type { Trace } from './trace-builder'
import { Variants } from './variants'

/** Which tasks went round again: changed code after testing and tested again, or only ran the tests again. */
export class TaskRounds {
  static say(traces: Trace[], mapper: ActivityMapper): string {
    let fixed = 0
    let rerun = 0
    for (const t of traces) {
      const steps = Variants.keySteps(t, mapper)
      const first = steps.indexOf('Test')
      if (first < 0) continue
      const change = steps.indexOf('Change', first)
      if (change >= 0 && steps.indexOf('Test', change) >= 0) fixed += 1
      else if (steps.indexOf('Test', first + 1) >= 0) rerun += 1
    }
    const tasks = (n: number): string => `${n} ${n === 1 ? 'task' : 'tasks'}`
    return [fixed && `fix, test again in ${tasks(fixed)}`, rerun && `tests rerun in ${tasks(rerun)}`].filter(Boolean).join(' · ') || 'none'
  }
}
