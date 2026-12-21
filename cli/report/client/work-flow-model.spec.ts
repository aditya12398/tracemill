import { describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import type { ProcessEvent } from '../../../hooks/process/event'
import { WorkFlowModel } from './work-flow-model'

const demo = DemoData.build()
const baseTime = Date.UTC(2026, 11, 20, 9, 0, 0)

function makeEvent(i: number, overrides: Partial<ProcessEvent>): ProcessEvent {
  return {
    v: 1,
    id: `s1:e-${i}`,
    ts: baseTime + i * 1000,
    run_id: 'r1',
    session_id: 's1',
    task_id: 't1',
    case: 'test-case',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Read',
    command_head: '',
    command_sub: '',
    file_paths: ['src/app.ts'],
    actor: { kind: 'main' },
    intent: `Step ${i}`,
    outcome: { status: 'ok' },
    tokens: { input: 100, output: 200, cache_read: 0, cache_write: 0 },
    duration_ms: 1000,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...overrides,
  }
}

describe('WorkFlowModel', () => {
  test('builds loopBand, backward edges, and up to 3 callouts for demo data with loops', () => {
    const data = WorkFlowModel.build(demo.events, demo.config)

    expect(data.steps.length).toBeGreaterThan(0)
    expect(data.loopBand).not.toBeNull()
    expect(data.loopBand!.label).toBe('The test loop')
    expect(data.loopBand!.sharePct).toBeGreaterThan(0)
    expect(data.edges.some((e) => e.back)).toBe(true)
    expect(data.callouts.length).toBeGreaterThanOrEqual(2)
    expect(data.callouts.length).toBeLessThanOrEqual(3)
    expect(data.callouts.map((c) => c.num)).toEqual(data.callouts.map((_, i) => i + 1))

    const runsTests = data.steps.find((s) => s.id === 'Runs tests')
    expect(runsTests).toBeDefined()
    expect(runsTests!.failed).toBeGreaterThan(0)
    expect(runsTests!.failedItems.length).toBe(runsTests!.failed)
    expect(runsTests!.tokensOut).toBeGreaterThanOrEqual(0)
    expect(runsTests!.paths.length).toBeGreaterThan(0)

    expect(data.headline).toContain('loop')
    expect(data.stateSummary.states.length).toBeGreaterThan(0)
    expect(data.stateSummary.transitions.length).toBeGreaterThan(0)
  })

  test('produces post-commit rework callout when reading code follows a commit', () => {
    const events: ProcessEvent[] = [
      makeEvent(0, { event_type: 'user_prompt', raw_tool: '', stage: 'Explore', intent: 'Add feature' }),
      makeEvent(1, { raw_tool: 'Read', stage: 'Explore' }),
      makeEvent(2, { raw_tool: 'Edit', stage: 'Build' }),
      makeEvent(3, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status: 'fail', tests_passed: 2, tests_failed: 1 }, duration_ms: 11_000 }),
      makeEvent(4, { raw_tool: 'Edit', stage: 'Build', duration_ms: 3_000 }),
      makeEvent(5, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status: 'ok', tests_passed: 3, tests_failed: 0 }, duration_ms: 11_000 }),
      makeEvent(6, { event_type: 'commit', raw_tool: '', stage: 'Ship', commit_sha: 'abc1234', duration_ms: 2_000 }),
      makeEvent(7, { raw_tool: 'Read', stage: 'Explore', duration_ms: 1_400 }),
    ]

    const data = WorkFlowModel.build(events, demo.config)
    expect(data.callouts.length).toBe(3)
    expect(data.callouts[0].href).toBe('#work/tasks?filter=loop')
    expect(data.callouts[1].href).toBe('#work/tasks?filter=failed&ids=s1%3Ae-3')
    expect(data.callouts[2].href).toBe('#work/tasks?filter=after-commit')
    expect(data.callouts[2].title).toContain('1 time')
  })

  test('produces loopBand null, zero back-edges, and calm fallback for a linear sequence', () => {
    const events: ProcessEvent[] = [
      makeEvent(0, { event_type: 'user_prompt', raw_tool: '', stage: 'Explore', duration_ms: 0 }),
      makeEvent(1, { raw_tool: 'Read', stage: 'Explore', duration_ms: 1_400 }),
      makeEvent(2, { event_type: 'model_turn', raw_tool: '', stage: 'Plan', duration_ms: 5_000 }),
      makeEvent(3, { raw_tool: 'Edit', stage: 'Build', duration_ms: 3_100 }),
      makeEvent(4, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status: 'ok', tests_passed: 5, tests_failed: 0 }, duration_ms: 4_000 }),
      makeEvent(5, { event_type: 'commit', raw_tool: '', stage: 'Ship', commit_sha: 'def5678', duration_ms: 2_000 }),
    ]

    const data = WorkFlowModel.build(events, demo.config)
    expect(data.loopBand).toBeNull()
    expect(data.edges.filter((e) => e.back)).toEqual([])
    expect(data.headline).toBe('Work moved straight through with no repeated failure loops.')
    expect(data.callouts.length).toBe(1)
    expect(data.callouts[0].num).toBe(1)
    expect(data.callouts[0].title).toBe('Work stayed on the main path.')
  })

  test('handles empty events without throwing and produces zero steps', () => {
    const data = WorkFlowModel.build([], demo.config)
    expect(data.steps).toEqual([])
    expect(data.edges).toEqual([])
    expect(data.loopBand).toBeNull()
    expect(data.stateSummary.states).toEqual([])
    expect(data.stateSummary.transitions).toEqual([])
  })

  test('prunes low-share edges in stateSummary for large graphs', () => {
    const events: ProcessEvent[] = Array.from({ length: 500 }, (_, i) =>
      makeEvent(i, {
        raw_tool: `Tool${i}`,
        stage: `Stage${i % 20}`,
        event_type: i % 25 === 0 ? 'agent_spawn' : 'tool_call',
        agent_id: i % 25 === 0 ? `ag-${i}` : undefined,
        actor: i % 25 === 0 ? { kind: 'agent', agent_id: `ag-${i}`, agent_type: 'helper' } : { kind: 'main' },
      }),
    )

    const data = WorkFlowModel.build(events, demo.config)
    expect(data.stateSummary.states.length).toBeGreaterThan(50)
    expect(data.stateSummary.minEdgeShare).toBe(0.05)
    expect(data.stateSummary.prunedCount).toBeGreaterThan(0)
    expect(data.stateSummary.states.some((s) => s.helper)).toBe(true)
  })
})
