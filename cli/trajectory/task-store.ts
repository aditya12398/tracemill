import type { SessionRow } from './session-row'
import type { TaskHistory } from './task-history'
import type { TaskRow } from './task-row'

export interface TaskStore extends TaskHistory {
  /** replaces the session row and every task row of that session, in the caller's transaction or its own */
  replaceSessionTasks(session: SessionRow, tasks: TaskRow[]): void
  /** the stored tasks of a session stay as they are and count as up to date */
  keepTasks(sessionId: string): void
  /** its tasks hold every step, but were sorted by older rules */
  onlyRulesChanged(sessionId: string): boolean
  sessionRow(id: string): SessionRow | null
  tasksOfSession(sessionId: string): TaskRow[]      // started ascending
  countTasks(): number
  /** the case names its steps were logged under; more than one when the session moved between projects */
  casesOfSession(sessionId: string): string[]
  /** sessions that have steps but no session row (an interrupted run), with their case name */
  unindexedSessions(): { case_name: string; session_id: string }[]
}
