import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from './activity-map'
import { DEFAULT_CONFIG } from './config'
import type { ProcessEvent } from './event'

type Input = Pick<ProcessEvent, 'event_type' | 'raw_tool' | 'command_head' | 'command_sub' | 'file_paths'>

const ev = (raw_tool: string): Input => ({
  event_type: 'tool_call',
  raw_tool,
  command_head: '',
  command_sub: '',
  file_paths: [],
})
const mapper = new ActivityMapper(DEFAULT_CONFIG.mapping)
const index = (tool: string) => DEFAULT_CONFIG.mapping.findIndex((r) => r.tool === tool)
const bashFallback = DEFAULT_CONFIG.mapping.findIndex((r) => r.tool === 'Bash' && r.group === 'Run command')

test('SubagentHandback maps to Agent return / handback', () => {
  expect(JSON.stringify(mapper.map(ev('SubagentHandback')))).toBe(JSON.stringify({ group: 'Agent return', step: 'handback' }))
})

test('SendMessage maps to Message / message', () => {
  expect(JSON.stringify(mapper.map(ev('SendMessage')))).toBe(JSON.stringify({ group: 'Message', step: 'message' }))
})

test('ToolSearch maps to Read code / tool search', () => {
  expect(JSON.stringify(mapper.map(ev('ToolSearch')))).toBe(JSON.stringify({ group: 'Read code', step: 'tool search' }))
})

test('the new rules sit before the final Bash fallback', () => {
  expect(bashFallback).toBeGreaterThan(-1)
  for (const tool of ['SubagentHandback', 'SendMessage', 'ToolSearch']) {
    expect(index(tool)).toBeGreaterThan(-1)
    expect(index(tool)).toBeLessThan(bashFallback)
  }
})
