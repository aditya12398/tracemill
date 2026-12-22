import { afterEach, beforeEach, expect, test } from 'bun:test'

import { MeasureDb } from '../score/measure-db.fixture'
import { ForwardMigrator } from './forward-migrator'

let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

test('version 9 clears the cost marks of a version 8 database and keeps the other marks', () => {
  m.step({ id: 'k1', session: 's', task: 'T-1', ts: 1 })
  m.step({ id: 'k2', session: 's', task: 'T-1', ts: 2 })
  m.db.run("UPDATE step SET failure_mode_id = 'cost' WHERE id = 'k1'")
  m.db.run("UPDATE step SET failure_mode_id = 'loop' WHERE id = 'k2'")
  m.db.run('PRAGMA user_version = 8')
  expect(new ForwardMigrator().migrate(m.db)).toBe(9)
  expect(ForwardMigrator.latest()).toBe(9)
  const marks = m.db.query("SELECT id, failure_mode_id FROM step WHERE id IN ('k1', 'k2') ORDER BY id").all()
  expect(marks).toEqual([{ id: 'k1', failure_mode_id: '' }, { id: 'k2', failure_mode_id: 'loop' }])
})
