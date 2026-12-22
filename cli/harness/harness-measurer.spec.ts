import { describe, expect, test } from 'bun:test'

import { HarnessMeasurer } from './harness-measurer'
import type { RunRecord } from './run-record'

function run(over: Partial<RunRecord> = {}): RunRecord {
  return {
    v: 1, id: 'r', at: 0, harnessId: 'h1', model: 'm1', taskId: 't1', set: 'check', repeat: 0,
    passed: true, tokens: 10, durationMs: 1, mistakes: [], codeSteps: 0, modelSteps: 0,
    ...over,
  }
}

describe('HarnessMeasurer.measure', () => {
  test('tokens of failed runs are included in tokensPerFinished', () => {
    const m = HarnessMeasurer.measure([
      run({ id: 'a', taskId: 't1', passed: true, tokens: 10 }),
      run({ id: 'b', taskId: 't2', passed: false, tokens: 30 }),
    ])
    expect(m.tokensPerFinished).toBe(40)
  })

  test('one run without a token count makes the total unknown, not smaller', () => {
    expect(HarnessMeasurer.measure([run({ id: 'a', taskId: 't1', tokens: 10 }), run({ id: 'b', taskId: 't2', tokens: null })]).tokensPerFinished).toBeNull()
  })

  test('no run passed gives null for tokensPerFinished, not 0 or Infinity', () => {
    const m = HarnessMeasurer.measure([run({ passed: false }), run({ id: 'x', passed: false })])
    expect(m.tokensPerFinished).toBeNull()
    expect(m.finished).not.toBeNull()
    expect(m.finished!.mean).toBe(0)
  })

  test('broken runs are excluded from every measure and counted in broken', () => {
    const m = HarnessMeasurer.measure([
      run({ id: 'a', passed: true, tokens: 10 }),
      run({ id: 'b', passed: null, tokens: 1000, codeSteps: 5, modelSteps: 5, mistakes: ['x'] }),
    ])
    expect(m.broken).toBe(1)
    expect(m.tokensPerFinished).toBe(10)
    expect(m.codeShare).toBeNull()
    expect(m.repeatRate).toBeNull()
  })

  test('repeatRate for signatures [a], [a,b], [a] is 2/4', () => {
    const m = HarnessMeasurer.measure([
      run({ id: 'r1', at: 1, mistakes: ['a'] }),
      run({ id: 'r2', at: 2, mistakes: ['a', 'b'] }),
      run({ id: 'r3', at: 3, mistakes: ['a'] }),
    ])
    expect(m.repeatRate).toBeCloseTo(0.5, 12)
  })

  test('repeatRate looks at earlier runs by at, then id, not by list position', () => {
    const m = HarnessMeasurer.measure([
      run({ id: 'late', at: 9, mistakes: ['a'] }),
      run({ id: 'early', at: 1, mistakes: ['a'] }),
    ])
    expect(m.repeatRate).toBeCloseTo(0.5, 12)
  })

  test('repeatRate is null when there are no mistakes', () => {
    expect(HarnessMeasurer.measure([run()]).repeatRate).toBeNull()
  })

  test('unequal repeats weigh each task once in finished', () => {
    const one = run({ id: 'a', taskId: 'easy', passed: true })
    const many = Array.from({ length: 9 }, (_, i) => run({ id: `m${i}`, taskId: 'hard', at: i + 1, passed: false }))
    const m = HarnessMeasurer.measure([one, ...many])
    expect(m.finished!.mean).toBeCloseTo(0.5, 12)
    expect(m.finished!.tasks).toBe(2)
    expect(m.finished!.runs).toBe(10)
  })

  test('consistency is the share of tasks with 2+ counted runs that passed every time', () => {
    const m = HarnessMeasurer.measure([
      run({ id: 'a1', taskId: 'steady', passed: true }),
      run({ id: 'a2', taskId: 'steady', passed: true }),
      run({ id: 'b1', taskId: 'flaky', passed: true }),
      run({ id: 'b2', taskId: 'flaky', passed: false }),
      run({ id: 'c1', taskId: 'single', passed: true }),
    ])
    expect(m.consistency).toBeCloseTo(0.5, 12)
  })

  test('consistency is null when no task has two counted runs', () => {
    expect(HarnessMeasurer.measure([run({ taskId: 'a' }), run({ id: 'z', taskId: 'b' })]).consistency).toBeNull()
  })

  test('codeShare is code steps over all steps, null when there are none', () => {
    const m = HarnessMeasurer.measure([run({ codeSteps: 3, modelSteps: 1 })])
    expect(m.codeShare).toBeCloseTo(0.75, 12)
    expect(HarnessMeasurer.measure([run()]).codeShare).toBeNull()
  })

  test('no runs at all gives null ranges and zero broken', () => {
    expect(HarnessMeasurer.measure([])).toEqual({
      finished: null, tokensPerFinished: null, repeatRate: null, consistency: null, codeShare: null, broken: 0,
    })
  })
})

describe('HarnessMeasurer.lift', () => {
  test('identical runs give a lift with mean 0', () => {
    const base = [run({ id: 'a', taskId: 't1', passed: true }), run({ id: 'b', taskId: 't2', passed: false })]
    const other = base.map((r) => ({ ...r, id: `o${r.id}` }))
    const r = HarnessMeasurer.lift(base, other, 4)
    expect(r).not.toBeNull()
    expect(r!.mean).toBe(0)
  })

  test('a model difference throws, because lift needs one model', () => {
    const base = [run({ taskId: 't1', model: 'm1' })]
    const other = [run({ id: 'o', taskId: 't1', model: 'm2' })]
    expect(() => HarnessMeasurer.lift(base, other)).toThrow()
  })

  test('disjoint tasks give null', () => {
    const base = [run({ taskId: 't1' })]
    const other = [run({ id: 'o', taskId: 't2' })]
    expect(HarnessMeasurer.lift(base, other)).toBeNull()
  })

  test('lift is other minus base per shared task', () => {
    const base = [run({ id: 'a', taskId: 't1', passed: false })]
    const other = [run({ id: 'b', taskId: 't1', passed: true })]
    expect(HarnessMeasurer.lift(base, other, 2)!.mean).toBe(1)
  })
})
