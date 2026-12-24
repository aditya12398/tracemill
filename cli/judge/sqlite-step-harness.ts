import { Database } from 'bun:sqlite'

/** Which coding agent recorded a step, read from the trajectory database (read-only). '' when the step, its session or the column is not there: the privacy gate holds such a step back. */
export class SqliteStepHarness {
  constructor(private readonly dbPath: string) {}

  /** the same items, in the same order, each with its harness */
  of<T extends { id: string }>(items: T[]): (T & { harness: string })[] {
    const db = new Database(this.dbPath, { readonly: true })
    try {
      db.run('PRAGMA busy_timeout = 5000')
      const known = (db.query('PRAGMA table_info(session)').all() as { name: string }[]).some((c) => c.name === 'harness')
      const find = known ? db.query('SELECT ss.harness AS harness FROM step s JOIN session ss ON ss.id = s.session_id WHERE s.id = ?') : null
      return items.map((item) => ({ ...item, harness: (find?.get(item.id) as { harness: string } | null | undefined)?.harness ?? '' }))
    } finally {
      db.close()
    }
  }
}
