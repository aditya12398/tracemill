import { expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { NodeFileStore } from '../node-file-store'
import { QueryBootstrap } from './query-bootstrap'

test('failure modes are assigned when the database is first built', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tm-qb-'))
  mkdirSync(join(dir, 'events'))
  let assigned = 0
  const b = new QueryBootstrap(new NodeFileStore(), join(dir, 'events'), join(dir, 't.db'), {
    assignAll: () => { assigned++; return { assigned: 0, sessions: 0 } as never },
  })
  await b.ensure({ refresh: false }, () => {})
  expect(assigned).toBe(1)
})
