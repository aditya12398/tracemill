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

const SECRET = 'sk-ant-api03-' + 'abcdefghijklmnopqrst'

test('signalsOf: an event with none of the 07a fields gives undefined and no signals property', () => {
  expect(StepMapper.signalsOf(event())).toBeUndefined()
  expect('signals' in StepMapper.fromEvent(event(), '/f', 0)).toBe(false)
})

test('signalsOf: each 07a field maps to its column', () => {
  const s = StepMapper.signalsOf(event({
    permission: { by: 'hook', answer: 'allow', delay_ms: 4000, rule: 'Bash(bun test)' },
    hook_decision: { hook: 'guard', decision: 'deny', reason: 'no force push' },
    mcp_server: 'ouroboros', cache_hit: true, response_delay_ms: 90_000, interrupted: true,
    test_report: { framework: 'bun', passed: 10, failed: 1, skipped: 2 }, thinking_chars: 321, thinking: 'hmm',
  }))!
  expect(s).toEqual({
    perm_by: 'hook', perm_answer: 'allow', perm_delay_ms: 4000, hook_name: 'guard', hook_decision: 'deny', mcp_server: 'ouroboros',
    cache_hit: 1, response_delay_ms: 90_000, interrupted: 1, test_framework: 'bun', tests_passed: 10, tests_failed: 1, tests_skipped: 2,
    thinking_chars: 321,
    content: [{ kind: 'rule', text: 'Bash(bun test)' }, { kind: 'hook_reason', text: 'no force push' }, { kind: 'thinking', text: 'hmm' }],
  })
  expect(StepMapper.fromEvent(event({ mcp_server: 'x' }), '/f', 0).signals?.mcp_server).toBe('x')
})

test('signalsOf: cache_hit true, false, absent give 1, 2, 0', () => {
  expect(StepMapper.signalsOf(event({ cache_hit: true }))!.cache_hit).toBe(1)
  expect(StepMapper.signalsOf(event({ cache_hit: false }))!.cache_hit).toBe(2)
  expect(StepMapper.signalsOf(event({ mcp_server: 'a' }))!.cache_hit).toBe(0)
})

test('signalsOf: falls back to outcome tests_passed/tests_failed when test_report is absent', () => {
  const s = StepMapper.signalsOf(event({ outcome: { status: 'fail', tests_passed: 42, tests_failed: 1 } }))!
  expect(s.tests_passed).toBe(42)
  expect(s.tests_failed).toBe(1)
})

test('signalsOf: long names are cut to 100, content to 200 code points, bad numbers become 0, secrets go', () => {
  const s = StepMapper.signalsOf(event({
    mcp_server: 'm'.repeat(300), response_delay_ms: -5, thinking_chars: Number.NaN,
    permission: { by: 'rule', answer: 'deny', delay_ms: -1, rule: 'r'.repeat(500) + ` ${SECRET}` },
    hook_decision: { hook: 'h'.repeat(300), decision: 'ask', reason: SECRET },
    test_report: { framework: 'f'.repeat(300), passed: 1, failed: 0, skipped: 0 },
  }))!
  expect(s.mcp_server.length).toBe(100)
  expect(s.hook_name.length).toBe(100)
  expect(s.test_framework.length).toBe(100)
  expect(s.response_delay_ms).toBe(0)
  expect(s.thinking_chars).toBe(0)
  expect(s.perm_delay_ms).toBe(0)
  expect(Array.from(s.content[0]!.text).length).toBeLessThanOrEqual(200)
  expect(JSON.stringify(s)).not.toContain(SECRET)
})
