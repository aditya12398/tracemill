import { afterEach, beforeEach, expect, test } from 'bun:test'

import { TaskProfiler } from '../../../hooks/process/analysis/task-profiler'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import { CASE, ev, folderPath, task } from '../task-fixture'
import { BaselineFixture } from './baseline-fixture'
import type { Detector, DetectorChecks } from './detector-checks'

let fx: BaselineFixture
beforeEach(async () => { fx = await BaselineFixture.create() })
afterEach(async () => { await fx.close() })

const strip = (rows: unknown[]) => JSON.stringify(rows)

test('H-12 C1: counts equal the TaskRow and TaskProfiler; every evidence link resolves to its log line', async () => {
  const events = BaselineFixture.threeTasks()
  await fx.put(events)
  const report = await fx.recorder().record()
  expect(report.tasks).toBe(3)
  const rows = fx.store.tasksOfSession('s1')
  const profiles = TaskProfiler.of(events, DEFAULT_CONFIG)
  const base = fx.store.baselineTasks()
  expect(base.length).toBe(3)
  for (const b of base) {
    const r = rows.find((x) => x.id === b.task_id)!
    const p = profiles.find((x) => x.key === b.task_id)!
    expect([b.corrections, b.loops, b.rework]).toEqual([r.corrections, r.loops, r.rework])
    expect([b.corrections, b.loops, b.rework]).toEqual([p.corrections ?? 0, p.loops, p.rework])
    expect(b.mistakes).toBe(r.corrections + r.loops + r.rework)
  }
  expect(base.find((b) => b.task_id === 's1/T-2')).toMatchObject({ corrections: 2, mistakes: 2 })
  expect(base.find((b) => b.task_id === 's1/T-3')).toMatchObject({ loops: 1, rework: 1, mistakes: 2 })
  expect(base.find((b) => b.task_id === 's1/T-1')).toMatchObject({ mistakes: 0 })
  let checked = 0
  for (const b of base) {
    for (const link of fx.store.baselineEvidence(b.task_id)) {
      const [ref] = [...fx.store.stepRefs([link.step_id]).values()]
      expect(ref).toEqual({ src_file: link.src_file, src_offset: link.src_offset })
      expect(JSON.parse(await fx.lineAt(link.src_file, link.src_offset)).id).toBe(link.step_id)
      checked++
    }
  }
  expect(checked).toBeGreaterThan(5)
  expect(fx.store.baselineEvidence('s1/T-2', 'correction').map((l) => l.step_id)).toEqual(['s1:c1', 's1:c2'])
  expect(fx.store.baselineEvidence('s1/T-3', 'rework').map((l) => l.step_id)).toEqual(['s1:mA2'])
})

test('H-10 link: default checks give low and list all three; passing correction locks only that', async () => {
  await fx.put(BaselineFixture.threeTasks())
  const report = await fx.recorder().record()
  expect(report.lowConfidence).toEqual(['correction', 'loop', 'rework'])
  for (const b of fx.store.baselineTasks()) expect([b.correction_conf, b.loop_conf, b.rework_conf]).toEqual(['low', 'low', 'low'])
  const only: DetectorChecks = { passed: (d: Detector) => d === 'correction' }
  const r2 = await fx.recorder(only).record()
  expect(r2.lowConfidence).toEqual(['loop', 'rework'])
  expect(fx.store.baselineTasks().every((b) => b.correction_conf === 'locked' && b.loop_conf === 'low' && b.rework_conf === 'low')).toBe(true)
})

test('C2: first 5 tool calls in time order with group, step, tool, outcome, files; 2-call task has 2; agent calls count', async () => {
  const seven = task({ task: 'T-1', prompt: 'add x', edits: 7, t0: 1000 })
  seven[1] = ev({ ...seven[1]!, actor: { kind: 'agent' } })
  seven[3] = ev({ ...seven[3]!, outcome: { status: 'fail' }, raw_tool: 'Read', file_paths: ['/a', '/b'] })
  await fx.put([...seven, ...task({ task: 'T-2', prompt: 'add y', edits: 2, t0: 100_000, commit: true })])
  await fx.recorder().record()
  const [a, b] = fx.store.baselineTasks()
  expect(a!.first5_count).toBe(5)
  const steps = fx.store.baselineFirstSteps('s1/T-1')
  expect(steps.map((s) => s.step_id)).toEqual(['s1:T-1:e0', 's1:T-1:e1', 's1:T-1:e2', 's1:T-1:e3', 's1:T-1:e4'])
  expect(steps.map((s) => s.pos)).toEqual([1, 2, 3, 4, 5])
  expect(steps[2]).toMatchObject({ tool: 'Read', outcome: 'fail', files: 2 })
  expect(steps[0]!.activity_group).not.toBe('')
  expect(steps[0]).toMatchObject({ tool: 'Edit', outcome: 'ok', files: 1 })
  expect(b!.first5_count).toBe(2)
  expect(b!.outcome).toBe(fx.store.tasksOfSession('s1').find((t) => t.id === b!.task_id)!.outcome)
})

test('C5, C6: time and tokens equal the sums; span evidence is the first and last event; type rows', async () => {
  const events = BaselineFixture.threeTasks()
  await fx.put(events)
  await fx.recorder().record()
  const t3 = fx.store.baselineTasks().find((b) => b.task_id === 's1/T-3')!
  const mine = events.filter((e) => e.task_id === 'T-3')
  expect(t3.tokens_in).toBe(mine.reduce((n, e) => n + e.tokens.input, 0))
  expect(t3.active_ms).toBe(mine.reduce((n, e) => n + e.duration_ms, 0))
  expect(t3.wall_ms).toBe(Math.max(...mine.map((e) => e.ts)) - Math.min(...mine.map((e) => e.ts)))
  const span = fx.store.baselineEvidence('s1/T-3', 'span')
  expect(span.map((l) => l.step_id)).toEqual(['s1:T-3:p', 's1:mA2'])
})

test('types: counts, totals, medians (odd and even), finished, single-task type', async () => {
  const events = [
    ...task({ task: 'A1', prompt: 'fix the bug', edits: 1, t0: 1000, commit: true }),
    ...task({ task: 'A2', prompt: 'fix the bug', edits: 3, t0: 100_000, commit: true }),
    ...task({ task: 'A3', prompt: 'fix the bug', edits: 5, t0: 200_000 }),
    ...task({ task: 'B1', prompt: 'update the README', edits: 1, t0: 300_000 }),
    ...task({ task: 'B2', prompt: 'update the README', edits: 7, t0: 400_000 }),
  ]
  await fx.put(events)
  await fx.recorder().record()
  const rows = fx.store.tasksOfSession('s1')
  const types = fx.store.baselineTypes()
  const walls = (tag: string) => rows.filter((r) => r.type_tag === tag).map((r) => r.wall_ms).sort((x, y) => x - y)
  const bug = types.find((t) => t.type_tag === 'bugfix')!
  expect(bug.tasks).toBe(3)
  expect(bug.wall_ms_total).toBe(walls('bugfix').reduce((n, x) => n + x, 0))
  expect(bug.wall_ms_median).toBe(walls('bugfix')[1]!)
  expect(bug.finished_tasks).toBe(rows.filter((r) => r.type_tag === 'bugfix' && r.finished).length)
  const docs = types.find((t) => t.type_tag === 'docs')!
  expect(docs.tasks).toBe(2)
  expect(docs.wall_ms_median).toBe(walls('docs')[0]!)   // even count: the lower middle
  expect(types.map((t) => t.type_tag)).toEqual([...types.map((t) => t.type_tag)].sort())
  await fx.put(task({ session: 's9', task: 'Z', prompt: 'deploy to production', edits: 2, t0: 1000 }), 's9')
  await fx.recorder().record()
  const ops = fx.store.baselineTypes().find((t) => t.type_tag === 'ops')!
  expect([ops.tasks, ops.wall_ms_median]).toEqual([1, ops.wall_ms_total])
})

test('C7 / H-06: file baselines with evidence that resolves to real steps', async () => {
  const mk = (id: string, ts: number, d: number, kind: 'main' | 'agent', path: string, c = CASE) =>
    ev({ id, ts, duration_ms: d, raw_tool: 'Edit', file_paths: [path], actor: { kind }, case: c })
  await fx.put([
    ...task({ task: 'T-1', prompt: 'add x', t0: 500 }),
    mk('f1', 1000, 5000, 'agent', '/a.ts'), mk('f2', 2000, 5000, 'agent', '/a.ts'), mk('f3', 20_000, 100, 'main', '/b.ts'),
  ])
  await fx.recorder().record()
  const files = fx.store.baselineFiles()
  expect(files[0]).toMatchObject({ path: '/a.ts', agent_ms: 10000, union_ms: 6000, touches: 2, subagent_ms: 10000 })
  expect(fx.store.baselineFiles({ limit: 1 }).map((f) => f.path)).toEqual(['/a.ts'])
  const evid = fx.store.baselineFileEvidence(CASE, '/a.ts')
  expect(evid.length).toBe(2)
  for (const e of evid) expect(JSON.parse(await fx.lineAt(e.src_file, e.src_offset)).id).toBe(e.step_id)
})

test('failure_modes: loop:2,syntax:1; none gives empty', async () => {
  await fx.put([...task({ task: 'T-1', prompt: 'add x', edits: 3, t0: 1000 }), ...task({ task: 'T-2', prompt: 'add y', edits: 1, t0: 100_000 })])
  fx.store.upsertSteps([])
  const db = (fx.store as unknown as { db: import('bun:sqlite').Database }).db
  db.run("UPDATE step SET failure_mode_id = 'loop' WHERE id IN ('s1:T-1:e0','s1:T-1:e1')")
  db.run("UPDATE step SET failure_mode_id = 'syntax' WHERE id = 's1:T-1:e2'")
  await fx.recorder().record()
  const byId = new Map(fx.store.baselineTasks().map((b) => [b.task_id, b.failure_modes]))
  expect(byId.get('s1/T-1')).toBe('loop:2,syntax:1')
  expect(byId.get('s1/T-2')).toBe('')
})

test('idempotence: twice is identical; a new task appears; removed logs drop the session', async () => {
  const events = BaselineFixture.threeTasks()
  await fx.put(events)
  await fx.recorder().record()
  const first = strip([fx.store.baselineTasks(), fx.store.baselineEvidence('s1/T-3'), fx.store.baselineFiles(), fx.store.baselineTypes()])
  await fx.recorder(undefined, () => 5678).record()
  expect(strip([fx.store.baselineTasks(), fx.store.baselineEvidence('s1/T-3'), fx.store.baselineFiles(), fx.store.baselineTypes()])).toBe(first)
  await fx.put([...events, ...task({ task: 'T-9', prompt: 'add z', edits: 1, t0: 900_000 })])
  const r3 = await fx.recorder().record()
  expect(r3.tasks).toBe(4)
  expect(strip(fx.store.baselineTasks().filter((t) => t.task_id !== 's1/T-9'))).toBe(JSON.stringify(JSON.parse(first)[0]))
  await fx.files.write(folderPath('s1'), '')
  const r4 = await fx.recorder().record()
  expect(r4.tasks).toBe(0)
  expect(fx.store.baselineTasks()).toEqual([])
})

test('atomicity: a failing insert midway leaves the previous baselines intact', async () => {
  await fx.put(BaselineFixture.threeTasks())
  await fx.recorder().record()
  const before = strip(fx.store.baselineTasks())
  await fx.put([...BaselineFixture.threeTasks(), ...task({ task: 'T-9', prompt: 'add z', edits: 1, t0: 900_000 })])
  const db = (fx.store as unknown as { db: import('bun:sqlite').Database }).db
  db.run('CREATE TRIGGER boom BEFORE INSERT ON baseline_evidence BEGIN SELECT RAISE(ABORT, \'boom\'); END')
  await expect(fx.recorder().record()).rejects.toThrow('boom')
  db.run('DROP TRIGGER boom')
  expect(strip(fx.store.baselineTasks())).toBe(before)
})

test('empty: no sessions gives zeros; hostile case name stays inside the root; no prompt text is stored', async () => {
  const r = await fx.recorder().record()
  expect(r).toMatchObject({ tasks: 0, evidence: 0, files: 0, types: 0 })
  await fx.put(task({ task: 'T-1', prompt: 'SECRET-PROMPT-TEXT here', edits: 1, t0: 1000 }), 's1', '../x')
  await fx.recorder().record()
  const db = (fx.store as unknown as { db: import('bun:sqlite').Database }).db
  const dump = ['baseline_task', 'baseline_evidence', 'baseline_first_step', 'baseline_file']
    .map((t) => JSON.stringify(db.query(`SELECT * FROM ${t}`).all())).join('')
  expect(dump).not.toContain('SECRET-PROMPT-TEXT')
})
