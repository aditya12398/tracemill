import { describe, expect, test } from 'bun:test'

import { TaskBootstrap } from './task-bootstrap'

const VALUES = [
  { taskId: 't1', value: 1, runs: 2 },
  { taskId: 't2', value: 0, runs: 3 },
  { taskId: 't3', value: 0.5, runs: 1 },
  { taskId: 't4', value: 1, runs: 4 },
]

describe('TaskBootstrap', () => {
  test('the same seed gives the same range', () => {
    expect(TaskBootstrap.range(VALUES, 7)).toEqual(TaskBootstrap.range(VALUES, 7))
  })

  test('the mean is the mean of task values and the range contains it', () => {
    const r = TaskBootstrap.range(VALUES, 7)
    expect(r).not.toBeNull()
    expect(r!.mean).toBeCloseTo(0.625, 12)
    expect(r!.lo).toBeLessThanOrEqual(r!.mean)
    expect(r!.hi).toBeGreaterThanOrEqual(r!.mean)
    expect(r!.tasks).toBe(4)
    expect(r!.runs).toBe(10)
  })

  test('two tasks that always pass give 1, 1, 1', () => {
    const r = TaskBootstrap.range(
      [
        { taskId: 'a', value: 1, runs: 1 },
        { taskId: 'b', value: 1, runs: 1 },
      ],
      3,
    )
    expect(r).toEqual({ mean: 1, lo: 1, hi: 1, tasks: 2, runs: 2 })
  })

  test('the order of the input does not change the result', () => {
    const reversed = [...VALUES].reverse()
    expect(TaskBootstrap.range(reversed, 11)).toEqual(TaskBootstrap.range(VALUES, 11))
  })

  test('one task gives lo = hi = mean', () => {
    const r = TaskBootstrap.range([{ taskId: 'only', value: 0.25, runs: 4 }], 5)
    expect(r).toEqual({ mean: 0.25, lo: 0.25, hi: 0.25, tasks: 1, runs: 4 })
  })

  test('no tasks gives null', () => {
    expect(TaskBootstrap.range([], 1)).toBeNull()
  })
})
