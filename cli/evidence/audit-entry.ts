export type AuditStatus = 'ok' | 'no evidence yet' | 'no meaning line'

export interface AuditEntry {
  name: string
  status: AuditStatus
  visible: boolean               // false for every status except 'ok': a block without evidence is not shown
  problems: string[]             // each failed check in words, '' list when ok
}
