import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../hooks/process/event'
import { FinishedTasks } from './finished-tasks'

function ev(overrides: Partial<ProcessEvent> & { id: string; ts: number }): ProcessEvent {
  return {
    v: 1,
    run_id: 'r1',
    session_id: 's1',
    task_id: 't1',
    case: 'demo-shop',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: ['src/app.ts'],
    actor: { kind: 'main', model: 'claude-sonnet-5-5', agent_type: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 1000,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...overrides,
  }
}

const calls = (task: string, n: number): ProcessEvent[] =>
  Array.from({ length: n }, (_, i) => ev({ id: `${task}-${i}`, ts: 1_000 + i, task_id: task, raw_tool: 'Read' }))

describe('FinishedTasks', () => {
  test('a task with 3 tool calls counts as finished, as in the score', () => {
    expect(FinishedTasks.count(calls('a', 3))).toBe(1)
  })

  test('a task with 2 tool calls and no verified end does not count', () => {
    expect(FinishedTasks.count(calls('a', 2))).toBe(0)
  })

  test('counts each task once', () => {
    expect(FinishedTasks.count([...calls('a', 4), ...calls('b', 1), ...calls('c', 3)])).toBe(2)
  })
})
