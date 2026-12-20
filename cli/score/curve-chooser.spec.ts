import { expect, test } from 'bun:test'

import { AXIS_IDS, type AxisId } from './axis-id'
import { CurveChooser } from './curve-chooser'
import type { HistorySource } from './history-source'
import type { TaskMode } from './task-mode'

class FakeHistory implements HistorySource {
  constructor(private total: number, private perMode: number, private value: (i: number) => number = (i) => i + 1) {}
  finishedTaskCount(mode?: TaskMode): number {
    return mode ? this.perMode : this.total
  }
  perTaskValues(_axis: AxisId, mode?: TaskMode): number[] {
    return Array.from({ length: mode ? this.perMode : this.total }, (_, i) => this.value(i))
  }
}

test('total 5 and 19 give the default curve, early estimate', () => {
  for (const total of [0, 5, 19]) {
    const r = CurveChooser.choose(new FakeHistory(total, total), 'build')
    expect(r.curve.kind).toBe('default')
    expect(r.earlyEstimate).toBe(true)
    expect(r.finishedTotal).toBe(total)
  }
})

test('total 20 with mode count 19 gives own all, not early', () => {
  const r = CurveChooser.choose(new FakeHistory(20, 19), 'fix')
  expect(r.curve.kind).toBe('own')
  expect(r.curve.mode).toBe('all')
  expect(r.earlyEstimate).toBe(false)
})

test('mode count 20 gives own with that mode', () => {
  const r = CurveChooser.choose(new FakeHistory(30, 20), 'fix')
  expect(r.curve.mode).toBe('fix')
  expect(r.curve.version).toMatch(/^own-1:fix:20:/)
  expect(r.earlyEstimate).toBe(false)
})

test('total 500', () => {
  const r = CurveChooser.choose(new FakeHistory(500, 3), 'ops')
  expect(r.curve.version).toMatch(/^own-1:all:500:/)
  expect(r.finishedTotal).toBe(500)
})

test('all-equal values map to 70', () => {
  const r = CurveChooser.choose(new FakeHistory(30, 30, () => 0.9), 'build')
  for (const a of AXIS_IDS) expect(r.curve.map(a, 0.9)).toBe(70)
})
