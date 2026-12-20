import { expect, test } from 'bun:test'

import { HotspotRanker } from './hotspot-ranker'
import { HotspotStability } from './hotspot-stability'
import { session, StubSource, tally } from './hotspot-test-data'
import { Mulberry32 } from './mulberry32'

/** 40 sessions; 5 hot files with ten times the trouble of 25 others */
function structured(): StubSource {
  const sessions = Array.from({ length: 40 }, (_, s) => {
    const files: Record<string, ReturnType<typeof tally>> = {}
    for (let f = 0; f < 5; f++) files[`hot${f}.ts`] = tally(2, 1)
    for (let f = 0; f < 25; f++) files[`cold${f}.ts`] = tally(2, (s + f) % 10 === 0 ? 1 : 0)
    return session(`s${s}`, files)
  })
  return new StubSource(sessions)
}

/** 30 files whose per-session trouble is pure noise from one seeded generator */
function noisy(dataSeed: number): StubSource {
  const rnd = new Mulberry32(dataSeed)
  const sessions = Array.from({ length: 30 }, (_, s) => {
    const files: Record<string, ReturnType<typeof tally>> = {}
    for (let f = 0; f < 30; f++) files[`f${f}.ts`] = tally(1 + Math.floor(rnd.next() * 3), Math.floor(rnd.next() * 3))
    return session(`s${s}`, files)
  })
  return new StubSource(sessions)
}

test('H-03: a structured set keeps its top five under resampling', () => {
  const r = HotspotStability.check(structured(), 'demo', 0)
  expect(r.meanOverlap).toBeGreaterThanOrEqual(0.95)
  expect(r.passed).toBe(true)
  expect(r.reason).toBeNull()
  expect(r.topFull.sort()).toEqual(['hot0.ts', 'hot1.ts', 'hot2.ts', 'hot3.ts', 'hot4.ts'])
})

test('H-03: a set with no real structure fails the check', () => {
  const r = HotspotStability.check(noisy(7), 'demo', 0)
  expect(r.meanOverlap).toBeLessThan(0.8)
  expect(r.passed).toBe(false)
})

test('the same seed gives identical output; another seed lands within 0.2', () => {
  const a = HotspotStability.check(noisy(7), 'demo', 0, { seed: 3 })
  expect(HotspotStability.check(noisy(7), 'demo', 0, { seed: 3 })).toEqual(a)
  const b = HotspotStability.check(noisy(7), 'demo', 0, { seed: 4 })
  expect(Math.abs(a.meanOverlap - b.meanOverlap)).toBeLessThan(0.2)
})

test('fewer than 5 sessions cannot pass', () => {
  const four = new StubSource(Array.from({ length: 4 }, (_, i) => session(`s${i}`, { 'a.ts': tally(6, 6) })))
  expect(HotspotStability.check(four, 'demo', 0)).toMatchObject({ passed: false, meanOverlap: 0, reason: 'fewer than 5 sessions' })
})

test('no ranked files cannot pass', () => {
  const none = new StubSource(Array.from({ length: 6 }, (_, i) => session(`s${i}`, { [`f${i}.ts`]: tally(1, 1) })))
  expect(HotspotStability.check(none, 'demo', 0)).toMatchObject({ passed: false, meanOverlap: 0, reason: 'no ranked files' })
})

test('resamples default to 100 and can be set', () => {
  expect(HotspotStability.check(structured(), 'demo', 0).resamples).toBe(100)
  expect(HotspotStability.check(structured(), 'demo', 0, { resamples: 7 }).resamples).toBe(7)
})

test('a mean overlap of exactly 0.8 passes, a little below does not', () => {
  expect(HotspotStability.verdict(0.8)).toBe(true)
  expect(HotspotStability.verdict(4 / 5)).toBe(true)
  expect(HotspotStability.verdict(0.7999)).toBe(false)
  const sum = Array.from({ length: 100 }, () => 4 / 5).reduce((a, b) => a + b, 0) / 100
  expect(HotspotStability.verdict(sum)).toBe(true)
})

test('rankTallies with a weight 0 session ignores it; weights multiply counts', () => {
  const parts = [
    { tally: session('a', { 'x.ts': tally(5, 5) }), weight: 2 },
    { tally: session('b', { 'x.ts': tally(5, 0) }), weight: 0 },
    { tally: session('c', { 'x.ts': tally(5, 5) }), weight: 1 },
  ]
  const f = HotspotRanker.rankTallies(parts).files[0]!
  expect(f).toMatchObject({ touches: 15, troubleEvents: 15, sessions: 2 })
})
