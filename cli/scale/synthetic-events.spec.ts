import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { SyntheticEvents } from './synthetic-events'

const FIRST20 = JSON.parse(readFileSync(join(import.meta.dir, 'fixtures', 'first20.json'), 'utf8'))

test('make with default options matches the frozen first 20 events of the original generator', () => {
  const events = SyntheticEvents.make(1000)
  expect(events.length).toBe(1000)
  expect(events.slice(0, 20)).toEqual(FIRST20)
})

test('stream(1000) yields the exact same sequence as make(1000)', () => {
  expect([...SyntheticEvents.stream(1000)]).toEqual(SyntheticEvents.make(1000))
})

test('same seed produces identical events; seed 8 differs', () => {
  expect(SyntheticEvents.make(200, { seed: 7 })).toEqual(SyntheticEvents.make(200, { seed: 7 }))
  expect(SyntheticEvents.make(200, { seed: 8 })).not.toEqual(SyntheticEvents.make(200, { seed: 7 }))
})

test('files: 2000 produces skewed touches with top path >= 20x median and 4%..7% overall failure rate', () => {
  const events = SyntheticEvents.make(100_000, { files: 2000 })
  const counts = new Map<string, number>()
  let fails = 0
  let hotTotal = 0
  let hotFails = 0
  for (const e of events) {
    if (e.outcome.status === 'fail') fails++
    for (const p of e.file_paths) {
      counts.set(p, (counts.get(p) ?? 0) + 1)
      const m = /^\/p\/f(\d+)\.ts$/.exec(p)
      if (m && Number(m[1]) < 20) {
        hotTotal++
        if (e.outcome.status === 'fail') hotFails++
      }
    }
  }
  expect(counts.size).toBeGreaterThan(0)
  expect(counts.size).toBeLessThanOrEqual(2000)
  const sorted = [...counts.values()].sort((a, b) => a - b)
  const top = sorted[sorted.length - 1]!
  const median = sorted[Math.floor(sorted.length / 2)]!
  expect(top).toBeGreaterThanOrEqual(20 * median)
  const failRate = fails / events.length
  expect(failRate).toBeGreaterThanOrEqual(0.04)
  expect(failRate).toBeLessThanOrEqual(0.07)
  expect(hotFails / hotTotal).toBeGreaterThan(0.11)
  expect(hotFails / hotTotal).toBeLessThan(0.19)
})
