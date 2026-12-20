import { expect, test } from 'bun:test'

import { BenchmarkComparer } from './benchmark-comparer'
import type { BenchmarkFile, BenchmarkPoint, UserResult } from './benchmark-types'

const SWE = {
  id: 'swe-bench-verified', name: 'SWE-bench Verified', metric: 'resolved, percent', kind: 'percent' as const,
  description: 'Resolved share of tasks.', source_url: 'https://www.swebench.com/',
}
const TAU = {
  id: 'tau-bench', name: 'tau-bench', metric: 'pass^k, percent', kind: 'percent' as const,
  description: 'Repeated-trial consistency.', source_url: 'https://github.com/sierra-research/tau-bench',
}
const METR = {
  id: 'metr-time-horizon', name: 'METR time horizon', metric: '50% task time horizon, minutes', kind: 'minutes' as const,
  description: 'Task length completed half the time.', source_url: 'https://metr.org/',
}

function pt(over: Partial<BenchmarkPoint>): BenchmarkPoint {
  return {
    id: 'p', benchmark: 'swe-bench-verified', subject: 'Demo point A', value: 45, metric: 'resolved, percent',
    kind: 'percent', date: '2026-12-20', source_url: 'https://www.swebench.com/', demo: true, ...over,
  }
}

function fixture(points: BenchmarkPoint[]): BenchmarkFile {
  return {
    schema: 1, data_version: '2026-12-20.1', generated: '2026-12-20', benchmarks: [SWE, TAU, METR], points,
  }
}

function user(over: Partial<UserResult>): UserResult {
  return { id: 'u', label: 'Mine', kind: 'percent', value: 50, n: 10, ...over }
}

const ONE = fixture([pt({ id: 'swe-a', value: 45 })])

function relationOf(value: number, point: BenchmarkPoint): string {
  const file = fixture([point])
  const out = new BenchmarkComparer(file).compare([user({ value, kind })])
  return out[0].relation
}

test('percent thresholds: delta exactly 5 and -5 is near, beyond is above or below', () => {
  expect(relationOf(50, pt({ value: 45 }))).toBe('near')
  expect(relationOf(50.1, pt({ value: 45 }))).toBe('above')
  expect(relationOf(40, pt({ value: 45 }))).toBe('near')
  expect(relationOf(39.9, pt({ value: 45 }))).toBe('below')
})

test('minutes thresholds: ratio exactly 1.25 and 0.8 is near', () => {
  const minutes = pt({ id: 'metr-a', benchmark: 'metr-time-horizon', kind: 'minutes', value: 30, metric: '50% task time horizon, minutes', source_url: 'https://metr.org/' })
  const run = (v: number) => new BenchmarkComparer(fixture([minutes])).compare([user({ value: v, kind: 'minutes', benchmarkId: 'metr-time-horizon' })])[0].relation
  expect(run(37.5)).toBe('near')
  expect(run(37.6)).toBe('above')
  expect(run(24)).toBe('near')
  expect(run(23.9)).toBe('below')
})

test('filters by kind and benchmarkId; unknown benchmarkId, empty input and NaN give no rows', () => {
  const f = fixture([
    pt({ id: 'swe-a', value: 45 }),
    pt({ id: 'tau-a', benchmark: 'tau-bench', subject: 'Demo point B', value: 30, metric: 'pass^k, percent', source_url: 'https://github.com/sierra-research/tau-bench' }),
    pt({ id: 'metr-a', benchmark: 'metr-time-horizon', kind: 'minutes', value: 30, metric: '50% task time horizon, minutes', source_url: 'https://metr.org/' }),
  ])
  const c = new BenchmarkComparer(f)
  expect(c.compare([user({ benchmarkId: 'tau-bench' })]).map((x) => x.point.id)).toEqual(['tau-a'])
  expect(c.compare([user({ kind: 'minutes' })]).map((x) => x.point.id)).toEqual(['metr-a'])
  expect(c.compare([user({ benchmarkId: 'nope' })])).toEqual([])
  expect(c.compare([])).toEqual([])
  expect(c.compare([user({ value: Number.NaN })])).toEqual([])
  expect(c.compare([user({ kind: 'minutes', value: 10 })]).map((x) => x.point.id)).toEqual(['metr-a'])
})

test('caveats: demo and small sample in order, then the fixed last line', () => {
  const [c] = new BenchmarkComparer(ONE).compare([user({ n: 4 })])
  expect(c.caveats).toEqual([
    'Demo figure, not checked against the source.',
    'Small sample: 4 tasks.',
    'Different tasks and scoring from the public benchmark: a reference point, not a ranking.',
  ])
  const real = fixture([pt({ id: 'r', demo: false, verified_on: '2026-12-19' })])
  const [d] = new BenchmarkComparer(real).compare([user({ n: 5 })])
  expect(d.caveats).toEqual(['Different tasks and scoring from the public benchmark: a reference point, not a ranking.'])
  expect(d.demo).toBe(false)
})

test('describe gives one line and ends with [demo] for a demo point', () => {
  const [c] = new BenchmarkComparer(ONE).compare([user({ n: 10 })])
  expect(BenchmarkComparer.describe(c)).toBe('Mine 50 vs Demo point A 45 (SWE-bench Verified, resolved, percent, 2026-12-20): near [demo]')
  expect(BenchmarkComparer.describe(c).endsWith('[demo]')).toBe(true)
})

test('ordering: benchmark order, then point value descending, then user result order', () => {
  const f = fixture([
    pt({ id: 'tau-a', benchmark: 'tau-bench', subject: 'Demo point B', value: 30, metric: 'pass^k, percent', source_url: 'https://github.com/sierra-research/tau-bench' }),
    pt({ id: 'swe-low', value: 40 }),
    pt({ id: 'swe-high', value: 65, subject: 'Demo point B' }),
  ])
  const out = new BenchmarkComparer(f).compare([user({ id: 'u1', label: 'first' }), user({ id: 'u2', label: 'second' })])
  expect(out.map((x) => `${x.point.id}/${x.user.id}`)).toEqual([
    'swe-high/u1', 'swe-high/u2', 'swe-low/u1', 'swe-low/u2', 'tau-a/u1', 'tau-a/u2',
  ])
})
