import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../hooks/process/event'
import { BeforeAfterModel, type SideFigures } from './before-after-model'

function side(over: Partial<SideFigures> = {}): SideFigures {
  return {
    tasks: 6,
    finished: 4,
    activeMsPerTask: 0,
    outputPerTask: 0,
    loopsPerTask: 0,
    reworkPerTask: 0,
    stepsPerTask: 0,
    ...over,
  }
}

function row(a: SideFigures, b: SideFigures, id: string) {
  const found = BeforeAfterModel.rows(a, b).find((r) => r.id === id)
  if (!found) throw new Error(`no row ${id}`)
  return found
}


// the same task id reused in two sessions is two tasks, as FinishedTasks counts them
function call(id: string, session: string, task: string, ts: number): ProcessEvent {
  return {
    v: 1, run_id: 'r', session_id: session, task_id: task, case: 'demo', stage: 'Build', event_type: 'tool_call',
    raw_tool: 'Read', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '',
    outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 1000,
    commit_sha: '', source: 'live', approximate: false, ts, id,
  } as ProcessEvent
}

describe('BeforeAfterModel', () => {
  test('finished never exceeds tasks when a task id repeats across sessions', () => {
    // each task ends in a commit, so each is finished; the same task id in two sessions is two tasks
    const events = ['s1', 's2'].flatMap((s) => [...[1, 2, 3].map((i) => call(`${s}-${i}`, s, 't', 1000 + i)), { ...call(`${s}-c`, s, 't', 1010), event_type: 'commit', raw_tool: '', commit_sha: `${s}c` } as ProcessEvent])
    const f = BeforeAfterModel.figures(events)
    expect(f.tasks).toBe(2)
    expect(f.finished).toBe(2)
  })

  test('ranges: each measure gives the lowest and highest single-task value, so a mean over few tasks shows its spread', () => {
    const events = [...[1, 2, 3].map((i) => call(`a-${i}`, 's1', 'a', 1000 + i)), call('b-1', 's1', 'b', 2000)]
    const r = BeforeAfterModel.ranges(events)
    expect(r.steps).toEqual({ low: 1, high: 3 })
  })

  test('withRanges adds the range text of both sides to every row but the finish rate', () => {
    const events = [...[1, 2, 3].map((i) => call(`a-${i}`, 's1', 'a', 1000 + i)), call('b-1', 's1', 'b', 2000)]
    const f = BeforeAfterModel.figures(events)
    const rows = BeforeAfterModel.withRanges(BeforeAfterModel.rows(f, f), BeforeAfterModel.ranges(events), BeforeAfterModel.ranges(events))
    expect(rows.find((x) => x.id === 'steps')!.aRange).toBe('1.0 to 3.0')
  })

  test('time per task counts only gaps inside a task, not the gap between two tasks', () => {
    // 2s + 3s inside task a, 4s inside task b, and a 60s gap (shorter than idleMs) between them
    const events = [call('a-1', 's1', 'a', 1_000), call('a-2', 's1', 'a', 3_000), call('a-3', 's1', 'a', 6_000), call('b-1', 's1', 'b', 66_000), call('b-2', 's1', 'b', 70_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(4_500)
  })

  test('time per task keeps each task\'s own gaps when two sessions run at once', () => {
    // the same task id in two sessions is two tasks: 10s each, interleaved
    const events = [call('a-1', 's1', 't', 1_000), call('b-1', 's2', 't', 4_000), call('a-2', 's1', 't', 11_000), call('b-2', 's2', 't', 14_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(10_000)
  })

  test('time 73s to 47s is better and reads 36% faster', () => {
    const r = row(side({ activeMsPerTask: 73_000 }), side({ activeMsPerTask: 47_000 }), 'time')
    expect(r.verdict).toBe('better')
    expect(r.verdictText).toBe('36% faster')
  })

  test('output 8.7k to 10.3k is worse and reads 18% more', () => {
    const r = row(side({ outputPerTask: 8_700 }), side({ outputPerTask: 10_300 }), 'output')
    expect(r.verdict).toBe('worse')
    expect(r.verdictText).toBe('18% more')
  })

  test('biggest difference: the largest relative change the chart shows, not a rise from zero on a tiny base', () => {
    const rows = BeforeAfterModel.rows(side({ outputPerTask: 2_160, loopsPerTask: 0, reworkPerTask: 0.4 }), side({ outputPerTask: 16_000, loopsPerTask: 0.2, reworkPerTask: 1.2 }))
    expect(BeforeAfterModel.biggest(rows)!.id).toBe('output')
  })

  test('biggest difference: a rise from zero leads only when nothing else changed', () => {
    const rows = BeforeAfterModel.rows(side({ loopsPerTask: 0 }), side({ loopsPerTask: 0.2 }))
    expect(BeforeAfterModel.biggest(rows)!.id).toBe('loops')
    expect(BeforeAfterModel.biggest(BeforeAfterModel.rows(side(), side()))).toBeNull()
  })

  test('the repeat row is named for repeated failing steps, not loops', () => {
    const r = row(side(), side(), 'loops')
    expect(r.label).toBe('Repeated failing steps per task')
  })

  test('a 5% change is same', () => {
    const r = row(side({ outputPerTask: 1_000 }), side({ outputPerTask: 1_050 }), 'output')
    expect(r.verdict).toBe('same')
  })

  test('finish 67% to 83% is better and reads +16 points', () => {
    const r = row(side({ tasks: 100, finished: 67 }), side({ tasks: 100, finished: 83 }), 'finish')
    expect(r.verdict).toBe('better')
    expect(r.verdictText).toBe('+16 points')
  })

  test('enough is false with 4 tasks on one side and true with 5 on each', () => {
    expect(BeforeAfterModel.enough(side({ tasks: 4 }), side({ tasks: 6 }))).toBe(false)
    expect(BeforeAfterModel.enough(side({ tasks: 5 }), side({ tasks: 5 }))).toBe(true)
  })
})
