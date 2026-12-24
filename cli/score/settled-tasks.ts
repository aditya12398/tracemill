import type { SettledBy } from '../report/task-settling'

/** Success of one scope, by who decided each task it looks at */
export interface SettledTasks {
  /** mark + logs + judge is the axis's n; open tasks are left out of Success */
  counts: Record<SettledBy, number>
  /** ids of the tasks on which the judge does not agree with the mark or the logs that decided them */
  disagreements: string[]
}
