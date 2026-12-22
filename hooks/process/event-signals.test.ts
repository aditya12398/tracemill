import { expect, test } from 'claude-code/testing'

import { ConfigLoader } from './config'
import { EventLine, SCHEMA_VERSION, type ProcessEvent } from './event'

const base = (over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1, id: 's:1', ts: 5, run_id: 'r', session_id: 's', task_id: 'T', case: 'c', stage: 'Build', event_type: 'tool_call',
  raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: ['/a.ts'], actor: { kind: 'main' }, intent: 'run it',
  outcome: { status: 'ok' }, tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 }, duration_ms: 7, commit_sha: '', source: 'live', approximate: false,
  ...over,
})

const full = (): Partial<ProcessEvent> => ({
  permission: { by: 'rule', answer: 'allow', delay_ms: 4000, rule: 'Bash(bun:*)' },
  hook_decision: { hook: 'PreToolUse', decision: 'ask', reason: 'checking' },
  mcp_server: 'ouroboros', cache_hit: true, response_delay_ms: 90000, interrupted: true, git_branch: 'feature/x',
  test_report: { framework: 'bun', passed: 6, failed: 0, skipped: 1 }, thinking_chars: 500, thinking: 'hmm',
})

test('every new field survives serialize then parse', () => {
  const e = base(full())
  expect(EventLine.parse(EventLine.serialize(e))).toEqual(e)
})

test('invalid shapes are dropped', () => {
  const bad = base({
    permission: 'yes', hook_decision: { hook: 'x', decision: 'maybe' }, mcp_server: 5, cache_hit: 'true', response_delay_ms: -5,
    interrupted: false, git_branch: 7, test_report: { framework: 'bun', passed: -1, failed: 0, skipped: 0 }, thinking_chars: Infinity, thinking: {},
  } as never)
  const out = EventLine.parse(EventLine.serialize(bad))!
  for (const k of ['permission', 'hook_decision', 'mcp_server', 'cache_hit', 'response_delay_ms', 'interrupted', 'git_branch', 'test_report', 'thinking_chars', 'thinking']) expect(k in out).toBe(false)
  const parsed = EventLine.parse(JSON.stringify({ ...bad, id: 's:2' }))!
  expect('permission' in parsed).toBe(false)
  expect('response_delay_ms' in parsed).toBe(false)
})

test('a 1 MB thinking gives a line within 4000 bytes with intent intact', () => {
  const line = EventLine.serialize(base({ ...full(), thinking: 'word '.repeat(200_000) }))
  expect(EventLine.bytes(line)).toBeLessThanOrEqual(4000)
  expect(EventLine.parse(line)!.intent).toBe('run it')
  expect(Array.from(EventLine.parse(line)!.thinking ?? '').length).toBeLessThanOrEqual(200)
})

test('free text goes before paths and intent when a line is too long', () => {
  const long = 'é'.repeat(1000)
  const e = base({ ...full(), thinking: long, intent: 'short intent', permission: { by: 'rule', answer: 'allow', delay_ms: 1, rule: long }, hook_decision: { hook: 'h', decision: 'ask', reason: long }, file_paths: Array.from({ length: 10 }, (_, i) => `/p/${i}.ts`) })
  const line = EventLine.serialize(e, 1000)
  const out = EventLine.parse(line)!
  expect(EventLine.bytes(line)).toBeLessThanOrEqual(4000)
  expect(out.intent).toBe('short intent')
  expect(out.thinking).toBeUndefined()
  expect(out.permission?.rule).toBeUndefined()
  expect(out.hook_decision?.reason).toBeUndefined()
  expect(out.file_paths.length).toBe(10)
  expect(out.permission?.answer).toBe('allow')
})

test('secrets in free text are redacted', () => {
  const e = base({ permission: { by: 'rule', answer: 'allow', delay_ms: 1, rule: 'Bash(curl -H "Authorization: Bearer abcdef123456" x)' }, git_branch: 'fix-sk-abcdefghijklmnopqrstuvwxyz123456' })
  const line = EventLine.serialize(e)
  expect(line).not.toContain('abcdef123456')
  expect(line).not.toContain('abcdefghijklmnopqrstuvwxyz123456')
})

test('an old log line parses as before and the schema stays 1', () => {
  const line = EventLine.serialize(base())
  const out = EventLine.parse(line)!
  expect(Object.keys(out).some((k) => ['permission', 'hook_decision', 'mcp_server', 'cache_hit', 'thinking'].includes(k))).toBe(false)
  expect(SCHEMA_VERSION).toBe(1)
})

test('config: signals default, partial and malformed', () => {
  expect(ConfigLoader.merge({}).signals.thinking).toBe(false)
  expect(ConfigLoader.merge({ signals: { thinking: true } }).signals).toMatchObject({ thinking: true, permissions: true })
  expect(ConfigLoader.merge({ signals: 'x' }).signals.content).toBe(false)
  expect(ConfigLoader.merge({ signals: { mcp: 'no' } }).signals.mcp).toBe(true)
})

test('error kind: a known kind survives; an unknown one is dropped and the rest of the line is kept', () => {
  const kept = EventLine.parse(EventLine.serialize(base({ error_kind: 'timeout' })))!
  expect(kept.error_kind).toBe('timeout')
  const unknown = EventLine.parse(JSON.stringify({ ...base({ error_kind: 'made_up' } as never), id: 's:3' }))!
  expect('error_kind' in unknown).toBe(false)
  expect(unknown.intent).toBe('run it')
  expect(unknown.raw_tool).toBe('Bash')
  expect(unknown.outcome).toEqual({ status: 'ok' })
})
