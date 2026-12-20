import { describe, expect, test } from 'bun:test'

import { StepEventAdapter } from './step-event-adapter'
import { StepFixture } from './step-fixture'

describe('StepEventAdapter', () => {
  test('maps every field of a row to a ProcessEvent', () => {
    const row = StepFixture.row({
      id: 'x1', case_name: 'case-a', session_id: 'sess', task_id: 'task-9', ts: 42, stage: 'Build',
      event_type: 'friction', tool: 'Edit', cmd_head: 'git', cmd_sub: 'commit', outcome: 'fail',
      tokens_in: 1, tokens_out: 2, cache_read: 3, cache_write: 4, duration_ms: 5,
      actor_kind: 'agent', agent_type: 'implementer', model: 'haiku', friction_kind: 'tool_error',
      commit_sha: 'abc', files: ['/p/a.ts'],
    })
    const e = StepEventAdapter.toEvent(row)
    expect(e).toEqual({
      v: 1, id: 'x1', ts: 42, run_id: 'sess', session_id: 'sess', task_id: 'task-9', case: 'case-a', stage: 'Build',
      event_type: 'friction', raw_tool: 'Edit', command_head: 'git', command_sub: 'commit', file_paths: ['/p/a.ts'],
      actor: { kind: 'agent', agent_type: 'implementer', model: 'haiku' }, intent: '', outcome: { status: 'fail' },
      tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 }, duration_ms: 5, commit_sha: 'abc',
      source: 'live', approximate: false, friction_kind: 'tool_error',
    })
  })

  test('leaves out empty agent_type, model and friction_kind; maps an unknown actor_kind to main', () => {
    const e = StepEventAdapter.toEvent(StepFixture.row({ actor_kind: 'weird', agent_type: '', model: '', friction_kind: '' }))
    expect(e.actor).toEqual({ kind: 'main' })
    expect('friction_kind' in e).toBe(false)
  })

  test('toEvents keeps the order of the rows', () => {
    const rows = [StepFixture.row({ id: 'a' }), StepFixture.row({ id: 'b' })]
    expect(StepEventAdapter.toEvents(rows).map((e) => e.id)).toEqual(['a', 'b'])
  })
})
