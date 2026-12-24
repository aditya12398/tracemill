import { expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BenchmarkLoader } from './benchmark-loader'

const SWE = {
  id: 'swe-bench-verified', name: 'SWE-bench Verified', metric: 'resolved, percent', kind: 'percent',
  description: 'Resolved share of software engineering tasks.', source_url: 'https://www.swebench.com/',
}
const TAU = {
  id: 'tau-bench', name: 'tau-bench', metric: 'pass^k, percent', kind: 'percent',
  description: 'Consistency of agent tool use over repeated trials.', source_url: 'https://github.com/sierra-research/tau-bench',
}
const TERM = {
  id: 'terminal-bench-2', name: 'Terminal-Bench 2.0', metric: 'task accuracy, percent', kind: 'percent',
  description: 'Accuracy on terminal tasks.', source_url: 'https://www.tbench.ai/',
}
const METR = {
  id: 'metr-time-horizon', name: 'METR time horizon', metric: '50% task time horizon, minutes', kind: 'minutes',
  description: 'Task length an agent completes half the time.', source_url: 'https://metr.org/',
}

function point(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'p1', benchmark: 'swe-bench-verified', subject: 'Demo point A', value: 40,
    metric: 'resolved, percent', kind: 'percent', date: '2026-12-20',
    source_url: 'https://www.swebench.com/', demo: true, note: 'Placeholder value for layout. Not checked against the source.',
    ...over,
  }
}

function file(points: unknown[], over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 1, data_version: '2026-12-20.1', generated: '2026-12-20',
    benchmarks: [SWE, TAU, TERM, METR], points, ...over,
  }
}

function write(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'tm-'))
  const path = join(dir, 'benchmarks.json')
  writeFileSync(path, text)
  return path
}

function loadJson(obj: unknown) {
  return new BenchmarkLoader(write(JSON.stringify(obj))).load()
}

test('shipped benchmarks.json loads with 4 benchmarks and only checked results, each with its source', () => {
  const r = new BenchmarkLoader().load()
  expect(r.errors).toEqual([])
  expect(r.file).not.toBeNull()
  expect(r.file!.benchmarks.map((b) => b.id).sort()).toEqual(
    ['metr-time-horizon', 'swe-bench-verified', 'tau-bench', 'terminal-bench-2'],
  )
  expect(new Set(r.points.map((p) => p.benchmark))).toEqual(new Set(['swe-bench-verified', 'metr-time-horizon']))
  for (const p of r.points) {
    expect(p.demo).toBe(false)
    expect(p.verified_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(p.note!.length).toBeGreaterThan(0)
    expect(p.source_url.startsWith('https://')).toBe(true)
    expect(p.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(p.metric.length).toBeGreaterThan(0)
  }
})

test('missing file gives file null and a not found error without throwing', () => {
  const r = new BenchmarkLoader(join(tmpdir(), 'tm-does-not-exist', 'benchmarks.json')).load()
  expect(r.file).toBeNull()
  expect(r.points).toEqual([])
  expect(r.errors[0]).toContain('not found')
})

test('zero-byte, array, invalid JSON and wrong schema each give file null and one error', () => {
  for (const text of ['', '[]', '{not json', JSON.stringify(file([], { schema: 2 })), 'null', '"text"']) {
    const r = new BenchmarkLoader(write(text)).load()
    expect(r.file).toBeNull()
    expect(r.points).toEqual([])
    expect(r.errors.length).toBe(1)
  }
})

test('percent boundaries: 100 and 0 load, 100.1 is skipped', () => {
  expect(loadJson(file([point({ id: 'a', value: 100 }), point({ id: 'b', value: 0 }), point({ id: 'c', value: 100.1 })])).points.map((p) => p.id)).toEqual(['a', 'b'])
})

test('minutes: 0 is skipped, 0.1 loads', () => {
  const m = (id: string, value: number) => point({ id, benchmark: 'metr-time-horizon', kind: 'minutes', metric: '50% task time horizon, minutes', source_url: 'https://metr.org/', value })
  expect(loadJson(file([m('zero', 0), m('small', 0.1)])).points.map((p) => p.id)).toEqual(['small'])
})

test('dates: real calendar dates only', () => {
  const ok = loadJson(file([point({ id: 'leap', date: '2026-02-28' })]))
  expect(ok.points.length).toBe(1)
  for (const [i, date] of (['2026-02-30', '2026-13-01', '26-01-01'] as const).entries()) {
    const r = loadJson(file([point({ id: `bad${i}`, date })]))
    expect(r.points.length).toBe(0)
    expect(r.errors.length).toBe(1)
  }
})

test('demo false needs verified_on', () => {
  expect(loadJson(file([point({ id: 'a', demo: false })])).points.length).toBe(0)
  const r = loadJson(file([point({ id: 'b', demo: false, verified_on: '2026-12-19' })]))
  expect(r.points.map((p) => p.id)).toEqual(['b'])
})

test('source_url rules: https only, no whitespace, at most 300 characters', () => {
  const good = 'https://example.org/a'
  const bad = [
    'http://example.org/a',
    'javascript:alert(1)',
    'https://example.org/a b',
    'https://example.org/' + 'a'.repeat(301 - 'https://example.org/'.length),
  ]
  expect(loadJson(file([point({ id: 'good', source_url: good })])).points.length).toBe(1)
  for (const [i, url] of bad.entries()) {
    expect(loadJson(file([point({ id: `bad${i}`, source_url: url })])).points.length).toBe(0)
  }
})

test('duplicate ids, unknown benchmark, kind mismatch are skipped; one bad point leaves 7 of 8', () => {
  const good = Array.from({ length: 7 }, (_, i) => point({ id: `g${i}`, value: 10 + i }))
  const r = loadJson(file([...good, point({ id: 'g0', value: 50 })]))
  expect(r.points.length).toBe(7)
  expect(r.errors.length).toBe(1)
  expect(loadJson(file([point({ id: 'x', benchmark: 'unknown' })])).points.length).toBe(0)
  expect(loadJson(file([point({ id: 'y', kind: 'minutes' })])).points.length).toBe(0)
  const mixed = loadJson(file([...good, point({ id: 'z', kind: 'minutes' })]))
  expect(mixed.points.length).toBe(7)
  expect(mixed.errors.length).toBe(1)
})

test('file over 1048576 bytes is rejected; exactly 1048576 bytes is parsed', () => {
  const base = JSON.stringify(file([point({ id: 'a' })]))
  const pad = (n: number) => base + ' '.repeat(n - base.length)
  const over = new BenchmarkLoader(write(pad(1048577))).load()
  expect(over.file).toBeNull()
  expect(over.errors).toEqual(['benchmark file too large'])
  const exact = new BenchmarkLoader(write(pad(1048576))).load()
  expect(exact.file).not.toBeNull()
  expect(exact.points.length).toBe(1)
})

test('__proto__ and unknown fields are not copied', () => {
  const body = JSON.stringify(file([point({ id: 'proto' })]))
  const hostile = body.replace('"id":"proto"', '"id":"proto","extra":"x","__proto__":{"polluted":true}')
  const r = new BenchmarkLoader(write(hostile)).load()
  expect(r.points.length).toBe(1)
  expect(Object.getPrototypeOf(r.points[0])).toBe(Object.prototype)
  expect(Object.keys(r.points[0]).includes('extra')).toBe(false)
  expect(Object.keys(r.points[0]).includes('__proto__')).toBe(false)
  expect(({} as Record<string, unknown>).polluted).toBeUndefined()
})
