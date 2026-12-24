import { afterEach, beforeEach, expect, test } from 'bun:test'

import { MeasureDb } from '../score/measure-db.fixture'
import { SqliteStepHarness } from './sqlite-step-harness'

let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

test('each step gets the harness of its session; an unknown step or session gets none', () => {
  m.session('a', 'p')
  m.session('b', 'p')
  m.db.run("UPDATE session SET harness = 'codex' WHERE id = 'a'")
  m.step({ id: 's1', session: 'a', task: 'T', ts: 1 })
  m.step({ id: 's2', session: 'b', task: 'T', ts: 1 })
  m.step({ id: 's3', session: 'gone', task: 'T', ts: 1 })
  const got = new SqliteStepHarness(m.path).of([{ id: 's3' }, { id: 's1' }, { id: 'none' }, { id: 's2' }])
  expect(got).toEqual([{ id: 's3', harness: '' }, { id: 's1', harness: 'codex' }, { id: 'none', harness: '' }, { id: 's2', harness: '' }])
})

test('a harness written into the item itself is not believed', () => {
  expect(new SqliteStepHarness(m.path).of([{ id: 'x', harness: 'claude-code' }])).toEqual([{ id: 'x', harness: '' }])
})
