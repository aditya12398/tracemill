import { expect, test } from 'bun:test'

import { HotspotFixture } from './hotspot-fixture'
import { HotspotRanker } from './hotspot-ranker'
import type { SessionTally } from './hotspot-types'
import { SqliteHotspotSource } from './sqlite-hotspot-source'
import { session, StubSource, tally } from './hotspot-test-data'

const DAY = 86_400_000

/** n sessions each touching the file `perSession` times with `trouble` events in total spread evenly */
function spread(path: string, sessions: number, perSession: number, troublePerSession: number): SessionTally[] {
  return Array.from({ length: sessions }, (_, i) => session(`s${i}`, { [path]: tally(perSession, troublePerSession) }))
}

function merge(...parts: SessionTally[][]): SessionTally[] {
  const by = new Map<string, SessionTally>()
  for (const part of parts) for (const s of part) {
    const cur = by.get(s.sessionId)
    if (cur) for (const [p, t] of s.files) cur.files.set(p, t)
    else by.set(s.sessionId, { sessionId: s.sessionId, files: new Map(s.files) })
  }
  return [...by.values()]
}

test('H-01: ranked by perTouch, ties by troubleEvents, touches, path', () => {
  const src = new StubSource(merge(
    spread('low.ts', 3, 2, 0), // 0 per touch
    spread("hi.ts", 3, 2, 2), // 6 touches, 6 trouble: 1.0
    spread('mid.ts', 3, 2, 1), // 0.5
    spread('b.ts', 3, 2, 1), // 0.5, same trouble and touches: path breaks the tie
    spread('big.ts', 3, 4, 2), // 6/12 = 0.5 with more trouble: first
  ))
  const r = HotspotRanker.rank(src, 'demo', 'all', 0)
  expect(r.files.map((f) => f.path)).toEqual(['hi.ts', 'big.ts', 'b.ts', 'mid.ts', 'low.ts'])
  expect(r.files.map((f) => f.rank)).toEqual([1, 2, 3, 4, 5])
  expect(r.totalFiles).toBe(5)
  expect(r.rankedFiles).toBe(5)
})

test('H-01 boundaries: 3 tasks and 5 touches rank; 2 tasks and 5, or 3 tasks and 4, are low confidence', () => {
  const src = new StubSource(merge(
    [session('a', { 'ok.ts': tally(2, 1), 'two.ts': tally(3, 3), 'four.ts': tally(2, 2) }),
     session('b', { 'ok.ts': tally(2, 1), 'two.ts': tally(2, 2), 'four.ts': tally(1, 1) }),
     session('c', { 'ok.ts': tally(1, 1), 'four.ts': tally(1, 1) })],
  ))
  const r = HotspotRanker.rank(src, 'demo', 'all', 0)
  const by = Object.fromEntries(r.files.map((f) => [f.path, f]))
  // no task ids in this stub, so tasks falls back to the session count
  expect(by['ok.ts']).toMatchObject({ sessions: 3, tasks: 3, touches: 5, lowConfidence: false, rank: 1 })
  expect(by['two.ts']).toMatchObject({ sessions: 2, tasks: 2, touches: 5, lowConfidence: true, rank: null })
  expect(by['four.ts']).toMatchObject({ sessions: 3, tasks: 3, touches: 4, lowConfidence: true, rank: null })
  expect(r.rankedFiles).toBe(1)
})

test('low-confidence files come last by troubleEvents, with rank null', () => {
  const src = new StubSource([
    session('a', { 'low1.ts': tally(1, 1), 'low2.ts': tally(1, 1), 'low3.ts': tally(1, 1), 'good.ts': tally(5, 0) }),
    session('b', { 'good.ts': tally(5, 0), 'low3.ts': tally(1, 1) }),
    session('c', { 'good.ts': tally(5, 0), 'low3.ts': tally(1, 1) }),
  ])
  const r = HotspotRanker.rank(src, 'demo', 'all', 0)
  expect(r.files.map((f) => f.path)).toEqual(['good.ts', 'low3.ts', 'low1.ts', 'low2.ts'])
  expect(r.files.map((f) => f.rank)).toEqual([1, null, null, null])
})

test('a file with 6 touches in 3 tasks inside 1 session is ranked', () => {
  const fx = new HotspotFixture().add(
    Array.from({ length: 6 }, (_, i) => ({ id: `k${i}`, ts: i + 1, session: 's1', task: `t${i % 3}`, files: ['f.ts'] })),
  )
  const r = HotspotRanker.rank(new SqliteHotspotSource(fx.path), 'demo', 'all', 0)
  expect(r.files[0]).toMatchObject({ path: 'f.ts', touches: 6, sessions: 1, tasks: 3, lowConfidence: false, rank: 1 })
  expect(r.rankedFiles).toBe(1)
})

test('a file with 6 touches in 2 tasks is not ranked', () => {
  const fx = new HotspotFixture().add(
    Array.from({ length: 6 }, (_, i) => ({ id: `k${i}`, ts: i + 1, session: 's1', task: `t${i % 2}`, files: ['f.ts'] })),
  )
  const r = HotspotRanker.rank(new SqliteHotspotSource(fx.path), 'demo', 'all', 0)
  expect(r.files[0]).toMatchObject({ path: 'f.ts', touches: 6, tasks: 2, lowConfidence: true, rank: null })
  expect(r.rankedFiles).toBe(0)
})

test('one session only: nothing is ranked', () => {
  const r = HotspotRanker.rank(new StubSource([session('a', { 'a.ts': tally(50, 50) })]), 'demo', 'all', 0)
  expect(r.rankedFiles).toBe(0)
  expect(r.totalFiles).toBe(1)
  expect(r.files[0]!.lowConfidence).toBe(true)
})

test('empty source gives an empty report', () => {
  const r = HotspotRanker.rank(new StubSource([], ['corrections']), 'nope', '30d', 123)
  expect(r).toEqual({ case_name: 'nope', window: '30d', generatedAt: 123, totalFiles: 0, rankedFiles: 0, files: [], signalsMissing: ['corrections'] })
})

test('limit cuts files but not the counts', () => {
  const src = new StubSource(merge(spread('a.ts', 3, 2, 1), spread('b.ts', 3, 2, 0), spread('c.ts', 3, 2, 0)))
  const r = HotspotRanker.rank(src, 'demo', 'all', 0, 2)
  expect(r.files.length).toBe(2)
  expect(r.totalFiles).toBe(3)
  expect(r.rankedFiles).toBe(3)
})

test('perTouch is rounded to 4 decimals', () => {
  const r = HotspotRanker.rank(new StubSource(spread('a.ts', 3, 1, 0).map((s, i) => session(s.sessionId, { 'a.ts': tally(i === 0 ? 4 : 1, i === 0 ? 1 : 0) }))), 'demo', 'all', 0)
  expect(r.files[0]!.touches).toBe(6)
  expect(r.files[0]!.perTouch).toBe(0.1667)
})

test('rankTallies sums time, tokens and breakdowns, cuts evidence at 20, and ignores weight 0', () => {
  const a = tally(5, 25, { ms: 10, tokens: 3 })
  const b = tally(5, 25, { ms: 20, tokens: 4 })
  const out = HotspotRanker.rankTallies([
    { tally: session('a', { 'f.ts': a }), weight: 1 },
    { tally: session('b', { 'f.ts': b }), weight: 2 },
    { tally: session('c', { 'f.ts': tally(5, 5) }), weight: 0 },
  ])
  const f = out.files[0]!
  expect(f).toMatchObject({ touches: 15, troubleEvents: 75, agentTimeMs: 50, tokens: 11, sessions: 2, lowConfidence: true })
  expect(f.breakdown.loops.count).toBe(75)
  expect(f.breakdown.loops.evidence.length).toBe(20)
  expect(out.ranked).toBe(0)
})

test('a step that is both a loop and a failure counts once in troubleEvents and in both breakdown lines', () => {
  const fx = new HotspotFixture().add(
    ['s1', 's2', 's3'].flatMap((s) => [
      { id: `${s}a`, ts: 1, session: s, files: ['f.ts'], mode: 'loop', outcome: 'fail' as const },
      { id: `${s}b`, ts: 2, session: s, files: ['f.ts'] },
    ]),
  )
  const r = HotspotRanker.rank(new SqliteHotspotSource(fx.path), 'demo', 'all', 0)
  const f = r.files[0]!
  expect(f.touches).toBe(6)
  expect(f.troubleEvents).toBe(3)
  expect(f.breakdown.loops.count).toBe(3)
  expect(f.breakdown.toolErrors.count).toBe(3)
  expect(f.perTouch).toBe(0.5)
})

test('H-01: the 30d window includes a step at exactly 30 days and excludes one 1 ms older', () => {
  const now = 100 * DAY
  const edge = now - 30 * DAY
  const fx = new HotspotFixture().add([
    { id: 'in', ts: edge, files: ['f.ts'] },
    { id: 'out', ts: edge - 1, files: ['f.ts'] },
    { id: 'new', ts: now, files: ['f.ts'] },
  ])
  const src = new SqliteHotspotSource(fx.path)
  expect(HotspotRanker.rank(src, 'demo', '30d', now).files[0]!.touches).toBe(2)
  expect(HotspotRanker.rank(src, 'demo', 'all', now).files[0]!.touches).toBe(3)
})

test('performance: 200,000 steps over 2,000 files and 40 sessions rank in under 5 s', () => {
  const fx = new HotspotFixture()
  const steps = Array.from({ length: 200_000 }, (_, i) => ({
    id: `p${i}`, ts: i, session: `s${i % 40}`, task: `t${i % 7}`, files: [`src/f${i % 2000}.ts`],
    tool: i % 5 === 0 ? 'Edit' : i % 11 === 0 ? 'Bash' : 'Read', head: i % 11 === 0 && i % 5 !== 0 ? 'bun' : '', sub: i % 11 === 0 && i % 5 !== 0 ? 'test' : '',
    outcome: i % 13 === 0 ? ('fail' as const) : ('ok' as const), mode: i % 17 === 0 ? 'loop' : '', ms: 10, tin: 1, tout: 1,
  }))
  fx.add(steps)
  const src = new SqliteHotspotSource(fx.path)
  const t0 = performance.now()
  const r = HotspotRanker.rank(src, 'demo', 'all', 0, 20)
  const ms = performance.now() - t0
  console.log(`HOTSPOTS RANK 200000 steps, 2000 files: ${Math.round(ms)}ms`)
  expect(r.totalFiles).toBe(2000)
  expect(ms).toBeLessThan(5000)
}, 60_000)
