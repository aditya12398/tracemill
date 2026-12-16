import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { RunComparison } from './comparison'

const ev = (over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1,
  id: 'e',
  ts: 0,
  run_id: 'r1',
  session_id: 's1',
  task_id: 'T-1',
  case: 'c',
  stage: 'Build',
  event_type: 'tool_call',
  raw_tool: '',
  command_head: '',
  command_sub: '',
  file_paths: [],
  actor: { kind: 'main' },
  intent: '',
  outcome: { status: 'ok' },
  tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
  duration_ms: 0,
  commit_sha: '',
  source: 'live',
  approximate: false,
  ...over,
})

const info = { mapper: ActivityMapper.shared(DEFAULT_CONFIG.mapping), config: DEFAULT_CONFIG }

// Build, Build (spawn a1 twice, spawn a2, spawn with no agent id), Test, back to Build (rework), Test
const fixture: ProcessEvent[] = [
  ev({ id: 'm1', ts: 0, event_type: 'stage_move', stage: 'Build' }),
  ev({ id: 'c1', ts: 1000, tokens: { input: 10, output: 100, cache_read: 0, cache_write: 5 } }),
  ev({ id: 's1', ts: 2000, event_type: 'agent_spawn', agent_id: 'a1', raw_tool: '' }),
  ev({ id: 's2', ts: 3000, event_type: 'agent_spawn', agent_id: 'a1', raw_tool: '' }),
  ev({ id: 's3', ts: 4000, event_type: 'agent_spawn', agent_id: 'a2', raw_tool: '' }),
  ev({ id: 's4', ts: 5000, event_type: 'agent_spawn', agent_id: '', raw_tool: '' }),
  ev({ id: 'c2', ts: 6000, tokens: { input: 0, output: 50, cache_read: 0, cache_write: 0 } }),
  ev({ id: 'm2', ts: 7000, event_type: 'stage_move', stage: 'Test' }),
  ev({ id: 'm3', ts: 8000, event_type: 'stage_move', stage: 'Build' }),
  ev({ id: 'm4', ts: 9000, event_type: 'stage_move', stage: 'Test' }),
  ev({ id: 'other', run_id: 'r2', ts: 0, tokens: { input: 0, output: 999, cache_read: 0, cache_write: 0 }, event_type: 'agent_spawn', agent_id: 'z' }),
]

test('extras: output sums output tokens only, per run', () => {
  const x = RunComparison.extras(fixture, 'r1', info)
  expect(x.output).toBe(150)
})

test('extras: stage output sums output tokens only', () => {
  const x = RunComparison.extras(fixture, 'r1', info)
  expect(x.stages.get('Build')).toBe(150)
  expect(x.stages.get('Test')).toBe(0)
})

test('extras: agent runs count distinct non-empty spawn agent ids in the run', () => {
  const x = RunComparison.extras(fixture, 'r1', info)
  expect(x.agentRuns).toBe(2)
})

test('extras: rework sums the rework measures of the run', () => {
  const x = RunComparison.extras(fixture, 'r1', info)
  // Build and Test are each visited twice: one extra visit each
  expect(x.rework).toBe(2)
})

test('summarize: existing summary fields keep their values for the same fixture', () => {
  const s = RunComparison.summarize(fixture, 'r1', info)
  expect(s.run_id).toBe('r1')
  expect(s.total.tokens).toBe(165)
  expect(s.total.ms).toBe(s.stages.reduce((n, x) => n + x.ms, 0))
  expect(s.stages.find((x) => x.stage === 'Build')?.tokens).toBe(165)
  expect(s.stages.find((x) => x.stage === 'Build')?.rework).toBe(1)
})

test('percent is the change from a to b, rounded, and null when a is zero', () => {
  expect(RunComparison.percent(0, 5)).toBeNull()
  expect(RunComparison.percent(100, 78)).toBe(-22)
  expect(RunComparison.percent(50, 75)).toBe(50)
})
