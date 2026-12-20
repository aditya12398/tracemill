import { expect, test } from 'bun:test'

import type { ProcessEvent } from '../../hooks/process/event'
import { StepMapper } from './step-mapper'

function event(over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1, id: 's1:tool-1', ts: 1_700_000_000_000, run_id: 'r1', session_id: 's1', task_id: 't1', case: 'case-a', stage: 'build',
    event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: ['/a/b.ts'],
    actor: { kind: 'agent', agent_type: 'implementer', model: 'haiku' }, intent: 'run tests',
    outcome: { status: 'fail' }, tokens: { input: 11, output: 22, cache_read: 33, cache_write: 44 },
    duration_ms: 55, commit_sha: 'abc123', source: 'live', approximate: false, friction_kind: 'tool_error',
    ...over,
  }
}

test('every field maps from the event to the step row', () => {
  const row = StepMapper.fromEvent(event(), '/log/s1.jsonl', 128)
  expect(row).toEqual({
    id: 's1:tool-1', case_name: 'case-a', session_id: 's1', task_id: 't1', ts: 1_700_000_000_000, stage: 'build',
    event_type: 'tool_call', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'fail',
    tokens_in: 11, tokens_out: 22, cache_read: 33, cache_write: 44, duration_ms: 55,
    actor_kind: 'agent', agent_type: 'implementer', model: 'haiku', friction_kind: 'tool_error',
    failure_mode_id: '', commit_sha: 'abc123', src_file: '/log/s1.jsonl', src_offset: 128, files: ['/a/b.ts'],
  })
})

test('missing optional fields become empty strings or zeros', () => {
  const bare = event({ actor: { kind: 'main' }, friction_kind: undefined, outcome: { status: 'ok' } })
  const row = StepMapper.fromEvent(bare, '/log/s1.jsonl', 0)
  expect(row.agent_type).toBe('')
  expect(row.model).toBe('')
  expect(row.friction_kind).toBe('')
  expect(row.failure_mode_id).toBe('')
  expect(row.actor_kind).toBe('main')
  expect(row.outcome).toBe('ok')
})

test('12 file paths keep the first 10', () => {
  const paths = Array.from({ length: 12 }, (_, i) => `/f/${i}.ts`)
  const row = StepMapper.fromEvent(event({ file_paths: paths }), '/log/s1.jsonl', 0)
  expect(row.files).toEqual(paths.slice(0, 10))
})

const SK = 'sk-ant-api03-ABCDEFGHIJKLMNOPQRST'
const GH = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

test('secrets in raw_tool, command_head, file paths, model and agent_type are redacted', () => {
  const row = StepMapper.fromEvent(
    event({ raw_tool: SK, command_head: GH, file_paths: [`/a/${GH}.ts`], actor: { kind: 'agent', agent_type: SK, model: GH } }),
    '/log/s1.jsonl', 0,
  )
  const text = JSON.stringify(row)
  expect(text).not.toContain('ABCDEFGHIJKLMNOPQRST')
  expect(text).not.toContain('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
  expect(row.tool).toContain('[redacted]')
  expect(row.files[0]).toContain('[redacted]')
})

test('text fields are cut to 200 code points', () => {
  const row = StepMapper.fromEvent(event({ command_head: 'x'.repeat(300), actor: { kind: 'agent', model: 'm'.repeat(250) } }), '/log/s1.jsonl', 0)
  expect(row.cmd_head.length).toBe(200)
  expect(row.model.length).toBe(200)
})
