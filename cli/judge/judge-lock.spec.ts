import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeLock } from './judge-lock'

const file = () => join(mkdtempSync(join(tmpdir(), 'tm-lock-')), 'l.lock')

test('a held lock blocks a second holder until released', () => {
  const p = file()
  const a = new JudgeLock(p)
  expect(a.acquire(process.pid)).toBe(true)
  expect(new JudgeLock(p).acquire(process.pid)).toBe(false)
  a.release()
  expect(new JudgeLock(p).acquire(process.pid)).toBe(true)
})
test('a dead holder or an old lock is taken over', () => {
  const p = file()
  new JudgeLock(p, () => 0).acquire(999999)
  expect(new JudgeLock(p, () => 1, () => false).acquire(1)).toBe(true)
  const q = file()
  new JudgeLock(q, () => 0).acquire(process.pid)
  expect(new JudgeLock(q, () => 3 * 60 * 60 * 1000).acquire(1)).toBe(true)
})
