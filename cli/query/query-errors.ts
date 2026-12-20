import { Redactor } from '../../hooks/process/redactor'

const MAX = 200

/** one plain line per error: no stack, no secrets */
export class QueryErrors {
  static plain(error: unknown, dbPath: string): string {
    const e = error as { code?: unknown; message?: unknown } | null
    const message = typeof e?.message === 'string' ? e.message : String(error)
    const code = typeof e?.code === 'string' ? e.code : ''
    const both = `${code} ${message}`
    if (/SQLITE_BUSY|database is locked/i.test(both)) return 'the database is busy; try again in a moment'
    if (/file is not a database|malformed|SQLITE_CORRUPT|SQLITE_NOTADB/i.test(both)) {
      return `the database is damaged: delete ${dbPath} and run the command again to rebuild it from your logs`
    }
    if (message.startsWith('no database') || message.startsWith('database needs migration')) return message.split('\n')[0]!
    const flat = Redactor.text(message).replace(/\s+/g, ' ').trim()
    return `query failed: ${flat.slice(0, MAX)}`
  }
}
