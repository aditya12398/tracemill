export type TaskSet = 'learn' | 'check' | 'sealed'

export interface RunRecord {
  v: 1; id: string; at: number
  harnessId: string; model: string; taskId: string; set: TaskSet; repeat: number
  /** null: the run broke for a reason that is not the harness's (no model, no disk) */
  passed: boolean | null
  tokens: number; durationMs: number
  /** signatures of the mistakes made, in order */
  mistakes: string[]
  codeSteps: number; modelSteps: number
}
