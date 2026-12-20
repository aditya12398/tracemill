import { expect, test } from 'bun:test'

import { QueryErrors } from './query-errors'

const P = '/p/trajectories.db'
const KEY = `sk-ant-api03-${'a'.repeat(20)}`

test('Q-03: busy and locked map to the busy line', () => {
  const busy = 'the database is busy; try again in a moment'
  expect(QueryErrors.plain({ code: 'SQLITE_BUSY', message: 'x' }, P)).toBe(busy)
  expect(QueryErrors.plain(new Error('database is locked'), P)).toBe(busy)
})

test('Q-03: damaged shapes map to the delete-and-rebuild line', () => {
  for (const m of ['file is not a database', 'database disk image is malformed']) {
    expect(QueryErrors.plain(new Error(m), P)).toBe(`the database is damaged: delete ${P} and run the command again to rebuild it from your logs`)
  }
  expect(QueryErrors.plain({ code: 'SQLITE_CORRUPT', message: 'x' }, P)).toContain('the database is damaged')
})

test('Q-03: known messages pass through unchanged', () => {
  expect(QueryErrors.plain(new Error('no database at /x'), P)).toBe('no database at /x')
  expect(QueryErrors.plain(new Error('database needs migration: run migrate'), P)).toBe('database needs migration: run migrate')
})

test('Q-03: an unknown 5 KB error is one line, cut, redacted, with no stack', () => {
  const e = new Error(`boom ${KEY} ${'z'.repeat(5000)}`)
  const out = QueryErrors.plain(e, P)
  expect(out.startsWith('query failed: boom [redacted]')).toBe(true)
  expect(out.length).toBeLessThanOrEqual('query failed: '.length + 200)
  expect(out).not.toContain('\n')
  expect(out).not.toMatch(/\bat /)
  expect(out).not.toContain('sk-ant')
})
