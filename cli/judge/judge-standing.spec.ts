import { expect, test } from 'bun:test'

import type { JudgeRow } from './judge-store'
import { JudgeRubric } from './judge-rubric'
import { JudgeStanding } from './judge-standing'

const row = (tested_right: number | null, tested_of: number | null, rubric_version = JudgeRubric.VERSION): JudgeRow =>
  ({ id: 'j', kind: 'claude', name: 'Claude', licence: 'x', runs_where: 'this machine', rubric_version, tested_right, tested_of })

test('no row, no test, or fewer than 30 tested is untested', () => {
  expect(JudgeStanding.PASS).toBe(29)
  expect(JudgeStanding.of(null)).toBe('untested')
  expect(JudgeStanding.of(row(null, null))).toBe('untested')
  expect(JudgeStanding.of(row(0, 0))).toBe('untested')
  expect(JudgeStanding.of(row(20, 20))).toBe('untested')
})

test('30 steps: 28 fails, 29 and 30 pass', () => {
  expect(JudgeStanding.of(row(28, 30))).toBe('failed')
  expect(JudgeStanding.of(row(29, 30))).toBe('passed')
  expect(JudgeStanding.of(row(30, 30))).toBe('passed')
})

test('a larger set uses the same share: 57 of 60 fails, 58 of 60 passes', () => {
  expect(JudgeStanding.of(row(57, 60))).toBe('failed')
  expect(JudgeStanding.of(row(58, 60))).toBe('passed')
})

test('a test on another rubric version is untested, even when it passed', () => {
  expect(JudgeStanding.of(row(30, 30, JudgeRubric.VERSION - 1))).toBe('untested')
})
