import { expect, test } from 'bun:test'

import { JudgeStanding } from './judge-standing'
import type { JudgeRow } from './judge-store'
import { TaskRubric } from './task-rubric'
import { WilsonRange } from './wilson-range'

const row = (right: number | null, of: number | null, version: number | null = TaskRubric.VERSION, few = of ?? 0): JudgeRow =>
  ({ id: 'j', kind: 'claude', name: 'J', licence: '', runs_where: '', rubric_version: 3, tested_right: 30, tested_of: 30, task_tested_right: right, task_tested_of: of, task_tested_few: few, task_rubric_version: version })

test('the task test passes at 27 of 30, the same share for more, never on fewer than 30', () => {
  const of = (r: number, n: number) => JudgeStanding.ofTasks(row(r, n))
  expect([of(27, 30), of(26, 30), of(29, 29), of(36, 40), of(35, 40), of(90, 100), of(89, 100)]).toEqual(['passed', 'failed', 'untested', 'passed', 'failed', 'passed', 'failed'])
})

test('a test with fewer than 6 done or 6 not done of 30 does not count: a judge that always says the same would pass it', () => {
  const few = (r: number, n: number, k: number) => JudgeStanding.ofTasks(row(r, n, TaskRubric.VERSION, k))
  expect([few(30, 30, 0), few(28, 30, 5), few(28, 30, 6), few(60, 60, 11), few(60, 60, 12), few(29, 31, 6), few(29, 31, 7), few(20, 30, 6)]).toEqual(['untested', 'untested', 'passed', 'untested', 'passed', 'untested', 'passed', 'failed'])
  expect([30, 31, 40, 100].map((n) => JudgeStanding.each(n))).toEqual([6, 7, 8, 20])
})

test('no test, another rubric or an old database is untested, whatever the step test says', () => {
  expect(JudgeStanding.ofTasks(null)).toBe('untested')
  expect(JudgeStanding.ofTasks(row(null, null, null))).toBe('untested')
  expect(JudgeStanding.ofTasks(row(30, 30, TaskRubric.VERSION + 1))).toBe('untested')
  const { task_tested_right: _r, task_tested_of: _o, task_rubric_version: _v, ...old } = row(30, 30)
  expect(JudgeStanding.ofTasks(old)).toBe('untested')
  expect(JudgeStanding.of(row(0, 30))).toBe('passed')
})

test('the 95% range', () => {
  expect(WilsonRange.text(27, 30)).toBe('74% to 97%')
  expect(WilsonRange.text(30, 30)).toBe('89% to 100%')
  expect(WilsonRange.text(0, 30)).toBe('0% to 11%')
})
