import type { Database } from 'bun:sqlite'

import type { ContentReader } from './content-reader'

const MAX = 200

/** prompt text and thinking, only when content capture is on; the columns may be missing */
export class SqliteContentReader implements ContentReader {
  readonly promptAvailable: boolean
  readonly thinkingAvailable: boolean
  private readonly thinkingColumn: boolean

  constructor(private readonly db: Database, readonly enabled: boolean) {
    this.promptAvailable = SqliteContentReader.columns(db, 'task').includes('prompt_head')
    this.thinkingColumn = SqliteContentReader.columns(db, 'step').includes('thinking')
    this.thinkingAvailable = this.thinkingColumn || SqliteContentReader.columns(db, 'step_content').includes('text')
  }

  promptHead(taskId: string): string | null {
    if (!this.enabled || !this.promptAvailable) return null
    return SqliteContentReader.cut(this.db.query('SELECT prompt_head AS v FROM task WHERE id = ?').get(taskId) as { v: string | null } | null)
  }

  thinking(stepId: string): string | null {
    if (!this.enabled || !this.thinkingAvailable) return null
    const row = this.thinkingColumn
      ? (this.db.query('SELECT thinking AS v FROM step WHERE id = ?').get(stepId) as { v: string | null } | null)
      : (this.db.query("SELECT text AS v FROM step_content WHERE step_id = ? AND kind = 'thinking'").get(stepId) as { v: string | null } | null)
    return SqliteContentReader.cut(row)
  }

  private static cut(row: { v: string | null } | null): string | null {
    return row?.v === null || row === null || row === undefined ? null : Array.from(row.v).slice(0, MAX).join('')
  }

  private static columns(db: Database, table: string): string[] {
    return (db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
  }
}
