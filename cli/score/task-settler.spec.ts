import { expect, test } from 'bun:test'

import type { TaskVerdictFacts } from '../judge/task-verdict-source'
import { TaskSettler } from './task-settler'

const NONE: TaskVerdictFacts = { mark: null, judge: null, judgeStanding: 'passed', evidenceStepId: null }
const settle = (facts: Partial<TaskVerdictFacts>, logs: number | null) => TaskSettler.with({ verdictFor: () => ({ ...NONE, ...facts }) }, 'j').settle('s/T', logs)

test('the mark comes first, then the logs, then the judge, for every mix of the three', () => {
  const verdicts = ['done', 'not_done', 'unsure', null] as const
  const num = { done: 1, not_done: 0, unsure: null } as const
  for (const mark of verdicts) {
    for (const logs of [1, 0, null]) {
      for (const judge of verdicts) {
        for (const judgeStanding of ['passed', 'failed', 'untested'] as const) {
          const m = mark === null ? null : num[mark]
          const j = judge === null ? null : num[judge]
          const want = m !== null ? ['mark', m] : logs !== null ? ['logs', logs] : j !== null && judgeStanding === 'passed' ? ['judge', j] : ['open', null]
          const got = settle({ mark, judge, judgeStanding, evidenceStepId: 'e' }, logs)
          expect({ mark, logs, judge, judgeStanding, got: [got.by, got.value] }).toEqual({ mark, logs, judge, judgeStanding, got: want as never })
          expect(got.disagreement !== null).toBe((got.by === 'mark' || got.by === 'logs') && j !== null && j !== got.value)
        }
      }
    }
  }
})

test('a disagreement names who decided, both answers and the step, and changes nothing', () => {
  expect(settle({ judge: 'not_done', evidenceStepId: 'e1' }, 1)).toEqual({ by: 'logs', value: 1, evidenceStepId: null, disagreement: { decidedBy: 'logs', decided: 'done', judge: 'not_done', evidenceStepId: 'e1' } })
  expect(settle({ mark: 'not_done', judge: 'done', evidenceStepId: 'e2', judgeStanding: 'failed' }, 1)).toEqual({ by: 'mark', value: 0, evidenceStepId: null, disagreement: { decidedBy: 'mark', decided: 'not_done', judge: 'done', evidenceStepId: 'e2' } })
})

test('with marks that cannot be read nothing is settled, not even by the logs', () => {
  const s = TaskSettler.marksUnreadable('broken')
  expect([s.asksOthers, s.marksError, s.settle('s/T', 1).by, s.settle('s/T', 1).value]).toEqual([true, 'broken', 'open', null])
})

test('logs only: as if nobody else existed', () => {
  const s = TaskSettler.logsOnly()
  expect([s.asksOthers, s.settle('a', 1).value, s.settle('a', 0).value, s.settle('a', null).by]).toEqual([false, 1, 0, 'open'])
})
