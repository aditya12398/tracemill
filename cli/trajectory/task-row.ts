import type { ProblemClass } from '../../hooks/process/analysis/problem-classifier'
import type { TaskMode } from './task-mode'

export interface TaskRow {
  id: string                       // `${session_id}/${task_id}`
  session_id: string
  task_id: string
  case_name: string
  prompt_head: string              // first 80 code points of the request, '' when none
  started: number
  ended: number
  type_tag: ProblemClass
  type_reason: string
  mode: TaskMode
  outcome: 'corrected' | 'failing' | 'committed' | 'passed' | 'none'
  finished: boolean
  steps_to_finish: number          // -1 when the task did not finish
  step_count: number               // tool_call events
  failed_steps: number             // tool_call events with outcome fail
  commit_count: number
  edit_count: number               // tool calls in the 'Edit code' or 'Edit test' group
  corrections: number
  loops: number
  rework: number
  tokens_in: number
  tokens_out: number
  cache_read: number
  cache_write: number
  wall_ms: number                  // ended - started
  active_ms: number                // sum of duration_ms
}
