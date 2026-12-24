import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ActivityMapper } from '../../hooks/process/activity-map'
import { TaskEndings } from '../../hooks/process/analysis/task-endings'
import { TaskProfiler } from '../../hooks/process/analysis/task-profiler'
import { PROBLEM_CLASSES } from '../../hooks/process/analysis/problem-classifier'
import { DEFAULT_CONFIG } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { CaseEraser } from './case-eraser'
import { JsonlIngestor } from './jsonl-ingestor'
import type { SessionLabels } from './session-labels'
import { SqliteMeasureSource } from '../score/sqlite-measure-source'
import { NoIndexer } from './session-indexer'
import { SessionTaskIndexer } from './session-task-indexer'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'
import { CASE, ROOT, ev, folderPath, logOf, task } from './task-fixture'

let dir = ''
let store: SqliteTrajectoryStore
let files: MemoryFileStore
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-idx-'))
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
  files = new MemoryFileStore()
})
afterEach(async () => { store.close(); await rm(dir, { recursive: true, force: true }) })

const target = { folder: CASE, session: 's1' }
const indexer = (labels?: SessionLabels) => new SessionTaskIndexer(files, store, ROOT, DEFAULT_CONFIG, labels)
async function put(events: ProcessEvent[], session = 's1'): Promise<void> { await files.write(folderPath(session), logOf(events)) }

test('H-14: prompts get the expected tags; each task has exactly one of the 7', async () => {
  const prompts = ['fix the login bug', 'add a dark switch', 'refactor the parser', 'write tests for the parser', 'update the README', 'deploy to production']
  await put(prompts.flatMap((p, i) => task({ task: `T-${i + 1}`, prompt: p, edits: 1, t0: 1000 * 100 * (i + 1) })))
  await indexer().index([target])
  const rows = store.tasksOfSession('s1')
  expect(rows.map((r) => r.type_tag)).toEqual(['bugfix', 'feature', 'refactor', 'test', 'docs', 'ops'])
  for (const r of rows) expect(PROBLEM_CLASSES).toContain(r.type_tag)
})

test('H-14: an ambiguous prompt with source edits is general and Build features, without edits Research', async () => {
  await put([...task({ task: 'T-1', prompt: 'hello', edits: 2, t0: 1000 }), ...task({ task: 'T-2', prompt: 'hello', edits: 0, t0: 100000 })])
  await indexer().index([target])
  const [a, b] = store.tasksOfSession('s1')
  expect([a!.type_tag, a!.mode, a!.edit_count]).toEqual(['general', 'Build features', 2])
  expect([b!.type_tag, b!.mode]).toEqual(['general', 'Research'])
})

test('modes: bugfix, docs, ops', async () => {
  await put([
    ...task({ task: 'T-1', prompt: 'fix the login bug', edits: 1, t0: 1000 }),
    ...task({ task: 'T-2', prompt: 'update the README', t0: 100000 }),
    ...task({ task: 'T-3', prompt: 'deploy to production', t0: 200000 }),
  ])
  await indexer().index([target])
  expect(store.tasksOfSession('s1').map((r) => r.mode)).toEqual(['Fix bugs', 'Build features', 'Set up and ops'])
})

test('measures of a hand-built task', async () => {
  const t = (id: string, ts: number, over: Partial<ProcessEvent>): ProcessEvent => ev({ id, ts, ...over })
  const events = [
    t('p', 1000, { event_type: 'user_prompt', raw_tool: '', intent: 'fix the login bug', prompt_tag: 'new_request', tokens: { input: 5, output: 6, cache_read: 7, cache_write: 8 }, duration_ms: 100 }),
    t('a', 2000, { raw_tool: 'Edit', file_paths: ['/s/a.ts'], tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 }, duration_ms: 200 }),
    t('b', 3000, { raw_tool: 'Read', outcome: { status: 'fail' } }),
    t('c', 4000, { raw_tool: 'Read', tokens: { input: 10, output: 20, cache_read: 30, cache_write: 40 }, duration_ms: 50 }),
    t('d', 5000, { raw_tool: 'Write', file_paths: ['/s/b.ts'] }),
    t('k', 6000, { event_type: 'commit', raw_tool: '', commit_sha: 'abc' }),
    t('x1', 7000, { event_type: 'user_prompt', raw_tool: '', intent: 'no, wrong', prompt_tag: 'correction' }),
    t('x2', 8000, { event_type: 'user_prompt', raw_tool: '', intent: 'again no', prompt_tag: 'correction' }),
  ]
  await put(events)
  await indexer().index([target])
  const r = store.tasksOfSession('s1')[0]!
  const mapper = ActivityMapper.shared(DEFAULT_CONFIG.mapping)
  const profile = TaskProfiler.of(events, DEFAULT_CONFIG)[0]!
  expect([r.step_count, r.failed_steps, r.commit_count, r.edit_count, r.corrections]).toEqual([4, 1, 1, 2, 2])
  expect([r.tokens_in, r.tokens_out, r.cache_read, r.cache_write]).toEqual([16, 28, 40, 52])
  expect(r.wall_ms).toBe(7000)
  expect(r.ended - r.started).toBe(r.wall_ms)
  expect(r.active_ms).toBe(350)
  expect(r.outcome).toBe(TaskEndings.of(events, mapper).get('s1/T-1')!)
  expect(r.finished).toBe(profile.finished)
  expect(r.steps_to_finish).toBe(profile.steps ?? -1)
  expect(r.prompt_head).toBe('fix the login bug')
  expect(r.id).toBe('s1/T-1')
})

test('session row: project is the case; labels fill title and branch; a throwing labels gives empty', async () => {
  await put([...task({ task: 'T-1', prompt: 'hello', edits: 1, t0: 5000 }), ...task({ task: 'T-2', prompt: 'hello', t0: 9000 })])
  const labels: SessionLabels = { titles: async () => ({ s1: 'My title' }), branches: async () => ({ s1: 'feat/x' }) }
  await indexer(labels).index([target])
  const s = store.sessionRow('s1')!
  expect([s.project, s.case_name, s.started, s.ended, s.title, s.branch]).toEqual([CASE, CASE, 5000, 9000, 'My title', 'feat/x'])
  const boom: SessionLabels = { titles: async () => { throw new Error('x') }, branches: async () => { throw new Error('y') } }
  await indexer(boom).index([target])
  expect([store.sessionRow('s1')!.title, store.sessionRow('s1')!.branch]).toEqual(['', ''])
})

test('session branch: labels win; else the first git_branch of a session_start event; else empty', async () => {
  const start = (id: string, ts: number, branch: string): ProcessEvent =>
    ev({ id, ts, event_type: 'session_start', raw_tool: '', git_branch: branch })
  await put([start('s1:a', 100, 'feat/first'), start('s1:b', 200, 'feat/second'), ...task({ task: 'T-1', prompt: 'hello', t0: 5000 })])
  await indexer().index([target])
  expect(store.sessionRow('s1')!.branch).toBe('feat/first')
  await indexer({ titles: async () => ({}), branches: async () => ({ s1: 'from-labels' }) }).index([target])
  expect(store.sessionRow('s1')!.branch).toBe('from-labels')
  await put(task({ task: 'T-1', prompt: 'hello', t0: 5000 }))
  await indexer().index([target])
  expect(store.sessionRow('s1')!.branch).toBe('')
})

test('running twice is stable; a grown log replaces the task row', async () => {
  const base = task({ task: 'T-1', prompt: 'add a thing', edits: 1, t0: 1000 })
  await put(base)
  const first = await indexer().index([target, target])
  const rows1 = JSON.stringify(store.tasksOfSession('s1'))
  await indexer().index([target])
  expect(store.countTasks()).toBe(first)
  expect(JSON.stringify(store.tasksOfSession('s1'))).toBe(rows1)
  await put([...base, ev({ id: 'more', ts: 9000, raw_tool: 'Edit', file_paths: ['/src/z.ts'] })])
  await indexer().index([target])
  expect(store.countTasks()).toBe(1)
  expect(store.tasksOfSession('s1')[0]!.edit_count).toBe(2)
})

test('empty cases: no tasks, zero-byte log, missing folder', async () => {
  await put([ev({ id: 'm', ts: 1, event_type: 'stage_move', raw_tool: '' })])
  await files.write(folderPath('s2'), '')
  expect(await indexer().index([target, { folder: CASE, session: 's2' }, { folder: 'none', session: 's3' }])).toBe(0)
  expect(store.countTasks()).toBe(0)
  expect(store.sessionRow('s1')).not.toBeNull()
  expect(store.sessionRow('s2')).toBeNull()
})

test('the same task id in two sessions stays separate', async () => {
  await put(task({ session: 'sa', task: 'T-1', prompt: 'add a', t0: 1 }), 'sa')
  await put(task({ session: 'sb', task: 'T-1', prompt: 'add b', t0: 2 }), 'sb')
  await indexer().index([{ folder: CASE, session: 'sa' }, { folder: CASE, session: 'sb' }])
  expect(store.countTasks()).toBe(2)
})

test('hostile prompt is text, a dotted session is found, a seeded key is absent', async () => {
  const key = 'sk-ant-api03-' + 'abcdefghijklmnopqrst'
  const id = 'a.b(c'
  await put(task({ session: id, task: 'T-1', prompt: `'); DROP TABLE task;--`, t0: 1 }), id)
  await put(task({ session: 'sk', task: 'T-1', prompt: `use ${key} now`, t0: 1 }), 'sk')
  await indexer().index([{ folder: CASE, session: id }, { folder: CASE, session: 'sk' }])
  expect(store.tasksOfSession(id)[0]!.prompt_head).toBe(`'); DROP TABLE task;--`)
  const dump = JSON.stringify([store.sessionRow('sk'), store.tasksOfSession('sk'), store.sessionRow(id)])
  expect(dump).not.toContain(key)
})

test('a failing target is skipped; all failing rethrows', async () => {
  await put(task({ task: 'T-1', prompt: 'add a', t0: 1 }))
  const real = store.replaceSessionTasks.bind(store)
  store.replaceSessionTasks = (s, t) => { if (s.id === 's1') throw new Error('disk') ; real(s, t) }
  await put(task({ session: 's2', task: 'T-1', prompt: 'add b', t0: 1 }), 's2')
  expect(await indexer().index([target, { folder: CASE, session: 's2' }])).toBe(1)
  expect(store.sessionRow('s1')).toBeNull()
  await expect(indexer().index([target])).rejects.toThrow('disk')
})

test('JsonlIngestor with an indexer writes rows; the default writes steps only', async () => {
  await put(task({ task: 'T-1', prompt: 'add a thing', edits: 1, t0: 1000 }))
  await new JsonlIngestor(files, store, ROOT).ingestAll()
  expect(store.countSteps()).toBeGreaterThan(0)
  expect(store.countTasks()).toBe(0)
  await new JsonlIngestor(files, store, ROOT, new NoIndexer()).ingestAll()
  expect(store.countTasks()).toBe(0)
})

test('an interrupted run is indexed by the next ingestAll although every file is skipped', async () => {
  await put(task({ task: 'T-1', prompt: 'add a thing', edits: 1, t0: 1000 }))
  await new JsonlIngestor(files, store, ROOT, new NoIndexer()).ingestAll()
  expect(store.countTasks()).toBe(0)
  const report = await new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  expect(report.skipped).toBe(1)
  expect(report.tasks).toBeGreaterThan(0)
  expect(store.countTasks()).toBe(report.tasks)
})

test('ingestAll with an indexer reports tasks and re-indexes only touched sessions', async () => {
  await put(task({ task: 'T-1', prompt: 'add a thing', t0: 1000 }))
  const ing = new JsonlIngestor(files, store, ROOT, indexer())
  expect((await ing.ingestAll()).tasks).toBe(1)
  expect((await ing.ingestAll()).tasks).toBe(0)
})

test('performance: 50,000 events in 500 tasks index in under 10 s', async () => {
  const events: ProcessEvent[] = []
  let ts = 1_700_000_000_000
  for (let t = 0; t < 500; t++) {
    events.push(ev({ id: `p${t}`, ts: ts++, task_id: `T-${t}`, event_type: 'user_prompt', raw_tool: '', intent: 'add a feature', prompt_tag: 'new_request' }))
    for (let i = 1; i < 100; i++) {
      events.push(ev({ id: `e${t}-${i}`, ts: (ts += 1500), task_id: `T-${t}`, raw_tool: i % 3 === 0 ? 'Edit' : 'Read', file_paths: i % 3 === 0 ? ['/a/b.ts'] : [], duration_ms: 10 }))
    }
  }
  expect(events.length).toBe(50_000)
  await put(events)
  const t0 = performance.now()
  await indexer().index([target])
  const ms = performance.now() - t0
  console.log(`INDEX 50000 events / 500 tasks: ${ms.toFixed(0)} ms`)
  expect(store.countTasks()).toBe(500)
  expect(ms).toBeLessThan(10_000)
}, 60_000)

test('tasks stored by older rules are written again by the next import, once, though their log did not grow; forget clears the record', async () => {
  await put(task({ task: 'T-1', prompt: 'fix the login bug', edits: 1, t0: 1000 }))
  const ingest = () => new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  await ingest()
  const db = new Database(join(dir, 't.db'))
  try {
    db.run("UPDATE task SET type_tag = 'general'")
    expect((await ingest()).tasks).toBe(0)
    db.run('UPDATE task_rules SET version = 0') // what an upgraded database looks like
    expect((await ingest()).tasks).toBe(1)
    expect(store.tasksOfSession('s1')[0]!.type_tag).toBe('bugfix')
    expect((await ingest()).tasks).toBe(0)
    new CaseEraser(db).erase(CASE)
    expect(db.query('SELECT COUNT(*) AS n FROM task_rules').get()).toEqual({ n: 0 })
  } finally { db.close() }
})

test('a session that grew in an import without tasks (ingest, hotspots) gets its tasks in the next import that writes them', async () => {
  await put(task({ task: 'T-1', prompt: 'fix the login bug', edits: 1, t0: 1000 }))
  await new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  await put([...task({ task: 'T-1', prompt: 'fix the login bug', edits: 1, t0: 1000 }), ...task({ task: 'T-2', prompt: 'update the README', t0: 100000 })])
  await new JsonlIngestor(files, store, ROOT).ingestAll()
  await new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  expect(store.tasksOfSession('s1').map((t) => t.type_tag)).toEqual(['bugfix', 'docs'])
})

test('a rules change leaves the tasks of a session alone when part of its log was rotated away, and asks once', async () => {
  const one = task({ task: 'T-1', prompt: 'fix the login bug', edits: 2, t0: 1000 })
  const two = task({ task: 'T-2', prompt: 'update the README', edits: 2, t0: 100000 })
  const ingest = () => new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  const older = () => { const db = new Database(join(dir, 't.db')); db.run('UPDATE task_rules SET version = 0'); db.close() }
  await put([...one, ...two])
  await ingest()
  const before = store.tasksOfSession('s1')
  expect(before).toHaveLength(2)
  for (const left of [two, [...one.slice(1), ...two], null]) {
    // the log is not read again: only the rules changed
    if (left === null) await files.remove(folderPath('s1'))
    else await files.write(folderPath('s1'), logOf(left))
    store.setCursor({ ...store.cursor(folderPath('s1'))!, size: await files.size(folderPath('s1')) })
    older()
    expect((await ingest()).tasks).toBe(0)
    expect(store.tasksOfSession('s1')).toEqual(before)
    expect(store.unindexedSessions()).toEqual([])
  }
})

test('a log that was read again replaces the tasks, so new numbering leaves none twice', async () => {
  await put(task({ task: 'T-1', prompt: 'update the README', edits: 2, t0: 100000 }))
  const ingest = () => new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  await ingest()
  await put([...task({ task: 'T-1', prompt: 'fix the login bug', t0: 1000 }), ...task({ task: 'T-2', prompt: 'update the README', edits: 2, t0: 100000 })])
  await ingest()
  expect(store.tasksOfSession('s1').map((t) => [t.task_id, t.type_tag])).toEqual([['T-1', 'bugfix'], ['T-2', 'docs']])
})

test('new steps always become tasks, also when an older part of the log was rotated away', async () => {
  const two = task({ task: 'T-2', prompt: 'update the README', edits: 2, t0: 100000 })
  await put([...task({ task: 'T-1', prompt: 'fix the login bug', edits: 2, t0: 1000 }), ...two])
  await new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  await put([...two, ...task({ task: 'T-3', prompt: 'deploy to production', t0: 200000 })])
  await new JsonlIngestor(files, store, ROOT).ingestAll()
  await new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  expect(store.tasksOfSession('s1').map((t) => t.task_id)).toContain('T-3')
})

/** one session that starts in case-a and goes on in case-b: its log lies in both folders */
async function putInTwoFolders(): Promise<void> {
  const inB = (e: ProcessEvent): ProcessEvent => ({ ...e, case: 'case-b' })
  await put(task({ task: 'T-1', prompt: 'fix the login bug', edits: 3, t0: 1000, commit: true }))
  await files.write(`${ROOT}/case-b/s1.jsonl`, logOf(task({ task: 'T-2', prompt: 'add a dark switch', edits: 3, t0: 100_000, commit: true }).map(inB)))
}
const cases = (): string[][] => store.tasksOfSession('s1').map((t) => [t.task_id, t.case_name])

test('a session whose log lies in two folders keeps the tasks of both, each with the project it was done in', async () => {
  await putInTwoFolders()
  await new JsonlIngestor(files, store, ROOT, indexer()).ingestAll()
  expect(cases()).toEqual([['T-1', 'case-a'], ['T-2', 'case-b']])
  expect(store.sessionRow('s1')).toMatchObject({ case_name: 'case-a', started: 1000 })
  // both projects are scored on their own tasks only
  const source = new SqliteMeasureSource(join(dir, 't.db'))
  try {
    for (const [project, id] of [['case-a', 'T-1'], ['case-b', 'T-2']]) {
      const tasks = source.tasksInScope({ kind: 'project', id: project! })
      expect(tasks.map((t) => [t.taskId, t.project, t.commitsRecorded])).toEqual([[`s1/${id}`, project!, true]])
    }
  } finally {
    source.close()
  }
})

test('new lines in one folder do not drop the tasks of the other', async () => {
  await putInTwoFolders()
  const ingestor = new JsonlIngestor(files, store, ROOT, indexer())
  await ingestor.ingestAll()
  await put([...task({ task: 'T-1', prompt: 'fix the login bug', edits: 3, t0: 1000, commit: true }), ...task({ task: 'T-3', prompt: 'write tests for the parser', edits: 1, t0: 200_000 })])
  await ingestor.ingestAll()
  expect(cases()).toEqual([['T-1', 'case-a'], ['T-2', 'case-b'], ['T-3', 'case-a']])
})
