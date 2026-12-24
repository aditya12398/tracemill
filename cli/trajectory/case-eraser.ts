import type { Database } from 'bun:sqlite'

export interface CaseErasure {
  counts: Record<string, number>
  keptMarks: number
}

export interface CaseEraserOptions {
  /** Root folder containing case event folders; used to match ingest_cursor rows */
  eventsRoot?: string
}

/** Global user-owned tables that must never be deleted by per-case erasure */
export const PROTECTED_TABLES = new Set<string>(['marked_step'])

/** Safe SQLite parameter chunk size (well under SQLITE_MAX_VARIABLE_NUMBER) */
const ID_CHUNK = 500

interface CaseKeys {
  caseName: string
  folderPrefix: string | null
  sessionIds: string[]
  stepIds: string[]
  taskIds: string[]
  /** `<session>/<task>`: a task id alone repeats between sessions */
  taskKeys: string[]
}

/**
 * Dynamically plans and erases all rows belonging to a case across every table
 * discovered via sqlite_master + PRAGMA table_info. Deletes `step` last inside
 * one transaction so foreign keys referencing step(id) succeed.
 */
export class CaseEraser {
  constructor(
    private readonly db: Database,
    private readonly options: CaseEraserOptions = {},
  ) {}

  plan(caseName: string): CaseErasure {
    const keys = this.collectKeys(caseName)
    return this.scan(keys, false)
  }

  erase(caseName: string): CaseErasure {
    return this.db.transaction(() => {
      const keys = this.collectKeys(caseName)
      return this.scan(keys, true)
    })()
  }

  private scan(keys: CaseKeys, performDelete: boolean): CaseErasure {
    const tables = this.userTables()
    const counts: Record<string, number> = {}
    let keptMarks = 0

    // Delete/count dependent tables first, `step` strictly last.
    const ordered = tables.filter((t) => t !== 'step')
    if (tables.includes('step')) ordered.push('step')

    for (const table of ordered) {
      const cols = this.columnsOf(table)
      if (PROTECTED_TABLES.has(table)) {
        keptMarks += this.countRows(table, cols, keys)
        continue
      }
      const n = performDelete
        ? this.deleteRows(table, cols, keys)
        : this.countRows(table, cols, keys)
      if (n > 0) counts[table] = n
    }

    return { counts, keptMarks }
  }

  private collectKeys(caseName: string): CaseKeys {
    const tables = new Set(this.userTables())
    const sessionSet = new Set<string>()
    const stepSet = new Set<string>()
    const taskSet = new Set<string>()
    const keySet = new Set<string>()

    if (tables.has('step')) {
      const stepCols = this.columnsOf('step')
      if (stepCols.has('case_name')) {
        const rows = this.db
          .query('SELECT id, session_id, task_id FROM step WHERE case_name = ?')
          .all(caseName) as { id: string; session_id: string; task_id: string }[]
        for (const r of rows) {
          if (r.id) stepSet.add(r.id)
          if (r.session_id) sessionSet.add(r.session_id)
          if (r.task_id) taskSet.add(r.task_id)
          if (r.session_id && r.task_id) keySet.add(`${r.session_id}/${r.task_id}`)
        }
      }
    }

    if (tables.has('session')) {
      const sessCols = this.columnsOf('session')
      if (sessCols.has('case_name') && sessCols.has('id')) {
        const rows = this.db
          .query('SELECT id FROM session WHERE case_name = ?')
          .all(caseName) as { id: string }[]
        for (const r of rows) if (r.id) sessionSet.add(r.id)
      }
    }

    if (tables.has('task')) {
      const taskCols = this.columnsOf('task')
      if (taskCols.has('case_name')) {
        const select = [taskCols.has('id') ? 'id' : null, taskCols.has('task_id') ? 'task_id' : null, taskCols.has('session_id') ? 'session_id' : null]
          .filter((c): c is string => c !== null)
        if (select.length > 0) {
          const rows = this.db
            .query(`SELECT ${select.join(', ')} FROM task WHERE case_name = ?`)
            .all(caseName) as Record<string, string>[]
          for (const r of rows) {
            if (r.id) taskSet.add(r.id)
            if (r.task_id) taskSet.add(r.task_id)
            if (r.session_id && r.task_id) keySet.add(`${r.session_id}/${r.task_id}`)
          }
        }
      }
    }

    const sanitized = caseName.replace(/[^A-Za-z0-9._-]/g, '_')
    const root = this.options.eventsRoot?.replace(/\/+$/, '')
    const folderPrefix = root ? `${root}/${sanitized}/` : null

    return {
      caseName,
      folderPrefix,
      sessionIds: [...sessionSet],
      stepIds: [...stepSet],
      taskIds: [...taskSet],
      taskKeys: [...keySet],
    }
  }

  private countRows(table: string, cols: Set<string>, keys: CaseKeys): number {
    const matcher = this.buildMatcher(table, cols, keys)
    if (!matcher) return 0
    if (matcher.kind === 'simple') {
      return (this.db.query(`SELECT COUNT(*) AS n FROM "${table}" WHERE ${matcher.where}`).get(...matcher.params) as { n: number }).n
    }
    let total = 0
    for (let i = 0; i < matcher.ids.length; i += ID_CHUNK) {
      const chunk = matcher.ids.slice(i, i + ID_CHUNK)
      const placeholders = chunk.map(() => '?').join(', ')
      total += (this.db.query(`SELECT COUNT(*) AS n FROM "${table}" WHERE ${matcher.col} IN (${placeholders})`).get(...chunk) as { n: number }).n
    }
    return total
  }

  private deleteRows(table: string, cols: Set<string>, keys: CaseKeys): number {
    const matcher = this.buildMatcher(table, cols, keys)
    if (!matcher) return 0
    if (matcher.kind === 'simple') {
      return this.db.query(`DELETE FROM "${table}" WHERE ${matcher.where}`).run(...matcher.params).changes
    }
    let total = 0
    for (let i = 0; i < matcher.ids.length; i += ID_CHUNK) {
      const chunk = matcher.ids.slice(i, i + ID_CHUNK)
      const placeholders = chunk.map(() => '?').join(', ')
      total += this.db.query(`DELETE FROM "${table}" WHERE ${matcher.col} IN (${placeholders})`).run(...chunk).changes
    }
    return total
  }

  private buildMatcher(
    table: string,
    cols: Set<string>,
    keys: CaseKeys,
  ):
    | { kind: 'simple'; where: string; params: string[] }
    | { kind: 'in'; col: string; ids: string[] }
    | null {
    if (cols.has('case_name')) {
      return { kind: 'simple', where: '"case_name" = ?', params: [keys.caseName] }
    }
    if ((table === 'ingest_cursor' || cols.has('file')) && cols.has('file') && keys.folderPrefix) {
      const escaped = keys.folderPrefix.replace(/[\\%_]/g, '\\$&')
      return { kind: 'simple', where: `"file" LIKE ? ESCAPE '\\'`, params: [`${escaped}%`] }
    }
    if (cols.has('step_id') && keys.stepIds.length > 0) {
      return { kind: 'in', col: '"step_id"', ids: keys.stepIds }
    }
    if (cols.has('task_id') && cols.has('session_id')) {
      return keys.taskKeys.length > 0 ? { kind: 'in', col: `"session_id" || '/' || "task_id"`, ids: keys.taskKeys } : null
    }
    if (cols.has('task_id') && keys.taskIds.length > 0) {
      return { kind: 'in', col: '"task_id"', ids: keys.taskIds }
    }
    if (cols.has('session_id') && keys.sessionIds.length > 0) {
      return { kind: 'in', col: '"session_id"', ids: keys.sessionIds }
    }
    return null
  }

  private userTables(): string[] {
    const rows = this.db
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[]
    return rows.map((r) => r.name)
  }

  private columnsOf(table: string): Set<string> {
    const rows = this.db
      .query(`PRAGMA table_info("${table.replace(/"/g, '""')}")`)
      .all() as { name: string }[]
    return new Set(rows.map((r) => r.name))
  }
}
