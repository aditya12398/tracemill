/** one task that spent a lot without a yield */
export interface SpendItem {
  sessionId: string
  taskId: string
  label: string
  /** tokens_in + tokens_out over the task's steps */
  tokens: number
  /** duration_ms summed over the task's steps */
  ms: number
  /** known step ids, at most 20 */
  evidence: string[]
}
