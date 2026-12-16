import { describe, expect, test } from 'bun:test'

import { ActivityMapper } from '../../../hooks/process/activity-map'
import { FlowGraph } from '../../../hooks/process/analysis/flow-graph'
import { LoopFlag } from '../../../hooks/process/analysis/loop-flag'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { ConfigLoader, DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const run = (statuses: ('ok' | 'fail')[], over: Partial<ProcessEvent> = {}): ProcessEvent[] =>
  statuses.map((status, n) => ({
    v: 1, id: `e${n}`, ts: n, run_id: 'r', session_id: 's', task_id: 'T-1', case: 'c', stage: '',
    event_type: 'tool_call', raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [],
    actor: { kind: 'main' }, intent: '', outcome: { status },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
    ...over,
  }))

const found = (events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG) => {
  const mapper = new ActivityMapper(config.mapping)
  const traces = TraceBuilder.build(events, 'task')
  const flags = LoopFlag.find({ traces, allEvents: events, mapper, config })
  const loops = new FlowGraph(mapper, config).build(traces, 'group').nodes.reduce((sum, n) => sum + n.loops, 0)
  return [flags.length, loops]
}

describe('a loop is repetition that keeps failing', () => {
  test('editing several files is not a loop', () => {
    expect(found(run(['ok', 'ok', 'ok', 'ok']))).toEqual([0, 0])
  })

  test('one failure among repeats is not a loop', () => {
    expect(found(run(['ok', 'fail', 'ok']))).toEqual([0, 0])
  })

  test('two failures among three runs is a loop', () => {
    expect(found(run(['fail', 'fail', 'ok']))).toEqual([1, 1])
  })

  test('friction records do not form a loop of their own', () => {
    expect(found(run(['fail', 'fail', 'fail'], { event_type: 'friction' }))).toEqual([0, 0])
  })

  test('loopFailures 0 counts every repeat, and is read from the config file', () => {
    const config = ConfigLoader.merge({ thresholds: { loopFailures: 0 } })
    expect(config.thresholds.loopFailures).toBe(0)
    expect(found(run(['ok', 'ok', 'ok']), config)).toEqual([1, 1])
  })
})
