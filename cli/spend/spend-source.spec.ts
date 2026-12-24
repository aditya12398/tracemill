import { beforeEach, afterEach, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import { MeasureDb } from '../score/measure-db.fixture'
import { SpendSource } from './spend-source'

let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

function costly(id: string, session: string, task: string, tokensIn: number, tokensOut: number, ms: number, ts: number): void {
  m.step({ id, session, task, ts, tool: 'Bash', head: 'node' })
  m.db.run('UPDATE step SET tokens_in = ?, tokens_out = ?, duration_ms = ? WHERE id = ?', [tokensIn, tokensOut, ms, id])
}

/** every stored step, as the report's events name them */
const logged = () => m.db.query('SELECT id, session_id FROM step').all() as { id: string; session_id: string }[]

test('one expensive task gives one spend item with the summed tokens and time', () => {
  costly('p1', 's1', 'T-1', 40000, 0, 1000, 1)
  costly('p2', 's1', 'T-1', 25000, 5000, 2000, 2)
  const r = new SpendSource(m.db).summary(logged(), DEFAULT_CONFIG)
  expect(r.tasks).toBe(1)
  expect(r.tokens).toBe(70000)
  expect(r.ms).toBe(3000)
  expect(r.items[0]).toMatchObject({ sessionId: 's1', taskId: 'T-1', tokens: 70000, ms: 3000 })
})

test('no expensive task gives tasks 0 and no items', () => {
  costly('q1', 's2', 'T-2', 100, 0, 10, 1)
  const r = new SpendSource(m.db).summary(logged(), DEFAULT_CONFIG)
  expect(r).toEqual({ tasks: 0, tokens: 0, ms: 0, items: [] })
})

test('items are the 20 most expensive by tokens, tasks counts them all', () => {
  for (let i = 0; i < 22; i++) costly(`x${i}`, 'sx', `T-${i}`, 60000 + i, 0, 1, i)
  const r = new SpendSource(m.db).summary(logged(), DEFAULT_CONFIG)
  expect(r.tasks).toBe(22)
  expect(r.items.length).toBe(20)
  expect(r.items[0].tokens).toBeGreaterThanOrEqual(r.items[19].tokens)
})

test('a task counts its steps logged under another case, and no step the report does not hold', () => {
  costly('p1', 's1', 'T-1', 60000, 0, 1000, 1)
  costly('p2', 's1', 'T-1', 25000, 0, 2000, 2)
  costly('p3', 's1', 'T-1', 7, 0, 5, 3)
  m.db.run("UPDATE step SET case_name = 'elsewhere' WHERE id = 'p2'")
  const events = logged().filter((e) => e.id !== 'p3')
  expect(new SpendSource(m.db).summary(events, DEFAULT_CONFIG)).toMatchObject({ tasks: 1, tokens: 85000, ms: 3000 })
})
