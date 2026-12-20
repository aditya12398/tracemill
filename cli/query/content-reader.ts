/** optional free text: shown only when content capture is on */
export interface ContentReader {
  readonly enabled: boolean
  /** the column or table exists, so the key belongs in the row */
  readonly promptAvailable: boolean
  readonly thinkingAvailable: boolean
  /** taskId is the task table id: `<session>/<task>` */
  promptHead(taskId: string): string | null
  thinking(stepId: string): string | null
}
