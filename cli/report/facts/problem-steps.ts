import type { FailureModeSummary } from '../report-data'

/** Steps with a problem: each step once, even when two patterns flag it. Overview's link and Causes' total both use it. */
export class ProblemSteps {
  static count(modes: readonly Pick<FailureModeSummary, 'count' | 'stepIds'>[]): number {
    const withIds = modes.every((m) => m.stepIds !== undefined)
    return withIds ? new Set(modes.flatMap((m) => m.stepIds!)).size : modes.reduce((sum, m) => sum + m.count, 0)
  }

  /** true when the rows' counts add up to more than the total, because a step counts under more than one pattern */
  static overlaps(modes: readonly Pick<FailureModeSummary, 'count' | 'stepIds'>[]): boolean {
    return modes.reduce((sum, m) => sum + m.count, 0) > ProblemSteps.count(modes)
  }
}
