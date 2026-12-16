import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from './activity-map'
import { DEFAULT_CONFIG } from './config'
import type { MappingRule } from './config'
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
const act = (raw_tool: string) => JSON.stringify(mapper.map(ev(raw_tool)))
const want = (group: string, step: string) => JSON.stringify({ group, step })
const index = (pred: (r: MappingRule) => boolean) => DEFAULT_CONFIG.mapping.findIndex(pred)

test('ouroboros tools map to Interview with the short tool name', () => {
  expect(act('mcp__ouroboros__interview')).toBe(want('Interview', 'interview'))
})

test('context7 tools map to Research / docs', () => {
  expect(act('mcp__context7__query-docs')).toBe(want('Research', 'docs'))
})

test('other mcp tools group by server with the short tool name', () => {
  expect(act('mcp__claude-artifacts__guide')).toBe(want('Claude artifacts', 'guide'))
  expect(act('mcp__k6__run_script')).toBe(want('K6', 'run_script'))
})

test('the mcp rules keep the penpot and chrome rules ahead of them', () => {
  expect(act('mcp__penpot__execute_code')).toBe(want('Design', 'penpot'))
  expect(act('mcp__claude-in-chrome__y')).toBe(want('Browser', 'chrome'))
})

test('the new mcp rules sit after penpot and chrome and before the Bash fallback', () => {
  const penpot = index((r) => r.toolPrefix === 'mcp__penpot')
  const chrome = index((r) => r.toolPrefix === 'mcp__claude-in-chrome')
  const generic = index((r) => r.toolPrefix === 'mcp__')
  const bash = index((r) => r.tool === 'Bash' && r.group === 'Run command')
  expect(generic).toBeGreaterThan(Math.max(penpot, chrome))
  expect(index((r) => r.toolPrefix === 'mcp__ouroboros')).toBeGreaterThan(Math.max(penpot, chrome))
  expect(index((r) => r.toolPrefix === 'mcp__context7')).toBeGreaterThan(Math.max(penpot, chrome))
  expect(generic).toBeLessThan(bash)
})

test('$server is the server segment, with separators spaced and the first letter upper-cased', () => {
  const m = new ActivityMapper([{ toolPrefix: 'mcp__', group: '$server', step: '$tool' }])
  expect(JSON.stringify(m.map(ev('mcp__my_server-x__tool_name')))).toBe(want('My server x', 'tool_name'))
})

test('$server resolves in step as well as group', () => {
  const m = new ActivityMapper([{ toolPrefix: 'mcp__', group: 'MCP', step: '$server' }])
  expect(JSON.stringify(m.map(ev('mcp__claude-artifacts__guide')))).toBe(want('MCP', 'Claude artifacts'))
})

test('$tool on an mcp tool is the last segment, and the raw name otherwise', () => {
  const m = new ActivityMapper([{ group: 'G', step: '$tool' }])
  expect(JSON.stringify(m.map(ev('mcp__a__b__c')))).toBe(want('G', 'c'))
  expect(JSON.stringify(m.map(ev('Zork')))).toBe(want('G', 'Zork'))
})

test('$server on a tool that is not mcp resolves to unknown', () => {
  const m = new ActivityMapper([{ tool: 'Zork', group: 'G', step: '$server' }])
  expect(JSON.stringify(m.map(ev('Zork')))).toBe(want('G', 'unknown'))
})
