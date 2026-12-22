import { ActivityMapper } from '../../hooks/process/activity-map'
import type { ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { FlagFinder } from '../../hooks/process/analysis/flag-finder'
import type { Flag, FlagInput } from '../../hooks/process/analysis/flags'
import { RunComparison } from '../../hooks/process/analysis/comparison'
import type { RunSummary } from '../../hooks/process/analysis/comparison'
import { ProposalMaker } from '../../hooks/process/analysis/proposals'
import type { Proposal } from '../../hooks/process/analysis/proposals'
import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'

const WHOLE = 'all'

export class CaseAnalysis {
  static flags(events: ProcessEvent[], config: ProcessConfig): Flag[] {
    return FlagFinder.all(CaseAnalysis.input(events, config))
  }

  static proposals(events: ProcessEvent[], config: ProcessConfig, dismissed: string[]): Proposal[] {
    return ProposalMaker.make(CaseAnalysis.flags(events, config), events, dismissed, config)
  }

  /** Summary of the run that holds the case's latest event. */
  static summary(events: ProcessEvent[], config: ProcessConfig): RunSummary {
    // the whole project as one run: its latest run alone can be a single commit
    return RunComparison.summarize(events.map((e) => ({ ...e, run_id: WHOLE })), WHOLE, { mapper: new ActivityMapper(config.mapping), config })
  }

  private static input(events: ProcessEvent[], config: ProcessConfig): FlagInput {
    return {
      traces: [...TraceBuilder.build(events, 'task'), ...TraceBuilder.build(events, 'run')],
      allEvents: events,
      mapper: new ActivityMapper(config.mapping),
      config,
    }
  }
}
