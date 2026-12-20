import { expect, test } from 'bun:test'

import { ScopeMeasurer } from './scope-measurer'
import { MeasuredHistorySource } from './measured-history-source'
import type { MeasureSource } from './measure-source'
import { task } from './task-facts.fixture'

const lookup = { passed: () => false }
const goals = { verdictsFor: () => null, judgeId: () => null }

test('counts and per-task values, mode filter handled by the source', () => {
  const all = [task({ mode: 'fix' }), task({ mode: 'build', outcome: 'failing' }), task({ mode: 'build', steps: 0 })]
  const src: MeasureSource = {
    tasksInScope: () => all,
    finishedTasks: (mode) => all.filter((t) => !mode || t.mode === mode),
    context: () => ({ medianTokensPerTask: 1000, medianMsPerTask: 60_000 }),
  }
  const h = new MeasuredHistorySource(src, ScopeMeasurer.standard(src, lookup, goals).measures)
  expect(h.finishedTaskCount()).toBe(3)
  expect(h.finishedTaskCount('build')).toBe(2)
  expect(h.perTaskValues('success', 'build')).toEqual([0, 1])
  expect(h.perTaskValues('reliability')).toEqual([1, 1]) // steps 0 has no value
})

test('100,000 finished tasks under 5 s', () => {
  const t = task()
  const all = Array.from({ length: 100_000 }, () => ({ ...t }))
  const src: MeasureSource = { tasksInScope: () => all, finishedTasks: () => all, context: () => ({ medianTokensPerTask: 1000, medianMsPerTask: 60_000 }) }
  const h = new MeasuredHistorySource(src, ScopeMeasurer.standard(src, lookup, goals).measures)
  const t0 = performance.now()
  for (const axis of ['success', 'reliability', 'focus', 'efficiency', 'autonomy', 'quality'] as const) expect(h.perTaskValues(axis)).toHaveLength(100_000)
  const ms = performance.now() - t0
  console.log(`perTaskValues 6 axes x 100000 tasks: ${Math.round(ms)} ms`)
  expect(ms).toBeLessThan(5000)
})
