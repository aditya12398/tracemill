import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { MistakeTrend } from './mistake-trend'
import type { TaskProfile } from './task-profiler'
import { TaskProfiler } from './task-profiler'

const prof = (n: number, over: Partial<TaskProfile> = {}): TaskProfile => ({
  key: `k${String(n).padStart(2, '0')}`, session_id: 's', task_id: 'T', run_id: 'r', case: 'c',
  started: n * 1000, harness: 'h', model: 'm', problem_class: 'bugfix', reason: '', request: '',
  finished: true, steps: 1, loops: 0, rework: 0, detours: 0, stagesRecorded: true, corrections: 0,
  ...over,
})

/** tasks 1..n in start order, with the given counts for each */
const tasks = (counts: Array<Partial<TaskProfile>>): TaskProfile[] => counts.map((c, i) => prof(i + 1, c))

describe('MistakeTrend.of', () => {
  test('hand-worked values: earlier half is the first floor(n/2) tasks by start', () => {
    const list = tasks([
      { corrections: 2, loops: 1 }, { corrections: 1 }, { corrections: 0, rework: 1 }, { corrections: 1 }, { corrections: 1 },
      { corrections: 0 }, { corrections: 1, loops: 1 }, { corrections: 0 }, { corrections: 0 }, { corrections: 0 },
    ])
    const trend = MistakeTrend.of(list, 5)
    expect(trend.earlierTasks).toBe(5)
    expect(trend.laterTasks).toBe(5)
    expect(trend.rows).toEqual([
      { measure: 'corrections', earlier: 5, later: 1, earlierPerTask: 1, laterPerTask: 0.2, change: 'down' },
      { measure: 'loops', earlier: 1, later: 1, earlierPerTask: 0.2, laterPerTask: 0.2, change: 'same' },
      { measure: 'rework', earlier: 1, later: 0, earlierPerTask: 0.2, laterPerTask: 0, change: 'same' },
    ])
  })

  test('sorts by start, not by input order', () => {
    const list = tasks([{ corrections: 0 }, { corrections: 0 }]).reverse()
    expect(MistakeTrend.of(list, 1).earlierTasks).toBe(1)
    const ties = [prof(1, { key: 'b', started: 5, corrections: 0 }), prof(1, { key: 'a', started: 5, corrections: 3 })]
    expect(MistakeTrend.of(ties, 1).rows![0]).toMatchObject({ earlier: 3, later: 0 })
  })

  test('a change of 2 is same, 3 is up, -2 is same, -3 is down', () => {
    const change = (earlier: number, later: number): string =>
      MistakeTrend.of(tasks([{ corrections: earlier }, { corrections: later }]), 1).rows![0]!.change
    expect([change(0, 2), change(0, 3), change(2, 0), change(3, 0)]).toEqual(['same', 'up', 'same', 'down'])
  })

  test('change is judged on counts, not on rates', () => {
    // earlier 2 tasks, 2 corrections (1.00 a task); later 2 tasks, 1 correction (0.50 a task): a rate drop of 0.50, a count drop of 1
    const list = tasks([{ corrections: 1 }, { corrections: 1 }, { corrections: 1 }, { corrections: 0 }])
    const row = MistakeTrend.of(list, 2).rows![0]!
    expect([row.earlier, row.later, row.change]).toEqual([2, 1, 'same'])
  })

  test('nine tasks at tooFew 5 are too few; ten are enough', () => {
    expect(MistakeTrend.of(tasks(Array(9).fill({})), 5).rows).toBeNull()
    expect(MistakeTrend.of(tasks(Array(10).fill({})), 5).rows).not.toBeNull()
  })

  test('an odd count gives the extra task to the later half', () => {
    const trend = MistakeTrend.of(tasks(Array(9).fill({})), 4)
    expect([trend.earlierTasks, trend.laterTasks]).toEqual([4, 5])
    expect(trend.rows).not.toBeNull()
  })

  test('one task, or no tasks, is too few', () => {
    expect(MistakeTrend.of(tasks([{ corrections: 4 }]), 5).rows).toBeNull()
    expect(MistakeTrend.of([], 5)).toEqual({ earlierTasks: 0, laterTasks: 0, rows: null })
  })

  test('all zero is same on every row', () => {
    const rows = MistakeTrend.of(tasks(Array(10).fill({})), 5).rows!
    expect(rows.map((r) => r.change)).toEqual(['same', 'same', 'same'])
    expect(rows.map((r) => r.earlierPerTask)).toEqual([0, 0, 0])
  })
})

describe('MistakeTrend.byClass', () => {
  test('only classes with enough tasks in both halves, in PROBLEM_CLASSES order', () => {
    const bug = Array.from({ length: 10 }, (_, i) => prof(i + 1, { problem_class: 'bugfix', corrections: i < 5 ? 2 : 0 }))
    const feature = Array.from({ length: 10 }, (_, i) => prof(i + 11, { problem_class: 'feature', corrections: 0 }))
    const docs = Array.from({ length: 4 }, (_, i) => prof(i + 21, { problem_class: 'docs' }))
    const out = MistakeTrend.byClass([...feature, ...docs, ...bug], 5)
    expect(out.map((x) => x.problem_class)).toEqual(['bugfix', 'feature'])
    expect(out[0]!.trend.rows![0]).toMatchObject({ earlier: 10, later: 0, change: 'down' })
  })

  test('a class with enough tasks in one half only is left out', () => {
    // 9 tasks at tooFew 5: the earlier half has 4, the later has 5
    const lopsided = Array.from({ length: 9 }, (_, i) => prof(i + 1, { problem_class: 'ops', corrections: i < 4 ? 1 : 0 }))
    expect(MistakeTrend.byClass(lopsided, 5)).toEqual([])
  })
})

describe('MistakeTrend.words', () => {
  test('reads as change, then the counts', () => {
    const row = (change: 'up' | 'down' | 'same', earlier: number, later: number) =>
      ({ measure: 'corrections' as const, earlier, later, earlierPerTask: 0, laterPerTask: 0, change })
    expect([MistakeTrend.words(row('up', 1, 4)), MistakeTrend.words(row('down', 8, 2)), MistakeTrend.words(row('same', 0, 1))])
      .toEqual(['up, 1 to 4', 'down, 8 to 2', 'no clear change, 0 to 1'])
  })
})

describe('corrections in TaskProfiler', () => {
  let n = 0
  const ev = (over: Partial<ProcessEvent> = {}): ProcessEvent => {
    n += 1
    return {
      v: 1, id: `s:${n}`, ts: n * 1000, run_id: 'r', session_id: 's', task_id: 'T-1', case: 'c', stage: 'Build',
      event_type: 'tool_call', raw_tool: 'Read', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' },
      intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
      duration_ms: 0, commit_sha: '', source: 'live', approximate: false, ...over,
    }
  }
  const correction = (actor: 'main' | 'agent' = 'main') =>
    ev({ event_type: 'user_prompt', raw_tool: '', intent: 'no, not that', prompt_tag: 'correction', actor: { kind: actor } })

  test('counts the main agent corrections of a task, not subagent ones', () => {
    const ask = ev({ event_type: 'user_prompt', raw_tool: '', intent: 'fix it', prompt_tag: 'new_request' })
    const [p] = TaskProfiler.of([ask, correction(), correction(), correction('agent'), ev()], DEFAULT_CONFIG)
    expect(p!.corrections).toBe(2)
  })

  test('a task with no corrections has 0', () => {
    const ask = ev({ event_type: 'user_prompt', raw_tool: '', intent: 'fix it', prompt_tag: 'new_request' })
    expect(TaskProfiler.of([ask, ev()], DEFAULT_CONFIG)[0]!.corrections).toBe(0)
  })
})

describe('rework with no recorded stages', () => {
  const tasks = (stagesRecorded: boolean) => Array.from({ length: 4 }, (_, i) => ({
    key: `k${i}`, started: i, problem_class: 'general', loops: 0, rework: 0, corrections: 0, stagesRecorded,
  })) as unknown as Parameters<typeof MistakeTrend.of>[0]

  test('is left out, since a return could not have been seen', () => {
    expect(MistakeTrend.of(tasks(false), 2).rows!.map((r) => r.measure)).toEqual(['corrections', 'loops'])
    expect(MistakeTrend.of(tasks(true), 2).rows!.map((r) => r.measure)).toEqual(['corrections', 'loops', 'rework'])
  })
})
