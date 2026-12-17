import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'

/** A way of working, checked one task at a time. */
export interface Rule {
  readonly id: string
  readonly name: string
  /** false for one the user wrote */
  readonly builtIn: boolean
  /**
   * null when the rule says nothing about this task; '' when it held; else how it was broken.
   * `task` is in time order; `session` is every earlier event of its session.
   */
  check(task: ProcessEvent[], session: ProcessEvent[], mapper: ActivityMapper): string | null
}
