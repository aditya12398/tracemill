import { expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import { StepFixture } from '../failure-modes/step-fixture'
import { SpendFinder } from './spend-finder'

const spend = () => [
  StepFixture.row({ id: 'sp1', session_id: 's1', task_id: 'T-1', tool: 'Bash', cmd_head: 'node', tokens_in: 40000, tokens_out: 0, duration_ms: 1000 }),
  StepFixture.row({ id: 'sp2', session_id: 's1', task_id: 'T-1', tool: 'Bash', cmd_head: 'node', tokens_in: 25000, tokens_out: 5000, duration_ms: 2000 }),
]

test('one expensive task gives one item with the summed tokens and time', () => {
  const items = SpendFinder.find(spend(), DEFAULT_CONFIG)
  expect(items.length).toBe(1)
  expect(items[0]).toMatchObject({ sessionId: 's1', taskId: 'T-1', tokens: 70000, ms: 3000 })
  expect(items[0].label).toContain('tokens')
  expect(items[0].evidence).toEqual(expect.arrayContaining(['sp1', 'sp2']))
})

test('a cheap task gives no item', () => {
  const cheap = [StepFixture.row({ session_id: 's2', task_id: 'T-9', tool: 'Bash', cmd_head: 'node', tokens_in: 100 })]
  expect(SpendFinder.find(cheap, DEFAULT_CONFIG)).toEqual([])
})

test('evidence is at most 20 known step ids', () => {
  const many = Array.from({ length: 30 }, (_, i) => StepFixture.row({ id: `m${i}`, session_id: 's3', task_id: 'T-3', tool: 'Bash', cmd_head: 'node', tokens_in: 3000 }))
  const items = SpendFinder.find(many, DEFAULT_CONFIG)
  expect(items.length).toBe(1)
  expect(items[0].evidence.length).toBeLessThanOrEqual(20)
})
