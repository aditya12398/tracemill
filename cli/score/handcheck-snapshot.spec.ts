import { expect, test } from 'bun:test'

import type { HandCheckLog } from '../handcheck/hand-check-log'
import { HandcheckSnapshot } from './handcheck-snapshot'

const log = (pass: string[]): HandCheckLog => ({
  record: async () => {}, latest: async () => null, all: async () => [], passes: async (d) => pass.includes(d),
})

test('answers from a snapshot of the async log; a detector never read is false', async () => {
  const s = await HandcheckSnapshot.from(log(['mode:loop', 'correction', 'other']))
  expect(s.passed('mode:loop')).toBe(true)
  expect(s.passed('correction')).toBe(true)
  expect(s.passed('mode:rework')).toBe(false)
  expect(s.passed('other')).toBe(false)
})
