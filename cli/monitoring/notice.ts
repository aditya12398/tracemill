export type NoticeSource = 'ingest' | 'judge'

export interface Notice {
  source: NoticeSource
  at: number
  /** Plain sentence, at most 300 code points, redacted */
  message: string
}
