import { expect, test } from 'bun:test'
import type { ProcessEvent } from '../../hooks/process/event'
import { RetrySavings } from './retry-savings'

const run = (id: string, task: string, ts: number, status: 'ok' | 'fail', ms = 10_000): ProcessEvent =>
  ({ id, session_id: 's', task_id: task, ts, event_type: 'tool_call', raw_tool: 'Bash', command_head: 'pytest', duration_ms: ms, outcome: { status } }) as unknown as ProcessEvent

test('a rule that stops after two failures saves only the failed runs after the second, in each task', () => {
  const events = [
    run('a1', 'T1', 1, 'fail'), run('a2', 'T1', 2, 'fail'), run('a3', 'T1', 3, 'fail', 7_000), run('a4', 'T1', 4, 'ok'),
    run('b1', 'T2', 5, 'fail'), run('b2', 'T2', 6, 'fail'), run('b3', 'T2', 7, 'ok'),
  ]
  // every failed run was flagged; only a3 comes after two failures of the same step in its task
  expect(RetrySavings.ms(['a1', 'a2', 'a3', 'b1', 'b2'], events)).toBe(7_000)
})

test('a flagged run counts only when it is itself the third failure or later', () => {
  const events = [run('a1', 'T1', 1, 'fail'), run('a2', 'T1', 2, 'fail'), run('a3', 'T1', 3, 'fail', 5_000)]
  expect(RetrySavings.ms(['a1'], events)).toBe(0)
  expect(RetrySavings.ms(['a3'], events)).toBe(5_000)
})
