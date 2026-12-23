import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../hooks/process/event'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import { CostModel } from './cost-model'

describe('CostModel.pausesMs', () => {
  const base = (id: string, ts: number, duration_ms: number, session_id = 's1'): ProcessEvent => ({ ...ev({ id, ts }), duration_ms, session_id })
  test('adds the time between one step ending and the next starting, per session', () => {
    const events = [base('a', 0, 1000), base('b', 5000, 1000), base('c', 6000, 500), base('x', 100, 50, 's2'), base('y', 1150, 0, 's2')]
    // s1: 5000 - 1000 = 4000, then 6000 - 6000 = 0; s2: 1150 - 150 = 1000
    expect(CostModel.pausesMs(events)).toBe(5000)
  })
  test('overlapping steps give no negative pause', () => {
    expect(CostModel.pausesMs([base('a', 0, 5000), base('b', 1000, 1000)])).toBe(0)
  })
})

function ev(overrides: Partial<ProcessEvent> & { id: string; ts: number }): ProcessEvent {
  return {
    v: 1,
    run_id: 'r1',
    session_id: 's1',
    task_id: 't1',
    case: 'demo-shop',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: ['src/app.ts'],
    actor: { kind: 'main', model: 'claude-sonnet-5-5', agent_type: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 1000,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...overrides,
  }
}

const at = (day: number, hour = 10): number => new Date(2026, 11, day, hour).getTime()

describe('CostModel.days', () => {
  test('one bar per calendar day in range, with empty days kept as zeros', () => {
    const events = [
      ev({ id: 'd1', ts: at(1), duration_ms: 5000 }),
      ev({ id: 'd3', ts: at(3), event_type: 'model_turn', raw_tool: '', duration_ms: 7000 }),
    ]
    const bars = CostModel.days(events, at(1), at(3))
    expect(bars.map((b) => b.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(bars[1]).toEqual({ day: '2026-12-02', thinkingMs: 0, waitingMs: 0, otherMs: 0 })
    expect(bars[0].otherMs).toBe(5000)
    expect(bars[2].thinkingMs).toBe(7000)
  })

  test('events with no duration count 0 ms', () => {
    const bars = CostModel.days([ev({ id: 'z', ts: at(1), duration_ms: -5 })], at(1), at(1))
    expect(bars[0].otherMs).toBe(0)
  })
})

describe('CostModel.activities', () => {
  test('waiting activities sum into waitingMs', () => {
    const events = [
      ev({ id: 'p1', ts: at(1), event_type: 'user_prompt', raw_tool: '', duration_ms: 4000 }),
      ev({ id: 'p2', ts: at(1, 11), event_type: 'decision', raw_tool: '', duration_ms: 6000, decision: { question: 'q', options: [], choice: 'a' } }),
    ]
    const bars = CostModel.days(events, at(1), at(1, 12))
    expect(bars[0].waitingMs).toBe(10000)
    expect(bars[0].otherMs).toBe(0)
  })

  test('sorted descending, shares sum to 1 for the chosen measure', () => {
    const events = [
      ev({ id: 'a', ts: at(1), raw_tool: 'Edit', duration_ms: 1000, tokens: { input: 0, output: 300, cache_read: 0, cache_write: 0 } }),
      ev({ id: 'b', ts: at(1), raw_tool: 'Read', duration_ms: 5000, tokens: { input: 0, output: 100, cache_read: 0, cache_write: 0 } }),
      ev({ id: 'c', ts: at(1), raw_tool: 'Bash', duration_ms: 3000, tokens: { input: 0, output: 600, cache_read: 0, cache_write: 0 } }),
    ]
    for (const measure of ['time', 'output', 'calls'] as const) {
      const rows = CostModel.activities(events, measure, 'activity')
      const values = rows.map((r) => r.share)
      for (let i = 1; i < values.length; i++) expect(values[i - 1]).toBeGreaterThanOrEqual(values[i])
      const sum = values.reduce((a, b) => a + b, 0)
      expect(Math.abs(sum - 1)).toBeLessThanOrEqual(0.001)
    }
    const byTime = CostModel.activities(events, 'time', 'activity')
    expect(byTime[0].ms).toBe(5000)
  })
})

describe('CostModel.perFinishedTask', () => {
  /** a task that finished: a commit after one tool call */
  function finishedTask(id: string, output: number): ProcessEvent[] {
    return [
      ev({ id: `${id}-e`, ts: at(1), session_id: id, task_id: 't', raw_tool: 'Edit', tokens: { input: 0, output, cache_read: 0, cache_write: 0 } }),
      ev({ id: `${id}-c`, ts: at(1, 11), session_id: id, task_id: 't', event_type: 'commit', raw_tool: '', commit_sha: 'abc' }),
    ]
  }
  /** a task that did not finish: three tool calls, no verified end (score rule: 3+ steps counts) */
  function unfinishedTask(id: string, output: number): ProcessEvent[] {
    return [1, 2].map((n) => ev({ id: `${id}-${n}`, ts: at(1, 9 + n), session_id: id, task_id: 't', raw_tool: 'Read', tokens: { input: 0, output, cache_read: 0, cache_write: 0 } }))
      .concat(ev({ id: `${id}-3`, ts: at(1, 12), session_id: id, task_id: 't', raw_tool: 'Read' }))
  }
  /** a task with one tool call and no end: not scored */
  function questionTask(id: string): ProcessEvent[] {
    return [ev({ id: `${id}-q`, ts: at(1), session_id: id, task_id: 't', raw_tool: 'Read' })]
  }

  test('null only when there are no tasks', () => {
    expect(CostModel.perFinishedTask([])).toBeNull()
  })

  test('4 finished tasks: perTask is the average and finished is 4', () => {
    const events = [1, 2, 3, 4].flatMap((i) => finishedTask(`s${i}`, 1000))
    expect(CostModel.perFinishedTask(events)).toEqual({ output: 4000, finished: 4, perTask: 1000, tasks: 4, perAnyTask: 1000 })
  })

  test('no finished tasks: perTask is 0 but perAnyTask is the real cost per task', () => {
    const events = [1, 2, 3].map((i) => ev({ id: `u${i}`, ts: at(1), session_id: `s${i}`, task_id: `t${i}`, raw_tool: 'Read', tokens: { input: 0, output: 900, cache_read: 0, cache_write: 0 } }))
    const r = CostModel.perFinishedTask(events)!
    expect(r.finished).toBe(0)
    expect(r.tasks).toBe(3)
    expect(r.perAnyTask).toBe(900)
  })

  test('6 finished tasks: perTask averages the output', () => {
    const events = [1, 2, 3, 4, 5, 6].flatMap((i) => finishedTask(`s${i}`, 1000))
    expect(CostModel.perFinishedTask(events)).toEqual({ output: 6000, finished: 6, perTask: 1000, tasks: 6, perAnyTask: 1000 })
  })

  // finished is one rule on every page: a commit, or a passing test after the last failure; many calls alone is not finished
  test('a task with 3 or more tool calls but no commit and no passing test is not finished', () => {
    const events = [1, 2, 3, 4].flatMap((i) => finishedTask(`s${i}`, 1000)).concat(unfinishedTask('u', 500))
    const r = CostModel.perFinishedTask(events)
    expect(r?.finished).toBe(4)
  })

  test('a task with fewer than 3 tool calls and no end is not finished', () => {
    const events = [1, 2, 3, 4].flatMap((i) => finishedTask(`s${i}`, 1000)).concat(questionTask('q'))
    expect(CostModel.perFinishedTask(events)?.finished).toBe(4)
  })

  test('tasks but none finished: finished is 0, not null', () => {
    const r = CostModel.perFinishedTask(questionTask('q'))
    expect(r?.finished).toBe(0)
  })
})

describe('CostModel custom mapping', () => {
  const custom: ProcessConfig = {
    ...DEFAULT_CONFIG,
    mapping: [{ tool: 'Edit', group: 'Writing code', step: 'edit' }, ...DEFAULT_CONFIG.mapping],
  }

  test('a custom rule renames the activity in activities()', () => {
    const events = [ev({ id: 'x', ts: at(1), raw_tool: 'Edit', duration_ms: 1000 })]
    expect(CostModel.activities(events, 'time', 'activity')[0].name).not.toBe('Writing code/edit')
    expect(CostModel.activities(events, 'time', 'activity', custom)[0].name).toBe('Writing code/edit')
  })

  test('a custom rule is used by days() for waiting detection', () => {
    const waitingRule: ProcessConfig = {
      ...DEFAULT_CONFIG,
      mapping: [{ tool: 'Read', group: 'Prompt', step: 'prompt' }, ...DEFAULT_CONFIG.mapping],
    }
    const events = [ev({ id: 'r', ts: at(1), raw_tool: 'Read', duration_ms: 2000 })]
    expect(CostModel.days(events, at(1), at(1))[0].otherMs).toBe(2000)
    expect(CostModel.days(events, at(1), at(1), waitingRule)[0].waitingMs).toBe(2000)
  })
})
