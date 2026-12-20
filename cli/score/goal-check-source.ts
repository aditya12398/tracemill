export interface GoalCheckSource {
  /** counts of the AI check's answers for one task (taskId is task.id); null when there are none */
  verdictsFor(taskId: string): { yes: number; no: number; unsure: number } | null
  /** null when no judge is configured */
  judgeId(): string | null
}
