import { expect, test } from 'claude-code/testing'

import { EventEnricher } from './event-enricher'
import type { EnrichContext } from './event-enricher'
import type { ReadEvent } from './event'
import { RunResolver } from './run-resolver'
import { StageTimeline } from './stage-timeline'
import { TaskAssigner } from './task-assigner'

const record = {
  project: 'app',
  stage: 'Backend',
  events: [
    { at: 100, what: 'moved on to Visual scope' },
    { at: 200, what: 'moved on to Backend' },
    { at: 300, what: 'something else' },
  ],
  agents: [],
}

test('stage timeline: stage at each timestamp', () => {
  const timeline = StageTimeline.fromPipelineRecord(record)
  expect(timeline.stageAt(50)).toBe('Requirements')
  expect(timeline.stageAt(100)).toBe('Visual scope')
  expect(timeline.stageAt(199)).toBe('Visual scope')
  expect(timeline.stageAt(200)).toBe('Backend')
})

test('stage timeline: garbage record is always Requirements', () => {
  const garbage = [null, 'nope', 42, { events: 'x' }, { events: [{ at: 'x', what: 'moved on to Backend' }] }]
  for (const g of garbage) {
    const timeline = StageTimeline.fromPipelineRecord(g)
    expect(timeline.stageAt(0)).toBe('Requirements')
    expect(timeline.stageAt(1e13)).toBe('Requirements')
  }
})

test('stage timeline: moves are sorted and the initial stage can be set', () => {
  const timeline = new StageTimeline([{ ts: 200, stage: 'Backend' }, { ts: 100, stage: 'Visual scope' }], 'Specs+lookup')
  expect(timeline.stageAt(50)).toBe('Specs+lookup')
  expect(timeline.stageAt(150)).toBe('Visual scope')
  expect(timeline.moves.map((m) => m.ts)).toEqual([100, 200])
})

test('stage timeline: no moves is always the initial stage', () => {
  expect(new StageTimeline([]).stageAt(999)).toBe('Requirements')
})

test('stage timeline: a stage move event', () => {
  const e = StageTimeline.moveEvent({ ts: 200, stage: 'Backend' }, 's1')
  expect(e.id).toBe('s1:stage-200')
  expect(e.event_type).toBe('stage_move')
  expect(e.intent).toBe('moved on to Backend')
  expect(e.session_id).toBe('s1')
  expect(e.raw_tool).toBe('')
  expect(e.actor).toEqual({ kind: 'main' })
  expect(e.outcome).toEqual({ status: 'ok' })
})

test('run resolver: Run line wins over the stage line', () => {
  expect(RunResolver.resolve('app', 'Stage: Test loop\nRun: r7', 0)).toBe('app:r7')
})

test('run resolver: Run line with trailing spaces', () => {
  expect(RunResolver.resolve('app', 'Run: r7   \nStage: Test loop', 0)).toBe('app:r7')
})

test('run resolver: manifest without Run is run-1', () => {
  expect(RunResolver.resolve('app', 'Stage: Test loop', 0)).toBe('app:run-1')
})

test('run resolver: no manifest uses the UTC date', () => {
  expect(RunResolver.resolve('app', null, Date.parse('2026-12-14T23:30:00Z'))).toBe('app:2026-12-14')
})

test('task assigner: new task on stage change, new request, numbered spawn', () => {
  const a = new TaskAssigner()
  expect(a.next({ event_type: 'tool_call', stage: 'Backend' })).toBe('T-1')
  expect(a.next({ event_type: 'tool_call', stage: 'Backend' })).toBe('T-1')
  expect(a.next({ event_type: 'tool_call', stage: 'Test loop' })).toBe('T-2')
  expect(a.next({ event_type: 'user_prompt', stage: 'Test loop', prompt_tag: 'new_request' })).toBe('T-3')
  expect(a.next({ event_type: 'user_prompt', stage: 'Test loop', prompt_tag: 'approval' })).toBe('T-3')
  expect(a.next({ event_type: 'agent_spawn', stage: 'Test loop', agent_task: 'Task 06 x' })).toBe('T-4')
})

test('event enricher: inner event takes the task of its spawn when the assigner is ahead', () => {
  const enricher = new EventEnricher(context())
  const tasks = [
    enricher.complete(read('s1:a', 100, 'tool_call')),
    enricher.complete(read('s1:b', 110, 'user_prompt', { prompt_tag: 'new_request' })),
    enricher.complete(read('s1:c', 120, 'user_prompt', { prompt_tag: 'new_request' })),
    enricher.complete(read('s1:spawn', 130, 'agent_spawn', { agent_task: 'Task 06 x' })),
    enricher.complete(read('s1:f', 150, 'user_prompt', { prompt_tag: 'new_request' })),
    enricher.complete(read('s1:g', 160, 'user_prompt', { prompt_tag: 'new_request' })),
  ].map((e) => e.task_id)
  expect(tasks).toEqual(['T-1', 'T-2', 'T-3', 'T-4', 'T-5', 'T-6'])
  const inner = enricher.complete(read('s1:inner', 170, 'tool_call', { parent_event_id: 's1:spawn' }))
  expect(inner.task_id).toBe('T-4')
})

test('event enricher: completeAll sorts out-of-order input and fills fields', () => {
  const out = new EventEnricher(context()).completeAll([
    read('s1:late', 300, 'tool_call'),
    read('s1:early', 100, 'tool_call'),
  ])
  expect(out.map((e) => e.id)).toEqual(['s1:early', 's1:late'])
  expect(out[0].stage).toBe('Visual scope')
  for (const e of out) {
    expect(e.v).toBe(1)
    expect(e.case).toBe('app')
    expect(e.run_id).toBe('app:r2')
    expect(e.source).toBe('live')
    expect(e.approximate).toBe(false)
  }
})

test('event enricher: inner event sorted after its spawn', () => {
  const out = new EventEnricher(context()).completeAll([
    read('s1:inner', 250, 'tool_call', { parent_event_id: 's1:spawn' }),
    read('s1:spawn', 200, 'agent_spawn', { agent_task: 'Task 02 x' }),
    read('s1:first', 100, 'tool_call'),
  ])
  expect(out.map((e) => e.task_id)).toEqual(['T-1', 'T-2', 'T-2'])
})

function context(): EnrichContext {
  return {
    caseName: 'app',
    manifest: 'Stage: Visual scope\nRun: r2',
    stages: new StageTimeline([{ ts: 50, stage: 'Visual scope' }]),
    source: 'live',
    approximate: false,
  }
}

function read(id: string, ts: number, event_type: ReadEvent['event_type'], over: Partial<ReadEvent> = {}): ReadEvent {
  const base: ReadEvent = {
    id,
    ts,
    session_id: 's1',
    event_type,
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
  }
  return { ...base, ...over }
}
