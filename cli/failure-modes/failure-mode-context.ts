import { ActivityMapper } from '../../hooks/process/activity-map'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { FlagFinder } from '../../hooks/process/analysis/flag-finder'
import type { Flag } from '../../hooks/process/analysis/flags'
import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import type { StepRow } from '../trajectory/step-row'
import { StepEventAdapter } from './step-event-adapter'

/** the events and the existing flags of one session, built once and read by every rule */
export class FailureModeContext {
  readonly events: ProcessEvent[]
  readonly flags: Flag[]

  private constructor(events: ProcessEvent[], flags: Flag[]) {
    this.events = events
    this.flags = flags
  }

  static build(rows: StepRow[], config: ProcessConfig = DEFAULT_CONFIG): FailureModeContext {
    const events = StepEventAdapter.toEvents(rows)
    const traces = [...TraceBuilder.build(events, 'task'), ...TraceBuilder.build(events, 'run')]
    const flags = FlagFinder.all({ traces, allEvents: events, mapper: new ActivityMapper(config.mapping), config })
    return new FailureModeContext(events, flags)
  }
}
