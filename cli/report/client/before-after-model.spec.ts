import { describe, expect, test } from 'bun:test'

import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison } from '../../../hooks/process/analysis/comparison'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { BeforeAfterModel, type SideFigures } from './before-after-model'

function side(over: Partial<SideFigures> = {}): SideFigures {
  return {
    measured: { time: 6, output: 6, steps: 6 },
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

  test('ranges: each measure gives the lowest and highest per-task value of one request, so a mean over few tasks shows its spread', () => {
    const events = [...[1, 2, 3].map((i) => call(`a-${i}`, 's1', 'a', 1000 + i)), call('b-1', 's2', 'b', 2000)]
    const r = BeforeAfterModel.ranges(events)
    expect(r.steps).toEqual({ low: 1, high: 3 })
  })

  test('withRanges adds the range text of both sides to every row but the finish rate', () => {
    const events = [...[1, 2, 3].map((i) => call(`a-${i}`, 's1', 'a', 1000 + i)), call('b-1', 's2', 'b', 2000)]
    const f = BeforeAfterModel.figures(events)
    const rows = BeforeAfterModel.withRanges(BeforeAfterModel.rows(f, f), BeforeAfterModel.ranges(events), BeforeAfterModel.ranges(events))
    expect(rows.find((x) => x.id === 'steps')!.aRange).toBe('1.0 to 3.0')
  })

  const request = (id: string, session: string, task: string, ts: number): ProcessEvent =>
    ({ ...call(id, session, task, ts), event_type: 'user_prompt', raw_tool: '', prompt_tag: 'new_request' }) as ProcessEvent

  test('time per task counts only gaps inside a task, not the gap before the next request', () => {
    // 2s + 3s inside task a, 4s inside task b, and a 60s wait (shorter than idleMs) before the next request
    const events = [call('a-1', 's1', 'a', 1_000), call('a-2', 's1', 'a', 3_000), call('a-3', 's1', 'a', 6_000), request('b-1', 's1', 'b', 66_000), call('b-2', 's1', 'b', 70_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(4_500)
  })

  test('a stage change inside one request keeps its gap, though the recorder starts a new task there', () => {
    const events = [request('p', 's1', 'T-1', 0), { ...call('e', 's1', 'T-2', 5_000), stage: 'Build' }, { ...call('t', 's1', 'T-3', 9_000), stage: 'Test' }]
    const summary = RunComparison.summarize(events, 'r', { mapper: ActivityMapper.shared(DEFAULT_CONFIG.mapping), config: DEFAULT_CONFIG })
    expect(summary.total.ms).toBe(9_000)
  })

  test('one request that crosses a stage move keeps its whole time', () => {
    const move = { ...call('m', 's1', 'T-2', 7_000), event_type: 'stage_move', raw_tool: '', stage: 'Test' } as ProcessEvent
    const events = [request('p', 's1', 'T-1', 0), call('e', 's1', 'T-1', 5_000), move, { ...call('t', 's1', 'T-2', 9_000), stage: 'Test' }]
    const summary = RunComparison.summarize(events, 'r', { mapper: ActivityMapper.shared(DEFAULT_CONFIG.mapping), config: DEFAULT_CONFIG })
    expect(summary.total.ms).toBe(9_000)
  })

  test('subagents working at the same time as the main thread: the time is counted once, none dropped', () => {
    const agent = (id: string, child: string, ts: number): ProcessEvent => ({ ...call(id, 's1', 'T-1', ts), actor: { kind: 'agent', agent_id: child } })
    // two subagents and the main thread interleaved over 10s of one request
    const events = [request('p', 's1', 'T-1', 0), agent('x1', 'x', 2_000), agent('y1', 'y', 3_000), call('m1', 's1', 'T-1', 5_000), agent('x2', 'x', 7_000), agent('y2', 'y', 10_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(10_000)
  })

  test('the wait before an approval or a correction counts; only a new request breaks the time', () => {
    const said = (id: string, ts: number, prompt_tag: 'approval' | 'correction'): ProcessEvent => ({ ...request(id, 's1', 'T-1', ts), prompt_tag })
    const events = [request('p', 's1', 'T-1', 0), call('a', 's1', 'T-1', 2_000), said('ok', 32_000, 'approval'), call('b', 's1', 'T-1', 35_000), said('no', 95_000, 'correction'), call('c', 's1', 'T-1', 100_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(100_000)
  })

  test('time per task keeps each session\'s own gaps when two sessions run at once', () => {
    // 10s of work in each session, interleaved
    const events = [call('a-1', 's1', 't', 1_000), call('b-1', 's2', 't', 4_000), call('a-2', 's1', 't', 11_000), call('b-2', 's2', 't', 14_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(10_000)
  })

  const inRange = (events: ProcessEvent[]): { mean: number; low: number; high: number } => {
    const mean = BeforeAfterModel.figures(events).activeMsPerTask
    const { low, high } = BeforeAfterModel.ranges(events).time!
    expect(mean).toBeGreaterThanOrEqual(low)
    expect(mean).toBeLessThanOrEqual(high)
    return { mean, low, high }
  }

  test('ranges: a request the recorder split at stage changes keeps the mean inside the range', () => {
    const at = (task: string, ts: number, stage: string): ProcessEvent => ({ ...call(`${ts}`, 's1', task, ts), stage })
    const events = [at('T-1', 0, 'Explore'), at('T-1', 2_000, 'Explore'), at('T-2', 7_000, 'Build'), at('T-2', 9_000, 'Build'), at('T-3', 18_000, 'Test'), at('T-3', 23_000, 'Test')]
    expect(Math.round(inRange(events).mean)).toBe(7_667)
  })

  test('ranges: one value per request, each the time per task in it', () => {
    // the first request is split into two tasks over 10s, the second is one task of 2s
    const events = [request('p', 's1', 'T-1', 0), call('a', 's1', 'T-2', 10_000), request('q', 's1', 'T-3', 60_000), call('b', 's1', 'T-3', 62_000)]
    expect(inRange(events)).toEqual({ mean: 4_000, low: 2_000, high: 5_000 })
  })

  test('ranges: a subagent still carrying an earlier task id does not push the mean outside', () => {
    const events = [request('p', 's1', 'T-1', 0), call('a', 's1', 'T-1', 10_000), request('q', 's1', 'T-2', 20_000), call('late', 's1', 'T-1', 29_000), call('b', 's1', 'T-2', 30_000)]
    inRange(events)
  })

  test('a machine message tagged as a new request does not break the time', () => {
    const notice = { ...request('n', 's1', 'T-2', 60_000), intent: '<task-notification> <task-id>x</task-id>' } as ProcessEvent
    const events = [request('p', 's1', 'T-1', 0), call('a', 's1', 'T-1', 5_000), notice, call('b', 's1', 'T-2', 65_000)]
    expect(BeforeAfterModel.figures(events).activeMsPerTask).toBe(32_500)
    expect(inRange(events).low).toBe(32_500)
  })

  test('ranges: requests joined by shared tasks give the same groups, in the same order, and the same ranges', () => {
    // pinned from the version before the grouping was made linear: a later request joins two earlier groups, one request has no task
    const t = (id: string, task: string, ts: number, session = 's1'): ProcessEvent => ({ ...call(id, session, task, ts), tokens: { input: 0, output: 10, cache_read: 0, cache_write: 0 } })
    const ask = (id: string, task: string, ts: number, session = 's1'): ProcessEvent => ({ ...request(id, session, task, ts), tokens: { input: 0, output: 10, cache_read: 0, cache_write: 0 } })
    const events = [
      ask('p1', 'a', 0), t('a1', 'a', 2_000),
      ask('p2', 'b', 10_000), t('b1', 'b', 13_000), t('b2', 'b', 14_000),
      ask('p3', 'a', 20_000), t('a2', 'a', 24_000),
      ask('p4', '', 30_000), t('l1', '', 31_000),
      ask('p5', 'c', 40_000), t('c1', 'c', 45_000),
      ask('p6', 'a', 50_000), t('m1', 'b', 51_000), t('m2', 'a', 57_000),
      ask('q1', 'd', 5_000, 's2'), t('d1', 'd', 9_000, 's2'), t('d2', 'c', 12_000, 's2'),
    ]
    const groups = BeforeAfterModel['requestGroups'](events).map((g) => g.map((e) => e.id))
    expect(groups).toEqual([['q1', 'd1', 'd2', 'p4', 'l1'], ['p5', 'c1'], ['p2', 'b1', 'b2', 'p1', 'a1', 'p3', 'a2', 'p6', 'm1', 'm2']])
    expect(BeforeAfterModel.ranges(events)).toEqual({
      time: { low: 4_000, high: 8_500 }, output: { low: 20, high: 50 }, loops: { low: 0, high: 0 }, rework: { low: 0, high: 0 }, steps: { low: 1, high: 3 },
    })
  })

  test('ranges: grouping 4,000 requests that share one task id (100k events) is linear, well under 500 ms', () => {
    // the quadratic version took about 7.5 s here; the linear one a few tens of ms, so 500 ms leaves room for a loaded machine
    const events: ProcessEvent[] = []
    for (let r = 0; r < 4_000; r++) {
      events.push(request(`${r}-p`, 's1', 'T-1', r * 100_000))
      for (let i = 1; i < 25; i++) events.push(call(`${r}-${i}`, 's1', 'T-1', r * 100_000 + i * 1_000))
    }
    const start = performance.now()
    const groups = BeforeAfterModel['requestGroups'](events)
    const ms = performance.now() - start
    expect(groups.length).toBe(1)
    expect(groups[0]!.length).toBe(100_000)
    expect(ms).toBeLessThan(500)
  }, 30_000)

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

describe('BeforeAfterModel: unmeasured tasks', () => {
  const task = (id: string, ts: number, output: number, type = 'tool_call'): ProcessEvent => ({
    v: 1, id: `${id}-${ts}`, ts, run_id: 'r', session_id: 's', task_id: id, case: 'c', stage: 'Build', event_type: type, raw_tool: 'Edit', command_head: '',
    command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
    tokens: { input: 0, output, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
  }) as ProcessEvent

  test('each average divides by the tasks measured for it, not by all tasks', () => {
    // t1: 2 calls 10s apart with tokens; t2: one reply only, so no time, no calls
    const f = BeforeAfterModel.figures([task('t1', 0, 500), task('t1', 10_000, 500), task('t2', 2_000_000, 300, 'model_turn'), task('t3', 4_000_000, 0)])
    expect(f.tasks).toBe(3)
    expect(f.measured).toEqual({ time: 1, output: 2, steps: 2 })
    expect([f.activeMsPerTask, f.outputPerTask, f.stepsPerTask]).toEqual([10_000, 650, 1.5])
  })

  test('a side with nothing measured reads not measured, and gives no range', () => {
    const none = [task('t1', 0, 0, 'model_turn')]
    const rows = BeforeAfterModel.rows(BeforeAfterModel.figures(none), BeforeAfterModel.figures([task('t1', 0, 900), task('t1', 5_000, 900)]))
    for (const id of ['time', 'output', 'steps']) {
      expect(rows.find((r) => r.id === id)).toMatchObject({ aText: 'not measured', verdict: 'same', verdictText: 'not measured' })
    }
    expect(BeforeAfterModel.ranges(none).output).toBeUndefined()
  })
})

