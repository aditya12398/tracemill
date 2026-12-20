import { Database } from 'bun:sqlite'
import { existsSync } from 'node:fs'

import { ForwardMigrator } from '../trajectory/forward-migrator'

/** the only way this folder opens the database: read-only, never creates a file */
export class ReadOnlyDatabase {
  static open(path: string): Database {
    if (!existsSync(path)) throw new Error(`no database at ${path}`)
    const db = new Database(path, { readonly: true })
    try {
      db.run('PRAGMA busy_timeout = 1000')
      const version = (db.query('PRAGMA user_version').get() as { user_version: number }).user_version
      if (version < ForwardMigrator.LATEST) throw new Error('database needs migration: run migrate')
      return db
    } catch (e) {
      db.close()
      throw e
    }
  }
}
