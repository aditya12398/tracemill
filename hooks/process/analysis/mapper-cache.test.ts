import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { MappingRule, ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import { FlagFinder } from './flag-finder'
import type { FlagInput } from './flags'
import { FlowGraph } from './flow-graph'
import { TraceBuilder } from './trace-builder'
import { Variants } from './variants'

const TOOLS = ['Read', 'Edit', 'Write', 'Bash', 'Grep', 'Glob', 'Agent', 'WebSearch', 'mcp__penpot__add', 'Unknown']
const HEADS = ['pytest', 'git', 'ls', 'npm', 'cat']

function fixture(n: number): ProcessEvent[] {
  let seed = 11
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
  return Array.from({ length: n }, (_, i): ProcessEvent => {
    const tool = TOOLS[Math.floor(rnd() * TOOLS.length)]!
    return {
      v: 1, id: `e:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: 'r1', session_id: `s${Math.floor(i / 50)}`,
      task_id: `T-${Math.floor(i / 20)}`, case: 'c', stage: ['Specs', 'Plan+build', 'Test loop'][Math.floor(i / 100) % 3]!,
      event_type: i % 97 === 0 ? 'session_start' : 'tool_call', raw_tool: tool,
      command_head: tool === 'Bash' ? HEADS[Math.floor(rnd() * HEADS.length)]! : '', command_sub: '',
      file_paths: tool === 'Edit' ? ['/a/src/x.ts'] : tool === 'Write' ? ['/a/tests/x.test.ts'] : [],
      actor: { kind: 'main' }, intent: '', outcome: { status: rnd() < 0.05 ? 'fail' : 'ok' },
      tokens: { input: 10, output: 20, cache_read: 0, cache_write: 0 }, duration_ms: 1000, commit_sha: '', source: 'live', approximate: false,
    }
  })
}

/** Every rule counts one read of its `group`, which the mapper makes once per event it maps. A catch-all ends the list. */
function counted(rules: MappingRule[], hits: { n: number }): MappingRule[] {
  const all: MappingRule[] = [...rules, { toolPrefix: '', group: 'Other', step: '$tool' }]
  return all.map((rule) => ({ ...rule, get group() { hits.n += 1; return rule.group } }))
}

const events = fixture(600)
const traces = [...TraceBuilder.build(events, 'task'), ...TraceBuilder.build(events, 'run')]
const nonSession = events.filter((e) => !e.event_type.startsWith('session_')).length

test('each event is mapped once across FlagFinder, FlowGraph.analyse and Variants.of', () => {
  const hits = { n: 0 }
  const config: ProcessConfig = { ...DEFAULT_CONFIG, mapping: counted(DEFAULT_CONFIG.mapping, hits) }
  const mapper = new ActivityMapper(config.mapping)
  const input: FlagInput = { traces, allEvents: events, mapper, config }
  FlagFinder.all(input)
  new FlowGraph(mapper, config).analyse(traces.filter((t) => t.level === 'task'), 'step')
  Variants.of(traces.filter((t) => t.level === 'task'), mapper, 'group')
  expect(hits.n).toBe(nonSession)
})

test('a changed mapping invalidates the memo: a new rule set gives new activities', () => {
  const before: MappingRule[] = [{ tool: 'Read', group: 'Read code', step: '$tool' }]
  const after: MappingRule[] = [{ tool: 'Read', group: 'Reading', step: '$tool' }]
  const read = events.find((e) => e.raw_tool === 'Read' && e.event_type === 'tool_call')!
  expect(ActivityMapper.shared(before).map(read).group).toBe('Read code')
  expect(ActivityMapper.shared(before).map(read).group).toBe('Read code')
  expect(ActivityMapper.shared(after).map(read).group).toBe('Reading')
})

test('the shared mapper is one instance per mapping, and is not used for another mapping', () => {
  const rules: MappingRule[] = [...DEFAULT_CONFIG.mapping]
  expect(ActivityMapper.shared(rules)).toBe(ActivityMapper.shared(rules))
  expect(ActivityMapper.shared([...rules])).not.toBe(ActivityMapper.shared(rules))
})

test('memoised results equal the un-memoised results on the fixture', () => {
  const rules: MappingRule[] = DEFAULT_CONFIG.mapping
  const shared = ActivityMapper.shared(rules)
  for (const e of events) {
    const fresh = new ActivityMapper(rules).map(e)
    expect(shared.map(e)).toEqual(fresh)
    expect(shared.map(e)).toEqual(fresh)
  }
  const tasks = traces.filter((t) => t.level === 'task')
  const config: ProcessConfig = { ...DEFAULT_CONFIG, mapping: rules }
  expect(Variants.of(tasks, shared, 'step')).toEqual(Variants.of(tasks, new ActivityMapper(rules), 'step'))
  expect(new FlowGraph(shared, config).analyse(tasks, 'step').graph).toEqual(new FlowGraph(new ActivityMapper(rules), config).analyse(tasks, 'step').graph)
  expect(FlagFinder.all({ traces, allEvents: events, mapper: shared, config })).toEqual(FlagFinder.all({ traces, allEvents: events, mapper: new ActivityMapper(rules), config }))
})
