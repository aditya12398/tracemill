import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { RecoverCommand } from './recover-command'
import type { CliEnv } from './cli-env'
import { NodeFileStore } from '../node-file-store'
import { ConfigLoader } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { EventStore } from '../../hooks/process/event-store'
import { TranscriptFixture } from '../../hooks/process/fixtures/transcript-fixture'
import type { FileStore } from '../../hooks/process/file-store'

const CASE = 'app'
const SHA1 = '1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const SHA2 = '2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const SHA3 = '3333333cccccccccccccccccccccccccccccccccc'
const at = (hms: string): string => `2026-12-15T${hms}Z`
const ms = (hms: string): number => Date.parse(at(hms))

interface Fixture { root: string; projects: string; pipeline: string; events: string; live: string }

/** a project with a main session (two commits, one already logged), an agent commit, and a commit whose step was never logged, and a logged session with no transcript */
async function fixture(): Promise<Fixture> {
  const root = mkdtempSync(join(tmpdir(), 'recover-cmd-'))
  const project = join(root, 'work', CASE)
  const projects = join(root, 'projects')
  const slug = join(projects, '-work-app')
  const agents = join(slug, 's1', 'subagents')
  mkdirSync(agents, { recursive: true })
  mkdirSync(project, { recursive: true })
  writeFileSync(join(slug, 's1.jsonl'), main(project))
  writeFileSync(join(agents, 'agent-a1.jsonl'), agent())
  writeFileSync(join(agents, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'look', model: 'claude-x' }))
  const pipeline = join(root, 'pipeline')
  mkdirSync(pipeline, { recursive: true })
  const events = join(root, 'events')
  const store = storeAt(events, new NodeFileStore())
  await store.append(CASE, 's1', [
    logged('s1', 'user_prompt', ms('10:00:00'), 'T1', 'R1', 'Build', 's1:p1'),
    logged('s1', 'commit', ms('10:00:20'), 'T1', 'R1', 'Build', 's1:commit', SHA1),
    logged('s1', 'tool_call', ms('10:00:30'), 'T2', 'R2', 'Test', 's1:t1'),
    logged('s1', 'tool_call', ms('10:00:45'), 'T2', 'R2', 'Test', 's1:ab1'),
    logged('s1', 'tool_call', ms('10:00:50'), 'T2', 'R2', 'Test', 's1:b2'),
    logged('s1', 'tool_call', ms('10:00:52'), 'T3', 'R3', 'Late', 's1:t3'),
  ])
  await store.append(CASE, 's2', [logged('s2', 'tool_call', ms('10:00:00'), 'T9', 'R9', 'Build', 's2:t1')])
  return { root, projects, pipeline, events, live: join(events, CASE, 's1.jsonl') }
}

function main(cwd: string): string {
  return new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: at('10:00:00'), cwd, message: { role: 'user', content: 'build it' } })
    .assistant({ msgId: 'm1', ts: at('10:00:10'), tools: [{ id: 'b1', name: 'Bash', input: { command: 'git commit -m one' } }] })
    .toolResult({ id: 'b1', ts: at('10:00:20'), content: `[main ${SHA1.slice(0, 7)}] one\n 1 file changed` })
    .assistant({ msgId: 'm2', ts: at('10:00:30'), tools: [{ id: 'spawn', name: 'Agent', input: { subagent_type: 'Explore', description: 'look' } }] })
    .toolResult({ id: 'spawn', ts: at('10:00:40'), content: 'done\nagentId: a1' })
    .assistant({ msgId: 'm3', ts: at('10:00:50'), tools: [{ id: 'b2', name: 'Bash', input: { command: 'git commit -m two' } }] })
    .toolResult({ id: 'b2', ts: at('10:00:51'), content: `[main ${SHA2.slice(0, 7)}] two\n 1 file changed` })
    .assistant({ msgId: 'm4', ts: at('10:00:55'), tools: [{ id: 'b3', name: 'Bash', input: { command: 'git commit -qm never-logged' } }] })
    .toolResult({ id: 'b3', ts: at('10:00:56'), content: '' })
    .toString()
}

function agent(): string {
  return new TranscriptFixture()
    .assistant({ msgId: 'a1', ts: at('10:00:45'), tools: [{ id: 'ab1', name: 'Bash', input: { command: 'git commit -m three' } }] })
    .toolResult({ id: 'ab1', ts: at('10:00:46'), content: `[main ${SHA3.slice(0, 7)}] three\n 1 file changed` })
    .toString()
}

function logged(session: string, type: ProcessEvent['event_type'], ts: number, task: string, run: string, stage: string, id: string, sha = ''): ProcessEvent {
  return {
    v: 1,
    id,
    ts,
    run_id: run,
    session_id: session,
    task_id: task,
    case: CASE,
    stage,
    event_type: type,
    raw_tool: '',
    command_head: '',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: sha,
    source: 'live',
    approximate: false,
  }
}

function storeAt(root: string, files: FileStore, warn: (m: string) => void = (m) => { throw new Error(m) }): EventStore {
  return new EventStore({ files, root, config: ConfigLoader.merge(null), warn })
}

function env(f: Fixture, files: FileStore = new NodeFileStore()): { env: CliEnv; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  const e: CliEnv = {
    pipelineDir: f.pipeline,
    eventsRoot: f.events,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files,
    now: () => ms('10:00:00'),
  }
  return { env: e, out, err }
}

/** a hash of every file under the root, with its path */
function snapshot(dir: string): string {
  const lines: string[] = []
  const walk = (d: string): void => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else lines.push(`${p} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`)
    }
  }
  walk(dir)
  return lines.join('\n')
}

async function caseEvents(f: Fixture): Promise<ProcessEvent[]> {
  return storeAt(f.events, new NodeFileStore(), (m) => { throw new Error(m) }).readCase(CASE)
}

function commitShas(events: ProcessEvent[]): string[] {
  return events.filter((e) => e.event_type === 'commit').map((e) => e.commit_sha).sort()
}

test('preview: writes nothing and says what it would add', async () => {
  const f = await fixture()
  const before = snapshot(f.root)
  const { env: e, out } = env(f)
  expect(await RecoverCommand.run(['commits'], e, f.projects)).toBe(0)
  expect(snapshot(f.root)).toBe(before)
  expect(out).toContain(`${CASE}: 2 commits missing in 1 sessions; 1 sessions have no transcript left`)
  expect(out).toContain('1 more commits belong to work that was never logged. They are left out.')
  expect(out).toContain('Nothing was changed. To add them: tracemill recover commits --apply')
  rmSync(f.root, { recursive: true, force: true })
})

test('apply adds exactly the missing commits, the agent one once', async () => {
  const f = await fixture()
  const { env: e, out } = env(f)
  expect(await RecoverCommand.run(['commits', '--apply'], e, f.projects)).toBe(0)
  expect(commitShas(await caseEvents(f))).toEqual([SHA1, SHA2.slice(0, 7), SHA3.slice(0, 7)].sort())
  expect(out).toContain('Now run: tracemill migrate')
  rmSync(f.root, { recursive: true, force: true })
})

test('second apply adds none', async () => {
  const f = await fixture()
  await RecoverCommand.run(['commits', '--apply'], env(f).env, f.projects)
  const once = await caseEvents(f)
  const { env: e, out } = env(f)
  expect(await RecoverCommand.run(['commits', '--apply'], e, f.projects)).toBe(0)
  expect(out).toEqual(['No missing commits found.', '1 more commits belong to work that was never logged. They are left out.', '1 sessions could not be checked: their transcripts are gone.'])
  expect(await caseEvents(f)).toEqual(once)
  rmSync(f.root, { recursive: true, force: true })
})

test('apply keeps every line that existed before, byte for byte and in order', async () => {
  const f = await fixture()
  const before = readFileSync(f.live, 'utf8')
  await RecoverCommand.run(['commits', '--apply'], env(f).env, f.projects)
  const after = readFileSync(f.live, 'utf8')
  expect(after.startsWith(before)).toBe(true)
  expect(after.length).toBeGreaterThan(before.length)
  rmSync(f.root, { recursive: true, force: true })
})

test('apply backs up the events first and prints where', async () => {
  const f = await fixture()
  const original = readFileSync(f.live, 'utf8')
  const { env: e, out } = env(f)
  await RecoverCommand.run(['commits', '--apply'], e, f.projects)
  const line = out.find((l) => l.startsWith('backup: '))
  expect(line).toBeDefined()
  const path = line!.slice('backup: '.length).split(' (')[0]
  expect(readFileSync(join(path, CASE, 's1.jsonl'), 'utf8')).toBe(original)
  rmSync(f.root, { recursive: true, force: true })
})

test('unwritable backup target changes nothing', async () => {
  const f = await fixture()
  writeFileSync(join(f.pipeline, 'backups'), 'not a folder')
  const before = snapshot(f.root)
  const { env: e, err } = env(f)
  expect(await RecoverCommand.run(['commits', '--apply'], e, f.projects)).toBe(1)
  expect(err.join('\n')).toContain('Backup failed, so nothing was changed')
  expect(snapshot(f.root)).toBe(before)
  rmSync(f.root, { recursive: true, force: true })
})

test('a recovered commit carries the task, run and stage of its own step', async () => {
  const f = await fixture()
  await RecoverCommand.run(['commits', '--apply'], env(f).env, f.projects)
  const recovered = (await caseEvents(f)).find((e) => e.event_type === 'commit' && e.commit_sha === SHA2.slice(0, 7))
  expect(recovered).toBeDefined()
  expect(recovered!.task_id).toBe('T2')
  expect(recovered!.run_id).toBe('R2')
  expect(recovered!.stage).toBe('Test')
  expect(recovered!.source).toBe('backfill')
  expect(recovered!.approximate).toBe(false)
  rmSync(f.root, { recursive: true, force: true })
})

test('a warning from append exits 1 and names the backup', async () => {
  class FailingAppend extends NodeFileStore {
    async append(): Promise<void> {
      throw new Error('disk full')
    }
  }
  const f = await fixture()
  const { env: e, err } = env(f, new FailingAppend())
  expect(await RecoverCommand.run(['commits', '--apply'], e, f.projects)).toBe(1)
  expect(err.join('\n')).toContain('event log write failed: disk full')
  expect(err.join('\n')).toContain(join(f.pipeline, 'backups'))
  rmSync(f.root, { recursive: true, force: true })
})

test('bad arguments print usage and exit 2', async () => {
  const f = await fixture()
  for (const args of [['nope'], ['commits', 'a', 'b'], ['commits', '--bogus', 'x']]) {
    const { env: e, err } = env(f)
    expect(await RecoverCommand.run(args, e, f.projects)).toBe(2)
    expect(err.join('\n')).toContain('usage: recover commits')
  }
  rmSync(f.root, { recursive: true, force: true })
})

test('preview and apply both say what an open session does to added commits', async () => {
  const f = await fixture()
  const a = env(f)
  await RecoverCommand.run(['commits'], a.env, f.projects)
  expect(a.out).toContain('Close open Claude Code sessions first: an open one rewrites its log and would drop the added commits.')
  const b = env(f)
  await RecoverCommand.run(['commits', '--apply'], b.env, f.projects)
  expect(b.out).toContain('If a Claude Code session was open, close it and run this again: it may have dropped the added commits.')
  rmSync(f.root, { recursive: true, force: true })
})
