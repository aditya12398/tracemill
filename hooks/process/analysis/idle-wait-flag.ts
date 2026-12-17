import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

const USER_BEFORE = new Set<ProcessEvent['event_type']>(['agent_return', 'decision'])

export class IdleWaitFlag {
  static find(i: FlagInput): Flag[] {
    const { idleMs: limit, awayMs } = i.config.thresholds
    return i.traces
      .filter((t) => t.level === 'task')
      .flatMap((t) => t.events.slice(1).map((later, k) => ({ earlier: t.events[k], later, trace: t.id })))
      // past awayMs the person had left: nothing was held up
      .filter(({ earlier, later }) => later.ts - earlier.ts > limit && later.ts - earlier.ts <= awayMs)
      .map(({ earlier, later, trace }): Flag => {
        const user = USER_BEFORE.has(earlier.event_type) || later.event_type === 'user_prompt'
        const evidence = [earlier.id, later.id].slice(0, EVIDENCE_MAX)
        return {
          id: `${user ? 'user_wait' : 'idle_wait'}:${trace}:${evidence[0]}`,
          kind: user ? 'user_wait' : 'idle_wait',
          trace_id: trace,
          label: `${earlier.event_type} -> ${later.event_type}`,
          evidence,
          at: later.ts,
          measure: later.ts - earlier.ts,
          unit: 'ms',
        }
      })
  }
}
