import type { Database } from 'bun:sqlite'

import type { SchemaMigrator } from './schema-migrator'
import { SCHEMA_V1 } from './schema-v1'
import { SCHEMA_V2 } from './schema-v2'
import { SCHEMA_V3 } from './schema-v3'
import { SCHEMA_BASELINES } from './baselines/schema-baselines'
import { SCHEMA_V4 } from '../score/schema-v4'
import { SCHEMA_V5 } from '../score/schema-v5'
import { SCHEMA_V7 } from './schema-v7'
import { SCHEMA_V9 } from './schema-v9'

/** ordered schema versions: STEPS[n - 1] is the statements of version n */
const STEPS: string[][] = [SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4, SCHEMA_V5,
  [], // version 6: reserved, unused
  SCHEMA_V7, // judge tables
  SCHEMA_BASELINES, // version 8: claim baselines
  SCHEMA_V9] // version 9: cost is spend, not a mode

/** applies the versions above the database's user_version, forward only */
export class ForwardMigrator implements SchemaMigrator {
  static readonly LATEST: number = STEPS.length

  static latest(): number {
    return STEPS.length
  }

  migrate(db: Database): number {
    const current = (db.query('PRAGMA user_version').get() as { user_version: number }).user_version
    if (current > STEPS.length) throw new Error(`database is from a newer Tracemill: v${current}`)
    for (let version = current + 1; version <= STEPS.length; version++) {
      db.transaction(() => {
        for (const sql of STEPS[version - 1]) db.run(sql)
        db.run(`PRAGMA user_version = ${version}`)
      })()
    }
    return STEPS.length
  }
}
