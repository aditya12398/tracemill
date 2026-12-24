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
    expect(data.callouts[0].href).toBe('#work/tasks?filter=loop&ids=s1%3Ae-5')
    expect(data.callouts[1].href).toBe('#work/tasks?filter=failed&ids=s1%3Ae-3')
    expect(data.callouts[2].href).toBe('#work/tasks?filter=after-commit')
    expect(data.callouts[2].title).toContain('1 time')
  })

  test('the test loop link opens exactly the runs its callout counts', () => {
    const data = WorkFlowModel.build(demo.events, demo.config)
    const callout = data.callouts.find((c) => c.linkLabel === 'Show the test loop ›')!
    const ids = new URLSearchParams(callout.href.split('?')[1]).get('ids')!.split(',')
    expect(ids.length).toBe(data.loopBand!.rounds)
    const runs = new Set(data.steps.find((s) => s.id === 'Runs tests')!.events.map((e) => e.id))
    expect(ids.every((id) => runs.has(id))).toBe(true)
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

  test('the loop share is the time from a failed test run to the run that passes, not all editing and testing', () => {
    const run = (id: number, status: 'ok' | 'fail', ms: number): ProcessEvent =>
      makeEvent(id, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status }, duration_ms: ms })
    const edit = (id: number, ms: number): ProcessEvent => makeEvent(id, { raw_tool: 'Edit', stage: 'Build', duration_ms: ms })
    const data = WorkFlowModel.build([edit(0, 80_000), run(1, 'fail', 5_000), edit(2, 5_000), run(3, 'ok', 5_000), edit(4, 5_000)], demo.config)
    expect(data.loopBand).toMatchObject({ sharePct: 15, rounds: 1 })
    // every share names its base (report facts)
    expect(data.headline).toBe("A test, fix, test loop takes 15% of the agent's step time.")
    expect(data.callouts[0].title).not.toContain('Most')
  })

  test('waiting for your answer to a question is your time: it is not in the agent\'s step time or in Plans', () => {
    const edit = (id: number, ms: number): ProcessEvent => makeEvent(id, { raw_tool: 'Edit', stage: 'Build', duration_ms: ms })
    const ask = makeEvent(1, { event_type: 'decision', raw_tool: 'AskUserQuestion', stage: 'Plan', duration_ms: 25 * 60_000, decision: { question: 'q', options: ['a'], choice: 'a' } })
    const data = WorkFlowModel.build([edit(0, 10_000), ask, edit(2, 10_000)], demo.config)
    expect(data.agentMs).toBe(20_000)
    expect(data.steps.find((s) => s.id === 'Plans')?.totalMs ?? 0).toBe(0)
  })

  test('editing and testing with no failed run is not a loop, however often it goes back', () => {
    const events: ProcessEvent[] = []
    for (let i = 0; i < 6; i += 2) {
      events.push(makeEvent(i, { raw_tool: 'Edit', stage: 'Build', duration_ms: 9_000 }))
      events.push(makeEvent(i + 1, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status: 'ok' }, duration_ms: 1_000 }))
    }
    const data = WorkFlowModel.build(events, demo.config)
    expect(data.loopBand).toBeNull()
    expect(`${data.headline} ${data.subtitle}`).not.toMatch(/failure sends|most of its time/)
    // every share names its base (report facts)
    expect(data.subtitle).toBe("Edits code takes 90% of the agent's step time.")
  })

  test('a failed run that was never run again is a failure, not a loop', () => {
    const data = WorkFlowModel.build([
      makeEvent(0, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status: 'fail' }, duration_ms: 1_000 }),
      makeEvent(1, { raw_tool: 'Edit', stage: 'Build', duration_ms: 9_000 }),
      makeEvent(2, { event_type: 'commit', raw_tool: '', stage: 'Ship', commit_sha: 'a', duration_ms: 0 }),
      makeEvent(3, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status: 'ok' }, duration_ms: 1_000 }),
    ], demo.config)
    expect(data.loopBand).toBeNull()
  })

  test('"keeps going back to edit" counts only failed runs followed by an edit', () => {
    const t = (id: number, status: 'ok' | 'fail'): ProcessEvent => makeEvent(id, { raw_tool: 'Bash', command_head: 'pytest', stage: 'Test', outcome: { status }, duration_ms: 1_000 })
    const e = (id: number): ProcessEvent => makeEvent(id, { raw_tool: 'Edit', stage: 'Build', duration_ms: 1_000 })
    const data = WorkFlowModel.build([t(0, 'ok'), e(1), t(2, 'ok'), e(3), t(4, 'fail')], demo.config)
    const c = data.callouts.find((x) => x.href.includes('filter=failed'))!
    expect(c.title).toBe('Tests fail in 33% of runs.')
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

test('git add, a build and a retry mark are no edits and no fixes; they are counted apart', () => {
  const at = (i: number, over: object): ProcessEvent => ({
    v: 1, id: `x:${i}`, ts: i * 1000, run_id: 'r', session_id: 's', task_id: 't', case: 'c', stage: 'Test loop', event_type: 'tool_call', raw_tool: 'Bash',
    command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 10, commit_sha: '', source: 'live', approximate: false, ...over,
  }) as ProcessEvent
  const data = WorkFlowModel.build([
    at(0, { command_head: 'pytest', outcome: { status: 'fail' } }),
    at(1, { raw_tool: 'Edit' }),
    at(2, { command_head: 'git', command_sub: 'add' }),
    at(3, { command_head: 'make' }),
    at(4, { event_type: 'friction', friction_kind: 'retry', raw_tool: '' }),
    at(5, { event_type: 'model_turn', raw_tool: '' }),
  ], {} as never)
  expect(data.steps.map((s) => [s.id, s.count])).toEqual([['Runs tests', 1], ['Fixes', 1]])
  expect(data.other).toBe(2)
})

describe('WorkFlowModel: every share has a stated base and the shares account for all of it', () => {
  test('the drawn steps, thinking and replies, calls not drawn and other logged time add up to the agent step time', () => {
    const data = WorkFlowModel.build(demo.events, demo.config)
    const drawn = data.steps.filter((s) => s.timeShare !== null).reduce((sum, s) => sum + s.totalMs, 0)
    expect(drawn + data.restMs.thinking + data.restMs.otherCalls + data.restMs.other).toBe(data.agentMs)
    expect(data.restMs.thinking).toBeGreaterThan(0)
  })
})

describe('the agent step time and its shares', () => {
  test('the agent step time is all logged time without waiting for your prompt or your answer, the same base Cost uses', () => {
    const data = WorkFlowModel.build(demo.events, demo.config)
    const waiting = demo.events.filter((e) => e.event_type === 'user_prompt' || e.event_type === 'decision').reduce((s, e) => s + Math.max(0, e.duration_ms), 0)
    const logged = demo.events.reduce((s, e) => s + Math.max(0, e.duration_ms), 0)
    expect(data.agentMs).toBe(logged - waiting)
  })

  test('the shown step shares and the rest add up to exactly 100', () => {
    const data = WorkFlowModel.build(demo.events, demo.config)
    const steps = data.steps.reduce((s, x) => s + (x.sharePct ?? 0), 0)
    const rest = data.restMs.pct!
    expect(rest.thinking + rest.otherCalls + rest.other).toBe(rest.total)
    expect(steps + rest.total).toBe(100)
  })
})

describe('what a step usually follows, one source for Overview and Work', () => {
  test('a step with no line from the step before it names its most common forward source', () => {
    const data = WorkFlowModel.build(demo.events, demo.config)
    const after = WorkFlowModel.usuallyAfter(data)
    data.steps.forEach((st, i) => {
      if (i === 0) return
      const fromPrev = data.edges.some((e) => !e.back && e.from === data.steps[i - 1]!.id && e.to === st.id)
      if (fromPrev) expect(after.has(st.id)).toBe(false)
      else {
        const best = data.edges.filter((e) => !e.back && e.to === st.id).sort((a, b) => b.count - a.count)[0]
        expect(after.get(st.id)).toBe(best?.from)
      }
    })
  })
})
