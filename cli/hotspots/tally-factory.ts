import type { FileBreakdown, FileTally, SignalCount } from './hotspot-types'

/** empty tallies and breakdowns */
export class TallyFactory {
  static signal(): SignalCount {
    return { count: 0, evidence: [] }
  }

  static breakdown(): FileBreakdown {
    return {
      loops: TallyFactory.signal(), rework: TallyFactory.signal(), failedTests: TallyFactory.signal(),
      toolErrors: TallyFactory.signal(), corrections: TallyFactory.signal(), reverts: TallyFactory.signal(),
      edits: { total: 0, churn: 0, evidence: [] },
      testOutcome: { last: 'none', evidence: [] },
    }
  }

  static tally(): FileTally {
    return { touches: 0, troubleEvents: 0, ms: 0, tokens: 0, breakdown: TallyFactory.breakdown(), taskIds: new Set() }
  }
}
