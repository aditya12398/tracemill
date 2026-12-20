import { expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import { ev } from '../task-fixture'
import { BaselineFixture } from './baseline-fixture'
import { MistakeEvidence } from './mistake-evidence'

test('two main corrections count, an agent correction does not; a clean task is empty', () => {
  const m = MistakeEvidence.of(BaselineFixture.threeTasks(), DEFAULT_CONFIG)
  expect(m.get('s1/T-2')!.correction).toEqual(['s1:c1', 's1:c2'])
  expect(m.get('s1/T-1') ?? { correction: [], loop: [], rework: [] }).toEqual({ correction: [], loop: [], rework: [] })
})

test('a failing test step repeated is the loop evidence, in time order, at most 20', () => {
  const m = MistakeEvidence.of(BaselineFixture.threeTasks(), DEFAULT_CONFIG)
  expect(m.get('s1/T-3')!.loop).toEqual(['s1:t1', 's1:t2', 's1:t3'])
  const many = Array.from({ length: 30 }, (_, i) =>
    ev({ id: `x${i}`, ts: 1000 + i, raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', outcome: { status: 'fail' } }))
  const ids = MistakeEvidence.of(many, DEFAULT_CONFIG).get('s1/T-1')!.loop
  expect(ids.length).toBe(20)
  expect(ids[0]).toBe('x0')
})

test('stage moves A, B, A: the second A move is the rework id of its task', () => {
  const m = MistakeEvidence.of(BaselineFixture.threeTasks(), DEFAULT_CONFIG)
  expect(m.get('s1/T-3')!.rework).toEqual(['s1:mA2'])
})

test('a clean task returns three empty lists', () => {
  const m = MistakeEvidence.of(BaselineFixture.threeTasks().filter((e) => e.task_id === 'T-1'), DEFAULT_CONFIG)
  const got = m.get('s1/T-1') ?? { correction: [], loop: [], rework: [] }
  expect(got).toEqual({ correction: [], loop: [], rework: [] })
})
