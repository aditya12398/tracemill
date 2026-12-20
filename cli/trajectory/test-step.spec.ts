import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { TestStep } from './test-step'

const POSITIVE: [string, string][] = [
  ['pytest', ''], ['vitest', 'run'], ['jest', ''], ['bun', 'test'], ['npm', 'test'], ['pnpm', 'test'], ['yarn', 'test'],
  ['npx', 'vitest'], ['python', 'pytest'], ['python3', 'pytest'],
]
const NEGATIVE: [string, string][] = [['bun', 'run'], ['npm', 'install'], ['', ''], ['npx', 'tsc'], ['python', 'main.py'], ['git', 'test']]

test('isTest accepts the test runners', () => {
  for (const [h, s] of POSITIVE) expect(TestStep.isTest(h, s)).toBe(true)
})

test('isTest rejects other commands, including empty strings', () => {
  for (const [h, s] of NEGATIVE) expect(TestStep.isTest(h, s)).toBe(false)
})

test('the SQL expression agrees with isTest on the same rows', () => {
  const db = new Database(':memory:')
  db.run('CREATE TABLE t (cmd_head TEXT, cmd_sub TEXT)')
  const rows = [...POSITIVE, ...NEGATIVE]
  for (const [h, s] of rows) db.run('INSERT INTO t VALUES (?, ?)', [h, s])
  const got = db.query(`SELECT cmd_head, cmd_sub, (${TestStep.SQL}) AS is_test FROM t`).all() as { cmd_head: string; cmd_sub: string; is_test: number }[]
  expect(got.length).toBe(rows.length)
  for (const r of got) expect(r.is_test === 1).toBe(TestStep.isTest(r.cmd_head, r.cmd_sub))
})
