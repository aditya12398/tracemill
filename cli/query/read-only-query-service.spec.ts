import { afterEach, beforeEach, expect, test } from 'bun:test'

import { QueryServiceFactory } from './query-service-factory'
import type { ContentReader } from './content-reader'
import { ReadOnlyQueryService } from './read-only-query-service'
import type { QueryRow } from './query-types'
import { SeededDb } from './seeded-db.fixture'

let d: SeededDb
beforeEach(async () => { d = await SeededDb.standard() })
afterEach(async () => { await d.close() })

const OFF: ContentReader = { enabled: false, promptAvailable: false, thinkingAvailable: false, promptHead: () => null, thinking: () => null }
const row = (n: number): QueryRow => ({ fields: { n }, evidence: [], evidence_total: 0 })
let seen: { limit: number }[] = []
const rows = (count: number, total: number) => ({ rows: Array.from({ length: count }, (_, i) => row(i)), total, notices: ['n1'] })

function service(count = 2, total = 2): ReadOnlyQueryService {
  seen = []
  return new ReadOnlyQueryService(d.db, {
    steps: { steps: (_d, o) => { seen.push(o); return rows(count, total) } },
    failures: { failures: (_d, o) => { seen.push(o); return rows(count, total) } },
    hotspots: { hotspots: (_d, o) => { seen.push(o); return rows(count, total) } },
    scores: { scores: (_d, o) => { seen.push(o); return rows(count, total) } },
  }, OFF)
}

test('Q-01: the four methods return the right kind and columns', () => {
  const s = service()
  const o = { limit: 50 }
  expect(s.steps(o).kind).toBe('steps')
  expect(s.steps(o).columns).toEqual(['id', 'time', 'session', 'project', 'stage', 'tool', 'command', 'outcome', 'tokens', 'failure_mode', 'files'])
  expect(s.failures(o).columns).toEqual(['mode', 'name', 'steps', 'sessions', 'last_time'])
  expect(s.hotspots(o).columns).toEqual(['file', 'touches', 'trouble_events', 'per_touch', 'sessions', 'confidence'])
  expect(s.score(o).columns).toEqual(['scope', 'scope_id', 'mode', 'composite', 'grade', 'confidence', 'label', 'judge', 'curve_version', 'success', 'reliability', 'focus', 'efficiency', 'autonomy', 'quality'])
  expect(s.score(o).notices).toEqual(['n1'])
  expect(s.steps(o).content).toBe('off')
})

test('Q-01: cut and the cut note when the total exceeds the rows', () => {
  const a = service(2, 9).steps({ limit: 2 })
  expect(a.cut).toBe(true)
  expect(a.note).toBe('showing 2 of 9; add --limit or a filter')
  expect(service(2, 2).steps({ limit: 50 }).cut).toBe(false)
})

test('Q-01: limit 5000 is clamped to 1000 with a note; 0 becomes 1', () => {
  const s = service()
  const a = s.steps({ limit: 5000 })
  expect(seen[0]!.limit).toBe(1000)
  expect(a.note).toBe('limit cut to 1000')
  s.steps({ limit: 0 })
  expect(seen[1]!.limit).toBe(1)
})

test('Q-01: an empty database says no data yet; filters with no match say what was asked', () => {
  const s = service(0, 0)
  expect(s.steps({ limit: 5, project: 'x' }).note).toBe('nothing found for project x')
  expect(s.failures({ limit: 5, project: 'x', file: 'f' }).note).toBe('nothing found for project x, file f')
  expect(s.steps({ limit: 5 }).note).toBeNull()
  d.db.run('DELETE FROM step')
  expect(s.steps({ limit: 5, project: 'x' }).note).toBe('no data yet')
})

test('Q-02: the class has exactly the five methods; the factory object too', () => {
  expect(Object.getOwnPropertyNames(ReadOnlyQueryService.prototype)).toEqual(['constructor', 'score', 'failures', 'hotspots', 'steps', 'close'])
  const real = QueryServiceFactory.open(d.path, false)
  const names = new Set<string>()
  for (let p = Object.getPrototypeOf(real); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) Object.getOwnPropertyNames(p).forEach((n) => names.add(n))
  names.delete('constructor')
  expect([...names].sort()).toEqual(['close', 'failures', 'hotspots', 'score', 'steps'])
  real.close()
})

test('a source that throws propagates the error unchanged', () => {
  const boom = new Error('boom')
  const s = new ReadOnlyQueryService(d.db, {
    steps: { steps: () => { throw boom } }, failures: { failures: () => rows(0, 0) }, hotspots: { hotspots: () => rows(0, 0) }, scores: { scores: () => rows(0, 0) },
  }, OFF)
  expect(() => s.steps({ limit: 5 })).toThrow(boom)
})

test('huge: 100,000 steps answer the default limit with the cut note in under 2 s', () => {
  const ins = d.db.query(`INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write,
    duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset)
    VALUES (?, 'big', 'sb', 't', ?, '', 'tool_call', 'Bash', '', '', 'ok', 1, 1, 0, 0, 0, 'main', '', '', '', '', '', '/f', ?)`)
  d.db.transaction(() => { for (let i = 0; i < 100_000; i++) ins.run(`big${i}`, i, i) })()
  d.db.close()
  const real = QueryServiceFactory.open(d.path, false)
  const t0 = performance.now()
  const a = real.steps({ limit: 50, project: 'big' })
  const ms = performance.now() - t0
  real.close()
  expect(a.total).toBe(100_000)
  expect(a.rows.length).toBe(50)
  expect(a.note).toBe('showing 50 of 100000; add --limit or a filter')
  expect(ms).toBeLessThan(2000)
  d.db = new (require('bun:sqlite').Database)(d.path)
})
