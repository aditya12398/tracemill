import type { QueryOptions } from './query-types'

/** the where-clause for the step filters, bound parameters only; `alias` names the step table */
export class StepFilter {
  static where(o: QueryOptions, alias = 's'): { sql: string; params: string[] } {
    const sql: string[] = []
    const params: string[] = []
    if (o.project !== undefined) { sql.push(`${alias}.case_name = ?`); params.push(o.project) }
    if (o.session !== undefined) { sql.push(`${alias}.session_id = ?`); params.push(o.session) }
    if (o.mode !== undefined) { sql.push(`${alias}.failure_mode_id = ?`); params.push(o.mode) }
    if (o.file !== undefined) { sql.push(`${alias}.id IN (SELECT step_id FROM step_file WHERE path = ?)`); params.push(o.file) }
    return { sql: sql.length === 0 ? '' : ` AND ${sql.join(' AND ')}`, params }
  }
}
