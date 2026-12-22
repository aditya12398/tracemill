import { describe, expect, test } from 'bun:test'

import { PairedOutcome } from './paired-outcome'
import type { RunRecord } from './run-record'

function run(over: Partial<RunRecord> = {}): RunRecord {
  return {
    v: 1, id: 'r', at: 0, harnessId: 'h', model: 'm', taskId: 't1', set: 'check', repeat: 0,
    passed: true, tokens: 1, durationMs: 1, mistakes: [], codeSteps: 0, modelSteps: 0,
    ...over,
  }
}

describe('PairedOutcome', () => {
  test('wins are tasks other passes and base fails; losses the reverse; the rest are same', () => {
    const base = [
      run({ id: 'a', taskId: 'w', passed: false }),
      run({ id: 'b', taskId: 'l', passed: true }),
      run({ id: 'c', taskId: 's', passed: true }),
      run({ id: 'd', taskId: 'z', passed: false }),
    ]
    const other = [
      run({ id: 'e', taskId: 'w', passed: true }),
      run({ id: 'f', taskId: 'l', passed: false }),
      run({ id: 'g', taskId: 's', passed: true }),
      run({ id: 'h', taskId: 'z', passed: false }),
    ]
    expect(PairedOutcome.of(base, other)).toEqual({ wins: 1, losses: 1, same: 2 })
  })

  test('the majority of a side counts per task; a tie within a side counts as not passed', () => {
    const base = [
      run({ id: 'a1', taskId: 't', passed: true }),
      run({ id: 'a2', taskId: 't', passed: false }),
      run({ id: 'b1', taskId: 'u', passed: true }),
      run({ id: 'b2', taskId: 'u', passed: true }),
      run({ id: 'b3', taskId: 'u', passed: false }),
    ]
    const other = [
      run({ id: 'c1', taskId: 't', passed: false }),
      run({ id: 'c2', taskId: 't', passed: false }),
      run({ id: 'd1', taskId: 'u', passed: false }),
    ]
    // t: base tie counts as not passed, other not passed -> same
    // u: base majority passed, other not passed -> loss
    expect(PairedOutcome.of(base, other)).toEqual({ wins: 0, losses: 1, same: 1 })
  })

  test('broken runs are not counted; tasks not shared on both sides are left out', () => {
    const base = [run({ id: 'a', taskId: 't', passed: true }), run({ id: 'x', taskId: 'only-base', passed: true })]
    const other = [run({ id: 'b', taskId: 't', passed: null }), run({ id: 'y', taskId: 'only-other', passed: true })]
    expect(PairedOutcome.of(base, other)).toEqual({ wins: 0, losses: 0, same: 0 })
  })
})
