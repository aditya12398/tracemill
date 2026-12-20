import { afterEach, beforeEach, expect, test } from 'bun:test'

import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import { DatabaseHotspotSource } from './database-hotspot-source'
import { SeededDb } from './seeded-db.fixture'

let d: SeededDb
const NOW = 1_700_100_000_000
beforeEach(async () => {
  d = await SeededDb.create()
  let n = 0
  // hot.ts: 3 sessions x 3 touches (9), the first two of each fail; thin.ts: 1 session, 2 touches
  for (const s of ['s1', 's2', 's3']) {
    d.session(s, 'alpha')
    for (let i = 0; i < 3; i++) { n++; d.step({ id: `h${n}`, project: 'alpha', session: s, ts: NOW - n * 1000, offset: n, outcome: i < 2 ? 'fail' : 'ok', tool: 'Edit', files: ['hot.ts'] }) }
  }
  for (let i = 0; i < 2; i++) { n++; d.step({ id: `h${n}`, project: 'alpha', session: 's1', ts: NOW - n * 1000, offset: n, outcome: 'fail', tool: 'Edit', files: ['thin.ts'] }) }
  d.session('s9', 'beta')
  d.step({ id: 'b1', project: 'beta', session: 's9', ts: NOW, offset: 1, files: ['other.ts'] })
})
afterEach(async () => { await d.close() })

test('Q-01: ranked rows come first, low-confidence after with the notice; numbers equal task 19', () => {
  const r = new DatabaseHotspotSource(() => NOW).hotspots(d.db, { limit: 50, project: 'alpha' })
  const src = new SqliteHotspotSource(d.path)
  const direct = HotspotRanker.rank(src, 'alpha', 'all', NOW)
  src.close()
  expect(r.rows.map((x) => x.fields.file)).toEqual(direct.files.map((f) => f.path))
  expect(r.rows[0]!.fields).toEqual({ file: 'hot.ts', touches: 9, trouble_events: 6, per_touch: 0.6667, sessions: 3, confidence: 'ranked' })
  expect(r.rows[1]!.fields.confidence).toBe('low')
  expect(r.rows[0]!.fields.per_touch).toBe(direct.files[0]!.perTouch)
  expect(r.total).toBe(2)
  expect(r.notices).toContain('1 files have too little history to rank (needs 3 sessions and 5 touches)')
})

test('Q-01: each row has up to 5 evidence refs that are real log lines', () => {
  const r = new DatabaseHotspotSource(() => NOW).hotspots(d.db, { limit: 50, project: 'alpha' })
  const hot = r.rows[0]!
  expect(hot.evidence.length).toBe(5)
  expect(hot.evidence_total).toBe(6)
  for (const e of hot.evidence) expect(e.src_file).toBe('/events/alpha/' + e.src_file.split('/').pop())
})

test('no project ranks every project together; the file filter narrows; window 30d drops old steps', () => {
  const all = new DatabaseHotspotSource(() => NOW).hotspots(d.db, { limit: 50 })
  expect(all.total).toBe(3)
  expect(new DatabaseHotspotSource(() => NOW).hotspots(d.db, { limit: 50, file: 'thin.ts' }).total).toBe(1)
  expect(new DatabaseHotspotSource(() => NOW + 40 * 86_400_000).hotspots(d.db, { limit: 50, window: '30d' }).total).toBe(0)
})
