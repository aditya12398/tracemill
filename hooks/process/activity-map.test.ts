import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from './activity-map'
import { DEFAULT_CONFIG } from './config'
import type { MappingRule } from './config'
import type { ProcessEvent } from './event'

type Input = Pick<ProcessEvent, 'event_type' | 'raw_tool' | 'command_head' | 'command_sub' | 'file_paths'>

const ev = (over: Partial<Input> = {}): Input => ({
  event_type: 'tool_call',
  raw_tool: '',
  command_head: '',
  command_sub: '',
  file_paths: [],
  ...over,
})
const bash = (command_head: string, command_sub = '') => ev({ raw_tool: 'Bash', command_head, command_sub })
const mapper = new ActivityMapper(DEFAULT_CONFIG.mapping)
const act = (input: Input) => mapper.map(input)

test('test runners map to Run tests', () => {
  expect(JSON.stringify(act(bash('pytest')))).toBe(JSON.stringify({ group: 'Run tests', step: 'pytest' }))
  expect(JSON.stringify(act(bash('python3', 'pytest')))).toBe(JSON.stringify({ group: 'Run tests', step: 'pytest' }))
  expect(JSON.stringify(act(bash('npm', 'test')))).toBe(JSON.stringify({ group: 'Run tests', step: 'npm test' }))
})

test('edits split into test files and code by path', () => {
  const test1 = act(ev({ raw_tool: 'Edit', file_paths: ['/x/ExpenseDoubleSave.test.tsx'] }))
  expect(JSON.stringify(test1)).toBe(JSON.stringify({ group: 'Edit test', step: 'test file' }))
  const code = act(ev({ raw_tool: 'Edit', file_paths: ['/x/App.tsx'] }))
  expect(JSON.stringify(code)).toBe(JSON.stringify({ group: 'Edit code', step: 'source file' }))
})

test('git commands map to Commit and Git', () => {
  expect(JSON.stringify(act(bash('git', 'commit')))).toBe(JSON.stringify({ group: 'Commit', step: 'git commit' }))
  expect(JSON.stringify(act(bash('git', 'status')))).toBe(JSON.stringify({ group: 'Git', step: 'status' }))
})

test('read and plain shell commands use placeholders', () => {
  expect(JSON.stringify(act(ev({ raw_tool: 'Read' })))).toBe(JSON.stringify({ group: 'Read code', step: 'Read' }))
  expect(JSON.stringify(act(bash('ls')))).toBe(JSON.stringify({ group: 'Run command', step: 'ls' }))
})

test('mcp tools map by prefix', () => {
  expect(JSON.stringify(act(ev({ raw_tool: 'mcp__penpot__x' })))).toBe(JSON.stringify({ group: 'Design', step: 'penpot' }))
  expect(JSON.stringify(act(ev({ raw_tool: 'mcp__penpot__execute_code' })))).toBe(JSON.stringify({ group: 'Design', step: 'penpot' }))
  expect(JSON.stringify(act(ev({ raw_tool: 'mcp__claude-in-chrome__y' })))).toBe(JSON.stringify({ group: 'Browser', step: 'chrome' }))
})

test('unknown tool falls back to its raw name', () => {
  expect(JSON.stringify(act(ev({ raw_tool: 'Zork' })))).toBe(JSON.stringify({ group: 'Zork', step: 'Zork' }))
})

test('non-tool event types map by event_type', () => {
  expect(JSON.stringify(act(ev({ event_type: 'decision' })))).toBe(JSON.stringify({ group: 'Ask user', step: 'decision' }))
  expect(JSON.stringify(act(ev({ event_type: 'model_turn' })))).toBe(JSON.stringify({ group: 'Think', step: 'think' }))
  expect(JSON.stringify(act(ev({ event_type: 'stage_move' })))).toBe(JSON.stringify({ group: 'Stage move', step: 'stage move' }))
  expect(JSON.stringify(act(ev({ event_type: 'agent_spawn' })))).toBe(JSON.stringify({ group: 'Spawn agent', step: 'spawn' }))
  expect(JSON.stringify(act(ev({ event_type: 'session_end' })))).toBe(JSON.stringify({ group: 'Session', step: 'session_end' }))
})

test('empty rules fall back to the raw tool name', () => {
  const none = new ActivityMapper([])
  expect(JSON.stringify(none.map(bash('ls')))).toBe(JSON.stringify({ group: 'Bash', step: 'Bash' }))
})

test('first matching rule wins and a changed rule list changes the result', () => {
  const rules: MappingRule[] = [{ tool: 'Bash', group: 'Custom', step: '$head' }]
  const input = bash('pytest')
  expect(JSON.stringify(new ActivityMapper(rules).map(input))).toBe(JSON.stringify({ group: 'Custom', step: 'pytest' }))
  expect(JSON.stringify(new ActivityMapper(DEFAULT_CONFIG.mapping).map(input))).toBe(JSON.stringify({ group: 'Run tests', step: 'pytest' }))
})

test('a path rule does not match when there are no file paths', () => {
  const rules: MappingRule[] = [{ tool: 'Edit', path: '\\.test\\.', group: 'Edit test', step: 'test file' }, { tool: 'Edit', group: 'Edit code', step: 'source file' }]
  expect(JSON.stringify(new ActivityMapper(rules).map(ev({ raw_tool: 'Edit' })))).toBe(JSON.stringify({ group: 'Edit code', step: 'source file' }))
})

test('an invalid regex rule is skipped', () => {
  const rules: MappingRule[] = [{ tool: 'Edit', path: '([', group: 'Broken', step: 'x' }, { tool: 'Edit', group: 'Edit code', step: 'source file' }]
  expect(JSON.stringify(new ActivityMapper(rules).map(ev({ raw_tool: 'Edit', file_paths: ['/a.ts'] })))).toBe(JSON.stringify({ group: 'Edit code', step: 'source file' }))
})

test('$sub falls back to the head, then to unknown', () => {
  const rules: MappingRule[] = [{ tool: 'Bash', group: 'Git', step: '$sub' }]
  const m = new ActivityMapper(rules)
  expect(JSON.stringify(m.map(bash('git')))).toBe(JSON.stringify({ group: 'Git', step: 'git' }))
  expect(JSON.stringify(m.map(bash('')))).toBe(JSON.stringify({ group: 'Git', step: 'unknown' }))
})
