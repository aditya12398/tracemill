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
    const events = ['s1', 's2'].flatMap((s) => [1, 2, 3].map((i) => call(`${s}-${i}`, s, 't', 1000 + i)))
    const f = BeforeAfterModel.figures(events)
    expect(f.tasks).toBe(2)
    expect(f.finished).toBe(2)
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
