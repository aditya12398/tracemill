import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'
import type { Rule } from './rule'

export class StopAfterTwoFailures implements Rule {
  readonly id = 'stop-after-two-failures'
  readonly name = 'Stop after two failures'
  readonly builtIn = true

  check(task: ProcessEvent[], _session: ProcessEvent[], mapper: ActivityMapper): string | null {
    const failures = new Map<string, number>()
    let applies = false
    for (const e of task) {
      if (e.event_type !== 'tool_call') continue
      applies = true
      const { group, step } = mapper.map(e)
      const name = `${group}/${step}`
      const have = failures.get(name) ?? 0
      if (have >= 2) return `went a third time at ${step} after two failures`
      failures.set(name, e.outcome.status === 'fail' ? have + 1 : 0)
    }
    return applies ? '' : null
  }
}
