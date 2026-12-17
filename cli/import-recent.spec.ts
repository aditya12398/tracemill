import { afterAll, beforeAll, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Backfill } from './backfill'
import { ImportRecentCommand } from './commands/import-recent-command'
import type { CliEnv } from './commands/cli-env'
import { NodeFileStore } from './node-file-store'
import { ConfigLoader } from '../hooks/process/config'
import { TranscriptFixture } from '../hooks/process/fixtures/transcript-fixture'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-17T12:00:00Z')
const MAIN = join(import.meta.dir, 'main.ts')
const FAKE_KEY = 'sk-FAKEFAKE12345678'

interface World { root: string; projects: string; pipeline: string; events: string; work: string }

let root = ''
let counter = 0

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'import-recent-'))
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

/** A fresh world with its own folders; nothing is read from the real home. */
function world(): World {
  const dir = join(root, `w${counter++}`)
  const w = {
    root: dir,
    projects: join(dir, 'projects'),
    pipeline: join(dir, 'pipeline'),
    events: join(dir, 'pipeline', 'events'),
    work: join(dir, 'work'),
  }
  mkdirSync(w.projects, { recursive: true })
  mkdirSync(w.work, { recursive: true })
  return w
}

const usage = (input: number, output: number) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

/** A session that started at startMs in cwd, with one prompt and one answer. */
function transcript(cwd: string, startMs: number, prompt: string): string {
  const at = (plus: number) => new Date(startMs + plus).toISOString()
  return new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: at(0), cwd, message: { role: 'user', content: prompt } })
    .assistant({ msgId: 'msg-1', ts: at(60_000), text: 'ok', usage: usage(10, 20) })
    .toString()
}

/** Writes a top-level session file for cwd, last used `ageDays` ago. */
function session(w: World, slug: string, id: string, cwd: string, ageDays: number, body?: string): string {
  const folder = join(w.projects, slug)
  mkdirSync(folder, { recursive: true })
  const file = join(folder, `${id}.jsonl`)
  writeFileSync(file, body ?? transcript(cwd, NOW - (ageDays + 1) * DAY, `build ${id} with ${FAKE_KEY}`))
  const when = new Date(NOW - ageDays * DAY)
  utimesSync(file, when, when)
  return file
}

function project(w: World, name: string): string {
  const dir = join(w.work, name)
  mkdirSync(dir, { recursive: true })
  return dir
}

function env(w: World, out: string[], err: string[]): CliEnv {
  return {
    pipelineDir: w.pipeline,
    eventsRoot: w.events,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files: new NodeFileStore(),
    now: () => NOW,
  }
}

async function importRecent(w: World, args: string[] = ['--recent', '30', '--max', '10']): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const code = await ImportRecentCommand.run(args, env(w, out, err), w.projects)
  return { code, out, err }
}

function cases(w: World): string[] {
  return existsSync(w.events) ? readdirSync(w.events).sort() : []
}

function storedFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true })
    .map((name) => join(dir, String(name)))
    .filter((path) => statSync(path).isFile())
    .map((path) => readFileSync(path, 'utf8'))
}

test('backfill: caseName names the events folder and the case, the pipeline record keeps the folder name', async () => {
  const w = world()
  const folder = project(w, 'app')
  session(w, '-app', 's1', folder, 1)
  await new Backfill().run({ projectFolder: folder, projectsDir: w.projects, pipelineDir: w.pipeline, eventsRoot: w.events, config: ConfigLoader.merge(null), caseName: 'app-2' })
  expect(cases(w)).toEqual(['app-2'])
  const text = storedFiles(join(w.events, 'app-2')).join('\n')
  expect(text).toContain('"case":"app-2"')
  expect(text).not.toContain('"case":"app"')
})

test('recent: a missing projects dir says no sessions and writes nothing', async () => {
  const w = world()
  rmSync(w.projects, { recursive: true, force: true })
  const r = await importRecent(w)
  expect(r.code).toBe(0)
  expect(r.out).toEqual(['no sessions from the last 30 days'])
  expect(existsSync(w.pipeline)).toBe(false)
})

test('recent: imports recent projects, leaves out older ones, and prints the lines and the page', async () => {
  const w = world()
  const a = project(w, 'alpha')
  const b = project(w, 'beta')
  const old = project(w, 'old')
  session(w, '-alpha', 'a1', a, 2)
  session(w, '-beta', 'b1', b, 3)
  session(w, '-old', 'o1', old, 40)
  const r = await importRecent(w)
  expect(r.code).toBe(0)
  expect(r.err).toEqual([])
  expect(cases(w)).toEqual(['alpha', 'beta'])
  const plain = await new Backfill().run({ projectFolder: a, projectsDir: w.projects, pipelineDir: w.pipeline, eventsRoot: join(w.root, 'plain'), config: ConfigLoader.merge(null) })
  expect(r.out).toContain(`alpha: 1 sessions, ${plain.events} events`)
  expect(r.out.some((l) => l.startsWith('beta: 1 sessions, '))).toBe(true)
  expect(r.out).toContain('going back to 2026-12-13')
  const page = r.out.find((l) => l.startsWith('page: '))
  expect(page).toBeDefined()
  const path = page!.slice('page: '.length)
  expect(path.startsWith('/')).toBe(true)
  expect(existsSync(path)).toBe(true)
})

test('recent: --max keeps only the newest projects', async () => {
  const w = world()
  session(w, '-a', 'a1', project(w, 'a'), 1)
  session(w, '-b', 'b1', project(w, 'b'), 2)
  session(w, '-c', 'c1', project(w, 'c'), 3)
  const r = await importRecent(w, ['--recent', '30', '--max', '1'])
  expect(cases(w)).toEqual(['a'])
  expect(r.out.filter((l) => /sessions, /.test(l))).toHaveLength(1)
})

test('recent: a folder inside a git repository is imported as part of it', async () => {
  const w = world()
  const parent = project(w, 'mono')
  mkdirSync(join(parent, '.git'), { recursive: true })
  const child = join(parent, 'pkg')
  mkdirSync(child, { recursive: true })
  session(w, '-mono', 'p1', parent, 1)
  session(w, '-mono-pkg', 'c1', child, 1)
  const r = await importRecent(w)
  expect(cases(w)).toEqual(['mono'])
  expect(r.out.filter((l) => /sessions, /.test(l))).toHaveLength(1)
})

test('recent: same-named folders give two cases, neither erased; a second run adds nothing', async () => {
  const w = world()
  const x = join(w.work, 'x', 'app')
  const y = join(w.work, 'y', 'app')
  mkdirSync(x, { recursive: true })
  mkdirSync(y, { recursive: true })
  session(w, '-x-app', 'x1', x, 1)
  session(w, '-y-app', 'y1', y, 2)
  const first = await importRecent(w)
  expect(cases(w)).toEqual(['app', 'app-2'])
  const before = JSON.stringify(storedFiles(w.events))
  const second = await importRecent(w)
  expect(second.out.filter((l) => l.endsWith('already there'))).toHaveLength(2)
  expect(cases(w)).toEqual(['app', 'app-2'])
  expect(JSON.stringify(storedFiles(w.events))).toBe(before)
  expect(first.code).toBe(0)
  expect(second.code).toBe(0)
})

test('recent: a case recorded live is left alone', async () => {
  const w = world()
  const folder = project(w, 'live')
  session(w, '-live', 's1', folder, 1)
  const liveDir = join(w.events, 'live')
  mkdirSync(liveDir, { recursive: true })
  writeFileSync(join(liveDir, 's9.jsonl'), '{"live":true}\n')
  const r = await importRecent(w)
  expect(r.out).toContain('live: already there')
  expect(cases(w)).toEqual(['live'])
  expect(readFileSync(join(liveDir, 's9.jsonl'), 'utf8')).toBe('{"live":true}\n')
  expect(existsSync(join(liveDir, 'import-source.json'))).toBe(false)
})

test('recent: a damaged transcript is skipped and the other projects are imported', async () => {
  const w = world()
  const bad = project(w, 'bad')
  const good = project(w, 'good')
  session(w, '-bad', 'b1', bad, 1, `${JSON.stringify({ type: 'user', cwd: bad, timestamp: new Date(NOW - DAY).toISOString(), message: { role: 'user', content: 'hi' } })}\n{"type":"assist\x00\xff garbage`)
  session(w, '-good', 'g1', good, 2)
  const r = await importRecent(w)
  expect(cases(w)).toContain('good')
  expect(r.out.some((l) => l.startsWith('good: 1 sessions'))).toBe(true)
  expect(r.code).toBe(0)
})

test('recent: a key-shaped made-up string in a prompt and a command is not in any stored file', async () => {
  const w = world()
  const folder = project(w, 'keys')
  const body = new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: new Date(NOW - DAY).toISOString(), cwd: folder, message: { role: 'user', content: `use ${FAKE_KEY} here` } })
    .assistant({ msgId: 'msg-1', ts: new Date(NOW - DAY + 60_000).toISOString(), tools: [{ id: 'b1', name: 'Bash', input: { command: `curl -H "x: ${FAKE_KEY}"` } }], usage: usage(1, 2) })
    .toolResult({ id: 'b1', ts: new Date(NOW - DAY + 61_000).toISOString(), content: 'ok' })
    .toString()
  session(w, '-keys', 'k1', folder, 1, body)
  await importRecent(w)
  expect(cases(w)).toEqual(['keys'])
  const stored = storedFiles(w.pipeline).join('\n')
  expect(stored.length).toBeGreaterThan(0)
  expect(stored).not.toContain(FAKE_KEY)
})

test('recent: bad options exit 2 with usage', async () => {
  const w = world()
  for (const args of [['--recent', 'soon'], ['--recent', '0'], ['--recent', '30', '--max', '0'], ['--max', '3']]) {
    const r = await importRecent(w, args)
    expect(r.code).toBe(2)
    expect(r.err[0]).toContain('usage: backfill --recent <days>')
  }
  expect(existsSync(w.pipeline)).toBe(false)
})

test('main: backfill --recent runs the import with the home directory from HOME', async () => {
  const home = join(root, 'cli-home')
  mkdirSync(home, { recursive: true })
  const proc = Bun.spawn([process.execPath, MAIN, 'backfill', '--recent', '30'], { stdout: 'pipe', stderr: 'pipe', env: { ...process.env, HOME: home } })
  const [code, out] = await Promise.all([proc.exited, new Response(proc.stdout).text()])
  expect(code).toBe(0)
  expect(out).toContain('no sessions from the last 30 days')
})

test('an import that stopped halfway is done again, not taken for a recorded project', async () => {
  const w = world()
  const app = project(w, 'app')
  session(w, '-app', 's1', app, 1)
  const out: string[] = []
  expect(await ImportRecentCommand.run(['--recent', '30'], env(w, out, []), w.projects)).toBe(0)
  writeFileSync(join(w.events, 'app', 'import-source.json'), JSON.stringify({ folder: app, done: false }))
  out.length = 0
  await ImportRecentCommand.run(['--recent', '30'], env(w, out, []), w.projects)
  expect(out.join('\n')).toContain('app: 1 sessions')
})

test('a project takes only the sessions that started in it, not those of folders inside it', async () => {
  const w = world()
  const desk = project(w, 'desk')
  const child = project(w, 'desk/child')
  session(w, '-desk', 'd1', desk, 1)
  session(w, '-child', 'c1', child, 1)
  session(w, '-child', 'c2', child, 2)
  const out: string[] = []
  await ImportRecentCommand.run(['--recent', '30'], env(w, out, []), w.projects)
  expect(out.join('\n')).toContain('desk: 1 sessions')
  expect(out.join('\n')).toContain('child: 2 sessions')
})

test('the page goes to a project whose folder still exists, though a deleted one has more events', async () => {
  const w = world()
  const gone = join(w.work, 'gone')
  const here = project(w, 'here')
  session(w, '-gone', 'g1', gone, 1)
  session(w, '-gone', 'g2', gone, 1)
  session(w, '-here', 'h1', here, 1)
  const out: string[] = []
  await ImportRecentCommand.run(['--recent', '30'], env(w, out, []), w.projects)
  expect(out.find((l) => l.startsWith('page: '))).toContain('here.html')
})

/** A case the recorder wrote: event files named by session, no marker. */
function live(w: World, name: string, id: string): void {
  mkdirSync(join(w.events, name), { recursive: true })
  writeFileSync(join(w.events, name, `${id}.jsonl`), '{"live":true}\n')
}

test('a live case of another folder with the same name does not stop the import', async () => {
  const w = world()
  const other = project(w, 'a/app')
  const mine = project(w, 'b/app')
  session(w, '-a', 'other-1', other, 90)
  session(w, '-b', 'mine-1', mine, 1)
  live(w, 'app', 'other-1')
  const r = await importRecent(w)
  expect(cases(w)).toEqual(['app', 'app-2'])
  expect(r.out.some((l) => l.startsWith('app-2: 1 sessions'))).toBe(true)
})

test('a session recorded under another case name is not imported again', async () => {
  const w = world()
  const repo = project(w, 'other')
  session(w, '-o', 'rec-1', repo, 1)
  session(w, '-o', 'old-1', repo, 2)
  live(w, 'recordedname', 'rec-1')
  const r = await importRecent(w)
  expect(r.out.some((l) => l.startsWith('other: 1 sessions'))).toBe(true)
  expect(readdirSync(join(w.events, 'other')).filter((f) => f.startsWith('rec-1'))).toEqual([])
})

test('an unreadable transcript of one project stops no other, and damaged ones are reported', async () => {
  const w = world()
  const good = project(w, 'good')
  session(w, '-good', 'g1', good, 1)
  const locked = session(w, '-locked', 'l1', project(w, 'locked'), 1)
  session(w, '-junk', 'j1', project(w, 'junk'), 1, 'not json at all\n\u0000\u0001\n')
  chmodSync(locked, 0o000)
  const r = await importRecent(w)
  chmodSync(locked, 0o600)
  expect(r.out.some((l) => l.startsWith('good: 1 sessions'))).toBe(true)
  expect(r.out).toContain('skipped 2 transcripts that are damaged or cannot be read')
})

test('a stray file among the cases does not stop the import', async () => {
  const w = world()
  session(w, '-app', 's1', project(w, 'app'), 1)
  mkdirSync(w.events, { recursive: true })
  writeFileSync(join(w.events, '.DS_Store'), '')
  const r = await importRecent(w)
  expect(r.out.some((l) => l.startsWith('app: 1 sessions'))).toBe(true)
})

test('a project whose git root changed between runs is not imported twice', async () => {
  const w = world()
  const repo = project(w, 'repo')
  const pkg = project(w, 'repo/pkg')
  session(w, '-pkg', 'p1', pkg, 1)
  await importRecent(w)
  mkdirSync(join(repo, '.git'))
  await importRecent(w)
  expect(cases(w)).toEqual(['pkg'])
})

test.skipIf(process.getuid?.() === 0)('an unreadable transcript folder stops no other project', async () => {
  const w = world()
  session(w, '-good', 'g1', project(w, 'good'), 1)
  session(w, '-locked', 'l1', project(w, 'locked'), 1)
  chmodSync(join(w.projects, '-locked'), 0o000)
  const r = await importRecent(w)
  chmodSync(join(w.projects, '-locked'), 0o700)
  expect(r.out.some((l) => l.startsWith('good: 1 sessions'))).toBe(true)
})
