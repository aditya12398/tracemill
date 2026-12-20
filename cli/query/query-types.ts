export type QueryKind = 'score' | 'failures' | 'hotspots' | 'steps'
export interface EvidenceRef { step_id: string; src_file: string; src_offset: number }
export type FieldValue = string | number | boolean | null
/** evidence holds at most 5 refs */
export interface QueryRow { fields: Record<string, FieldValue>; evidence: EvidenceRef[]; evidence_total: number }
export interface QueryOptions {
  project?: string; session?: string; file?: string; mode?: string
  /** score only, default 'project' */
  scope?: 'session' | 'project' | 'week'
  /** hotspots only, default 'all' */
  window?: 'all' | '30d'
  /** 1..1000, default 50 */
  limit: number
}
export interface QueryAnswer {
  kind: QueryKind
  columns: string[]
  rows: QueryRow[]
  /** rows that match, before the cut */
  total: number
  /** true when rows.length < total */
  cut: boolean
  note: string | null
  /** whether prompt text and thinking are included */
  content: 'on' | 'off'
  /** plain-text warnings, e.g. low confidence */
  notices: string[]
}
export const MAX_EVIDENCE = 5
