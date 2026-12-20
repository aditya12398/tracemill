import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SqliteTrajectoryStore } from '../sqlite-trajectory-store'
import { FileTimeBuilder } from './file-time-builder'
import { step } from './step-fixture'

let dir = ''
let store: SqliteTrajectoryStore
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-ftb-'))
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
})
afterEach(async () => { store.close(); await rm(dir, { recursive: true, force: true }) })

const build = () => new FileTimeBuilder(store).build()
const one = (path: string, caseName = 'c1') => build().files.find((f) => f.path === path && f.case_name === caseName)!

test('H-06: two agents on a.ts at once: agent_ms 10000, union_ms 6000, touches 2', () => {
  store.upsertSteps([
    step({ id: 'a', ts: 1000, duration_ms: 5000, files: ['a.ts'], actor_kind: 'agent' }),
    step({ id: 'b', ts: 2000, duration_ms: 5000, files: ['a.ts'], actor_kind: 'agent' }),
  ])
  expect(one('a.ts')).toMatchObject({ agent_ms: 10000, subagent_ms: 10000, union_ms: 6000, touches: 2 })
})

test('sequential steps: union equals the sum; a main and an agent step split subagent_ms', () => {
  store.upsertSteps([
    step({ id: 'a', ts: 1000, duration_ms: 500, files: ['a.ts'] }),
    step({ id: 'b', ts: 5000, duration_ms: 700, files: ['a.ts'], actor_kind: 'agent' }),
  ])
  expect(one('a.ts')).toMatchObject({ agent_ms: 1200, union_ms: 1200, subagent_ms: 700 })
})

test('a step touching 3 files counts its duration for all 3; duration 0 adds a touch and no time', () => {
  store.upsertSteps([
    step({ id: 'a', ts: 1000, duration_ms: 300, files: ['x', 'y', 'z'] }),
    step({ id: 'b', ts: 2000, duration_ms: 0, files: ['x'] }),
  ])
  const { files } = build()
  expect(files.map((f) => [f.path, f.agent_ms, f.touches]).sort()).toEqual([['x', 300, 2], ['y', 300, 1], ['z', 300, 1]])
})

test('the same path in two cases stays separate', () => {
  store.upsertSteps([
    step({ id: 'a', case_name: 'c1', ts: 1, duration_ms: 10, files: ['p'] }),
    step({ id: 'b', case_name: 'c2', ts: 1, duration_ms: 20, files: ['p'] }),
  ])
  expect(one('p', 'c1').agent_ms).toBe(10)
  expect(one('p', 'c2').agent_ms).toBe(20)
})

test('evidence: the 20 longest steps, longest first, ids real', () => {
  store.upsertSteps(Array.from({ length: 50 }, (_, i) => step({ id: `s${i}`, ts: 1000 + i, duration_ms: i + 1, files: ['big.ts'], src_offset: i })))
  const { files, evidence } = build()
  expect(files[0]!.touches).toBe(50)
  const ev = evidence.filter((e) => e.path === 'big.ts')
  expect(ev.length).toBe(20)
  expect(ev.map((e) => e.pos)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  expect(ev[0]).toMatchObject({ step_id: 's49', duration_ms: 50, src_offset: 49 })
  expect(ev[19]!.duration_ms).toBe(31)
})

test('performance: 200,000 step_file pairs under 5 s', () => {
  const rows = []
  for (let i = 0; i < 200_000; i++) rows.push(step({ id: `s${i}`, ts: i, duration_ms: 5, files: [`f${i % 2000}.ts`], src_offset: i }))
  for (let i = 0; i < rows.length; i += 20_000) store.upsertSteps(rows.slice(i, i + 20_000))
  const t0 = performance.now()
  const { files } = build()
  const ms = performance.now() - t0
  console.log(`FILE TIME BUILD 200000 pairs, ${files.length} files: ${Math.round(ms)}ms`)
  expect(files.length).toBe(2000)
  expect(ms).toBeLessThan(5000)
}, 60_000)
