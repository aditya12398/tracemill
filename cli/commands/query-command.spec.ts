import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, stat, writeFile, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { FileTaskMarkStore } from '../judge/file-task-mark-store'
import { taskInput } from '../judge/task-judge.fixture'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { ev } from '../query/event-fixture'
import type { CliEnv } from './cli-env'
import { QueryCommand } from './query-command'

const ROOT = '/events'
let dir = ''
let files: MemoryFileStore
let out: string[]
let err: string[]
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tm-qc-')); files = new MemoryFileStore(); out = []; err = [] })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

const env = (): CliEnv => ({ pipelineDir: dir, eventsRoot: ROOT, out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => 1_700_100_000_000 })
const db = (): string => join(dir, 'trajectories.db')
const USAGE_START = 'usage: query score|failures|hotspots|steps'

async function seedLogs(): Promise<void> {
  for (let s = 1; s <= 3; s++) {
    const events = [1, 2, 3, 4, 5, 6].map((i) => ev(`s${s}`, i, { file_paths: ['src/a.ts'], outcome: { status: i % 3 === 0 ? 'fail' : 'ok' } }))
    await files.write(`${ROOT}/demo/s${s}.jsonl`, events.map((e) => EventLine.serialize(e) + '\n').join(''))
  }
}

test('Q-01: text and --json for each kind: exit 0, evidence present, stdout is only the answer', async () => {
  await seedLogs()
  for (const kind of ['steps', 'failures', 'hotspots', 'score']) {
    out = []
    expect(await QueryCommand.run([kind], env())).toBe(0)
    expect(out.join('\n').startsWith(`${kind}:`)).toBe(true)
    out = []
    expect(await QueryCommand.run([kind, '--json'], env())).toBe(0)
    expect(out.length).toBe(1)
    const doc = JSON.parse(out[0]!)
    expect(doc.kind).toBe(kind)
    for (const r of doc.rows) if (kind !== 'score') for (const e of r.evidence) { expect(typeof e.src_file).toBe('string'); expect(typeof e.src_offset).toBe('number') }
  }
  out = []
  await QueryCommand.run(['steps', '--json', '--limit', '5'], env())
  const steps = JSON.parse(out[0]!)
  expect(steps.shown).toBe(5)
  expect(steps.total).toBe(18)
  expect(steps.rows.every((r: { evidence: unknown[] }) => r.evidence.length === 1)).toBe(true)
})

test('Q-04: the first run builds with progress on stderr only; the second prints none', async () => {
  await seedLogs()
  expect(await QueryCommand.run(['steps', '--json'], env())).toBe(0)
  expect(err).toEqual(['building the database: 1 of 3 files', 'building the database: 2 of 3 files', 'building the database: 3 of 3 files'])
  expect(out.length).toBe(1)
  JSON.parse(out[0]!)
  expect((await stat(db())).size).toBeGreaterThan(0)
  err = []
  await QueryCommand.run(['steps'], env())
  expect(err).toEqual([])
})

test('Q-03: no logs builds an empty database and says no data yet', async () => {
  expect(await QueryCommand.run(['steps'], env())).toBe(0)
  expect(out.join('\n')).toContain('note: no data yet')
})

test('Q-03: a corrupt database exits 1 with a plain message, empty stdout, no stack; files unchanged', async () => {
  await seedLogs()
  await writeFile(db(), 'garbage garbage garbage garbage garbage garbage garbage garbage')
  const before = await readFile(db())
  expect(await QueryCommand.run(['steps'], env())).toBe(1)
  expect(out).toEqual([])
  expect(err.join('\n')).toContain('the database is damaged: delete')
  expect(err.join('\n')).not.toMatch(/\n?\s+at /)
  expect(Buffer.compare(before, await readFile(db()))).toBe(0)
})

test('Q-03: a locked database exits 1 with the busy message', async () => {
  const store = new SqliteTrajectoryStore()
  store.open(db())
  store.close()
  const w = new Database(db())
  w.run('PRAGMA journal_mode = DELETE')
  w.run('BEGIN EXCLUSIVE')
  try {
    expect(await QueryCommand.run(['steps'], env())).toBe(1)
  } finally { w.run('ROLLBACK'); w.close() }
  expect(out).toEqual([])
  expect(err).toEqual(['the database is busy; try again in a moment'])
})

test('usage errors exit 2 and print the usage line', async () => {
  const bad = [[], ['nope'], ['steps', 'failures'], ['steps', '--limit', 'abc'], ['steps', '--limit', '0'], ['steps', '--limit', '1001'], ['steps', '--limit', '-1'], ['steps', '--flag'], ['score', '--scope', 'year'], ['hotspots', '--window', '7d']]
  for (const args of bad) {
    err = []
    expect(await QueryCommand.run(args, env())).toBe(2)
    expect(err[0]!.startsWith(USAGE_START)).toBe(true)
  }
  expect(out).toEqual([])
})

test('Q-07: content off by default; signals.content true shows prompt_head and thinking', async () => {
  await seedLogs()
  await QueryCommand.run(['steps', '--limit', '1'], env())
  const d = new Database(db())
  d.run('ALTER TABLE step ADD COLUMN thinking TEXT')
  d.run("UPDATE step SET thinking = 'plan'")
  d.run("INSERT INTO task (id, session_id, task_id, case_name, prompt_head, started, ended, type_tag, type_reason, mode, outcome, finished, steps_to_finish, step_count, failed_steps, commit_count, edit_count, corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write, wall_ms, active_ms) VALUES ('s3/t1','s3','t1','demo','the prompt',0,0,'','','Build features','none',0,0,0,0,0,0,0,0,0,0,0,0,0,0,0) ON CONFLICT(id) DO UPDATE SET prompt_head = 'the prompt'")
  d.close()
  out = []
  await QueryCommand.run(['steps', '--json', '--session', 's3', '--limit', '1'], env())
  let doc = JSON.parse(out[0]!)
  expect(doc.content).toBe('off')
  expect('prompt_head' in doc.rows[0] || 'thinking' in doc.rows[0]).toBe(false)
  await files.write(join(dir, 'process-config.json'), '{"signals":{"content":true}}')
  out = []
  await QueryCommand.run(['steps', '--json', '--session', 's3', '--limit', '1'], env())
  doc = JSON.parse(out[0]!)
  expect(doc.content).toBe('on')
  expect(doc.rows[0].prompt_head).toBe('the prompt')
  expect(doc.rows[0].thinking).toBe('plan')
})

test('Q-02: after all four queries the database and its WAL are not larger or newer', async () => {
  await seedLogs()
  await QueryCommand.run(['steps'], env())
  const snap = async (p: string) => { try { const s = await stat(p); return `${s.size}:${s.mtimeMs}` } catch { return 'none' } }
  const before = [await snap(db()), await snap(`${db()}-wal`)]
  for (const k of ['steps', 'failures', 'hotspots', 'score']) await QueryCommand.run([k], env())
  expect([await snap(db()), await snap(`${db()}-wal`)]).toEqual(before)
})

test('hostile --file and --project give empty answers, exit 0, tables survive; stored escape and key are neutralised', async () => {
  await seedLogs()
  for (const args of [['steps', '--file', "'; DROP TABLE step;--"], ['steps', '--project', "x' OR '1'='1"], ['failures', '--project', "x' OR '1'='1"]]) {
    out = []
    expect(await QueryCommand.run(args, env())).toBe(0)
    expect(out.join('\n')).toContain('nothing found for')
  }
  const d = new Database(db(), { readonly: true })
  expect(d.query('SELECT COUNT(*) AS n FROM step').get()).toEqual({ n: 18 })
  d.close()
  const w = new Database(db())
  w.query('UPDATE step SET cmd_sub = ?, case_name = ?').run(`\u001b[2J\nsk-ant-api03-${'a'.repeat(20)}`, 'pro\u001b]0;pwned\u0007ject')
  w.close()
  out = []
  await QueryCommand.run(['steps', '--limit', '1000'], env())
  const text = out.join('\n')
  expect(text).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/)
  expect(text).toContain('[redacted]')
  expect(text).not.toContain('sk-ant')
  out = []
  await QueryCommand.run(['steps', '--json', '--limit', '1000'], env())
  expect(out[0]).not.toContain('sk-ant')
})

test('--refresh ingests new log lines first', async () => {
  await seedLogs()
  await QueryCommand.run(['steps', '--json'], env())
  await files.append(`${ROOT}/demo/s1.jsonl`, EventLine.serialize(ev('s1', 99)) + '\n')
  out = []
  await QueryCommand.run(['steps', '--json'], env())
  expect(JSON.parse(out[0]!).total).toBe(18)
  out = []
  await QueryCommand.run(['steps', '--json', '--refresh'], env())
  expect(JSON.parse(out[0]!).total).toBe(19)
})

test('an injected service is used and closed; an error from it is plain on stderr', async () => {
  let closed = false
  const boom = { score: () => { throw new Error('x') }, failures: () => { throw new Error('x') }, hotspots: () => { throw new Error('x') }, steps: () => { throw new Error(`oops sk-ant-api03-${'b'.repeat(20)}`) }, close: () => { closed = true } }
  expect(await QueryCommand.run(['steps'], env(), { open: () => boom })).toBe(1)
  expect(closed).toBe(true)
  expect(err.join('\n')).toBe('query failed: oops [redacted]')
  expect(out).toEqual([])
})

test('score: the user\'s marks count as they do in the report, and a marks file that cannot be read leaves success out', async () => {
  await seedLogs()
  await QueryCommand.run(['steps'], env())
  const d = new Database(db())
  const task = d.query('SELECT session_id, task_id FROM task WHERE finished = 1 OR step_count >= 3 ORDER BY id LIMIT 1').get() as { session_id: string; task_id: string }
  d.close()
  const success = async (): Promise<{ value: unknown; notices: string }> => {
    out = []
    expect(await QueryCommand.run(['score', '--json', '--scope', 'session', '--session', task.session_id], env())).toBe(0)
    const doc = JSON.parse(out[0]!)
    return { value: doc.rows[0].success ?? doc.rows[0].fields?.success, notices: JSON.stringify(doc.notices) }
  }
  const marks = new FileTaskMarkStore(files, FileTaskMarkStore.pathFor(dir))
  const input = taskInput({ sessionId: task.session_id, taskId: task.task_id })
  await marks.set({ project: 'demo', harness: '', input, mark: 'done', marked_at: 1 })
  expect((await success()).value).toBe(100)
  await marks.set({ project: 'demo', harness: '', input, mark: 'not_done', marked_at: 1 })
  expect((await success()).value).toBeLessThan(50)
  await files.write(FileTaskMarkStore.pathFor(dir), '{')
  const broken = await success()
  expect(broken.value ?? null).toBeNull()
  expect(broken.notices).toContain('task-marks.json is not valid')
})
