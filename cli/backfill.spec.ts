import { afterAll, beforeAll, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

import { Backfill } from './backfill'
import type { BackfillOptions, BackfillReport } from './backfill'
import { NodeFileStore } from './node-file-store'
import { Totals } from './totals'
import { ConfigLoader } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'
import type { ProcessEvent } from '../hooks/process/event'
import { TranscriptFixture } from '../hooks/process/fixtures/transcript-fixture'

const CASE = 'expense-app'
const SESSION_ID = 'sess-1'

interface Setup { root: string; project: string; projects: string; pipeline: string; events: string; sha1: string; sha2: string }

const at = (hms: string): string => `2026-12-15T${hms}Z`
const ms = (hms: string): number => Date.parse(at(hms))
const usage = (input: number, output: number, cacheRead: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: 0,
})

let base: Setup
let report: BackfillReport
let events: ProcessEvent[]

beforeAll(async () => {
  base = setup(false)
  report = await run(base)
  events = await readCase(base)
})

afterAll(() => {
  rmSync(base.root, { recursive: true, force: true })
})

test('backfill: one event of each type from the transcript, pipeline and git', () => {
  const counts: Record<string, number> = {}
  for (const e of events) counts[e.event_type] = (counts[e.event_type] ?? 0) + 1
  expect(counts).toEqual({
    session_start: 1,
    user_prompt: 1,
    tool_call: 3,
    commit: 2,
    agent_spawn: 1,
    agent_return: 1,
    model_turn: 1,
    decision: 1,
    context_loss: 1,
    stage_move: 2,
  })
  expect(events.length).toBe(14)
})

test('backfill: the commit that appears in the transcript is not repeated, the git-only one is approximate', () => {
  const commits = events.filter((e) => e.event_type === 'commit')
  const fromGit = commits.find((e) => e.commit_sha === base.sha2)
  expect(fromGit?.approximate).toBe(true)
  expect(fromGit?.intent).toBe('second')
  expect(commits.filter((e) => e.commit_sha.slice(0, 7) === base.sha1.slice(0, 7))).toHaveLength(1)
})

test('backfill: stage moves are approximate and carry the pipeline stage', () => {
  const moves = events.filter((e) => e.event_type === 'stage_move')
  expect(moves.map((e) => e.intent)).toEqual(['moved on to Visual scope', 'moved on to Backend'])
  expect(moves.every((e) => e.approximate)).toBe(true)
  expect(moves.map((e) => e.stage)).toEqual(['Visual scope', 'Backend'])
})

test('backfill: events are from the backfill source with the case name', () => {
  for (const e of events) {
    expect(e.source).toBe('backfill')
    expect(e.case).toBe(CASE)
    expect(e.session_id).toBe(SESSION_ID)
  }
  expect(events.find((e) => e.event_type === 'user_prompt')?.approximate).toBe(false)
})

test('backfill: gaps are the meta-only agent', () => {
  expect(report.sessions).toBe(1)
  expect(report.agentRuns).toBe(1)
  expect(report.events).toBe(14)
  expect(report.gaps).toEqual([{ agentId: 'ag2', reason: 'transcript missing' }])
})

test('backfill: the report is also written next to the events', () => {
  const written = JSON.parse(readFileSync(join(base.events, CASE, 'backfill-report.json'), 'utf8'))
  expect(written).toEqual(report)
})

test('backfill: totals equal hand-computed values', () => {
  // tokens: msg-1 100 out, msg-2 50 out, msg-3 20 out, msg-4 30 out; agent a-1 30 out;
  // the agent_return event carries no tokens (they are on the agent's inner events)
  expect(Totals.summarize(events)).toEqual({
    events: 14,
    model_calls: 5,
    output_tokens: 230,
    agent_output_tokens: 30,
    agent_runs: 1,
    decisions: 1,
    compactions: 1,
    commits: 2,
    friction: 0,
  })
})

test('backfill: a second run gives identical events and report', async () => {
  const again = await run(base)
  expect(again).toEqual(report)
  expect(JSON.stringify(await readCase(base))).toBe(JSON.stringify(events))
})

test('backfill: until drops events after the time', async () => {
  const cut = setup(false, 'cut')
  const partial = await run(cut, ms('10:00:47'))
  const kept = await readCase(cut)
  expect(kept.every((e) => e.ts <= ms('10:00:47'))).toBe(true)
  expect(kept.filter((e) => e.event_type === 'stage_move')).toHaveLength(1)
  expect(partial.agentRuns).toBe(1)
  rmSync(cut.root, { recursive: true, force: true })
})

test('backfill: agent meta that is not JSON is a bad meta gap', async () => {
  const bad = setup(true)
  const result = await run(bad)
  expect(result.gaps).toEqual([
    { agentId: 'ag2', reason: 'transcript missing' },
    { agentId: 'ag3', reason: 'bad meta' },
  ])
  rmSync(bad.root, { recursive: true, force: true })
})

test('backfill: no sessions gives a zero report', async () => {
  const empty = setup(false, 'empty')
  rmSync(empty.projects, { recursive: true, force: true })
  mkdirSync(empty.projects)
  const result = await run(empty)
  expect(result).toEqual({ sessions: 0, events: 0, agentRuns: 0, gaps: [] })
  rmSync(empty.root, { recursive: true, force: true })
})

test('backfill: a commit made while no session was open is not put on the agent', async () => {
  const s = setup(false, 'own')
  writeFileSync(join(s.project, 'c.txt'), 'c')
  git(s.project, ['add', '-A'])
  git(s.project, ['commit', '-q', '-m', 'by hand, much later'])
  const own = git(s.project, ['rev-parse', 'HEAD']).trim()
  await run(s)
  const shas = (await readCase(s)).map((e) => e.commit_sha)
  expect(shas).toContain(s.sha2)
  expect(shas).not.toContain(own)
  rmSync(s.root, { recursive: true, force: true })
})

function setup(badMeta: boolean, tag = 'main'): Setup {
  const root = mkdtempSync(join(tmpdir(), `backfill-${tag}-`))
  const project = join(root, 'work', CASE)
  mkdirSync(project, { recursive: true })
  git(project, ['init', '-q'])
  writeFileSync(join(project, 'a.txt'), 'a')
  git(project, ['add', '-A'])
  git(project, ['commit', '-q', '-m', 'first'])
  const sha1 = git(project, ['rev-parse', 'HEAD']).trim()
  writeFileSync(join(project, 'b.txt'), 'b')
  git(project, ['add', '-A'])
  // made while the session is open
  git(project, ['commit', '-q', '-m', 'second', '--date', at('10:00:46')], { GIT_COMMITTER_DATE: at('10:00:46') })
  const sha2 = git(project, ['rev-parse', 'HEAD']).trim()

  const projects = join(root, 'projects')
  const slug = join(projects, '-work-expense-app')
  const agents = join(slug, SESSION_ID, 'subagents')
  mkdirSync(agents, { recursive: true })
  writeFileSync(join(slug, `${SESSION_ID}.jsonl`), session(project, sha1))
  writeFileSync(join(agents, 'agent-ag1.jsonl'), agent())
  writeFileSync(join(agents, 'agent-ag1.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'look', model: 'claude-x' }))
  writeFileSync(join(agents, 'agent-ag2.meta.json'), JSON.stringify({ agentType: 'Plan', description: 'plan', model: 'claude-x' }))
  if (badMeta) {
    writeFileSync(join(agents, 'agent-ag3.jsonl'), agent())
    writeFileSync(join(agents, 'agent-ag3.meta.json'), 'not json')
  }

  const pipeline = join(root, 'pipeline')
  mkdirSync(pipeline, { recursive: true })
  writeFileSync(join(pipeline, `${CASE}.json`), JSON.stringify({
    project: CASE,
    events: [
      { at: ms('10:00:25'), what: 'moved on to Visual scope' },
      { at: ms('10:00:52'), what: 'moved on to Backend' },
    ],
  }))
  return { root, project, projects, pipeline, events: join(root, 'events'), sha1, sha2 }
}

function session(project: string, sha1: string): string {
  return new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: at('10:00:00'), cwd: project, message: { role: 'user', content: 'build it' } })
    .assistant({ msgId: 'msg-1', ts: at('10:00:10'), tools: [{ id: 'b1', name: 'Bash', input: { command: 'git commit -m first' } }], usage: usage(10, 100, 1000) })
    .toolResult({ id: 'b1', ts: at('10:00:20'), content: `[main ${sha1.slice(0, 7)}] first\n 1 file changed` })
    .assistant({ msgId: 'msg-2', ts: at('10:00:30'), tools: [{ id: 'spawn-1', name: 'Agent', input: { subagent_type: 'Explore', description: 'look' } }], usage: usage(0, 50, 0) })
    .toolResult({ id: 'spawn-1', ts: at('10:00:40'), content: 'done\nagentId: ag1' })
    .assistant({ msgId: 'msg-3', ts: at('10:00:45'), text: 'thinking', usage: usage(0, 20, 0) })
    .assistant({
      msgId: 'msg-4',
      ts: at('10:00:50'),
      tools: [{ id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Which?', header: 'Pick', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }], multiSelect: false }] } }],
      usage: usage(0, 30, 0),
    })
    .toolResult({ id: 'q1', ts: at('10:00:55'), content: 'A' })
    .compact(at('10:01:00'), 'auto')
    .toString()
}

function agent(): string {
  return new TranscriptFixture()
    .assistant({ msgId: 'a-1', ts: at('10:00:41'), tools: [{ id: 'r1', name: 'Read', input: { file_path: '/x/a.ts' } }], usage: usage(5, 30, 0) })
    .toolResult({ id: 'r1', ts: at('10:00:42'), content: 'ok' })
    .toString()
}

function git(cwd: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync('git', ['-C', cwd, '-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { encoding: 'utf8', env: { ...process.env, ...env } })
}

function options(s: Setup, until?: number): BackfillOptions {
  return {
    projectFolder: s.project,
    projectsDir: s.projects,
    pipelineDir: s.pipeline,
    eventsRoot: s.events,
    config: ConfigLoader.merge(null),
    until,
  }
}

function run(s: Setup, until?: number): Promise<BackfillReport> {
  return new Backfill().run(options(s, until))
}

async function readCase(s: Setup): Promise<ProcessEvent[]> {
  const store = new EventStore({ files: new NodeFileStore(), root: s.events, config: ConfigLoader.merge(null), warn: (m) => { throw new Error(m) } })
  return store.readCase(CASE)
}

test('backfill: a folder with no sessions does not become a project', async () => {
  const none = await run({ ...base, project: join(base.root, 'no-such-folder') })
  expect(none).toMatchObject({ sessions: 0, events: 0 })
  expect(existsSync(join(base.events, 'no-such-folder'))).toBe(false)
})

test('backfill: an import whose transcript is gone since is kept, and another folder of the same name does not wipe it', async () => {
  const s = setup(false, 'expired')
  await run(s)
  const before = await readCase(s)
  const slug = join(s.projects, '-work-expense-app')
  writeFileSync(join(slug, 'sess-2.jsonl'), session(s.project, s.sha1).replaceAll('"b1"', '"c1"').replaceAll('p1', 'p2'))
  rmSync(join(slug, `${SESSION_ID}.jsonl`))
  await run(s)
  const ids = new Set((await readCase(s)).map((e) => e.id))
  expect(before.filter((e) => !ids.has(e.id))).toEqual([])
  expect([...ids].some((id) => id.startsWith('sess-2:'))).toBe(true)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: steps of a removed subagent file, or of the cut part of a transcript, are kept; nothing is doubled', async () => {
  const s = setup(false, 'cut-files')
  await run(s)
  const before = await readCase(s)
  const slug = join(s.projects, '-work-expense-app')
  rmSync(join(slug, SESSION_ID, 'subagents', 'agent-ag1.jsonl'))
  const main = join(slug, `${SESSION_ID}.jsonl`)
  const lines = readFileSync(main, 'utf8').trimEnd().split('\n')
  writeFileSync(main, `${[lines[0], ...lines.slice(-3)].join('\n')}\n`)
  await run(s)
  await run(s)
  const after = await readCase(s)
  const steps = (l: ProcessEvent[]): string[] => l.map((e) => `${e.event_type} ${e.ts}`).sort()
  expect(steps(after)).toEqual(steps(before))
  expect(new Set(after.map((e) => e.id)).size).toBe(after.length)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: a stage move held by an import kept from before is not put on another session too', async () => {
  const s = setup(false, 'moves')
  await run(s)
  const moves = (l: ProcessEvent[]): number[] => l.filter((e) => e.event_type === 'stage_move').map((e) => e.ts).sort()
  const before = moves(await readCase(s))
  const slug = join(s.projects, '-work-expense-app')
  writeFileSync(join(slug, 'sess-2.jsonl'), session(s.project, s.sha1).replaceAll('b1', 'c1').replaceAll('p1', 'p2'))
  rmSync(join(slug, `${SESSION_ID}.jsonl`))
  await run(s)
  expect(before.length).toBeGreaterThan(0)
  expect(moves(await readCase(s))).toEqual(before)
  rmSync(s.root, { recursive: true, force: true })
})

/** two reads in one message, a commit, a failed call and a question, each with its result on a later line */
function busy(project: string): string[] {
  return new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: at('10:00:00'), cwd: project, message: { role: 'user', content: 'go' } })
    .assistant({ msgId: 'm1', ts: at('10:00:01'), tools: [{ id: 'r1', name: 'Read', input: { file_path: '/a' } }], usage: usage(1, 1, 0) })
    .assistant({ msgId: 'm1', ts: at('10:00:01'), tools: [{ id: 'r2', name: 'Read', input: { file_path: '/b' } }], usage: usage(1, 1, 0) })
    .assistant({ msgId: 'm2', ts: at('10:00:03'), tools: [{ id: 'c1', name: 'Bash', input: { command: 'git commit -m x' } }], usage: usage(1, 1, 0) })
    .toolResult({ id: 'c1', ts: at('10:00:04'), content: '[main abc1234] x' })
    .toString().trimEnd().split('\n')
}

test('backfill: of two calls in the same millisecond, the one whose line was cut is kept', async () => {
  const s = setup(false, 'same-ms')
  const main = join(s.projects, '-work-expense-app', `${SESSION_ID}.jsonl`)
  const lines = busy(s.project)
  writeFileSync(main, `${lines.join('\n')}\n`)
  await run(s)
  const before = (await readCase(s)).map((e) => e.id)
  writeFileSync(main, `${lines.filter((l) => !l.includes('"r2"')).join('\n')}\n`)
  await run(s)
  expect(before.some((id) => id.endsWith(':r2'))).toBe(true)
  expect((await readCase(s)).map((e) => e.id)).toEqual(before)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: a call whose result was cut off keeps the result and the commit it had', async () => {
  const s = setup(false, 'cut-result')
  const main = join(s.projects, '-work-expense-app', `${SESSION_ID}.jsonl`)
  const lines = busy(s.project)
  writeFileSync(main, `${lines.join('\n')}\n`)
  await run(s)
  const facts = async (): Promise<string[]> => (await readCase(s)).map((e) => `${e.id} ${e.outcome.status} ${e.commit_sha}`)
  const before = await facts()
  writeFileSync(main, `${lines.slice(0, -1).join('\n')}\n`)
  await run(s)
  expect(before.some((f) => f.includes(':commit ok abc1234'))).toBe(true)
  expect(await facts()).toEqual(before)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: moves and quiet commits stay when a rerun ends earlier or their source is gone', async () => {
  for (const way of ['until', 'gone']) {
    const s = setup(false, `sources-${way}`)
    await run(s)
    const before = (await readCase(s)).map((e) => e.id)
    if (way === 'gone') {
      rmSync(join(s.pipeline, `${CASE}.json`))
      rmSync(join(s.project, '.git'), { recursive: true })
    }
    await run(s, way === 'until' ? ms('10:00:11') : undefined)
    expect([way, (await readCase(s)).map((e) => e.id)]).toEqual([way, before])
    rmSync(s.root, { recursive: true, force: true })
  }
})

test('backfill: a retry mark stays when the failed call before it was cut; a mark that no longer follows goes', async () => {
  const s = setup(false, 'marks')
  const main = join(s.projects, '-work-expense-app', `${SESSION_ID}.jsonl`)
  const make = (n: number, bad: boolean): string[] => new TranscriptFixture()
    .assistant({ msgId: `m${n}`, ts: at(`10:00:0${n}`), tools: [{ id: `k${n}`, name: 'Bash', input: { command: 'make' } }], usage: usage(1, 1, 0) })
    .toolResult({ id: `k${n}`, ts: at(`10:00:0${n}`), content: bad ? 'boom' : 'ok', isError: bad })
    .toString().trimEnd().split('\n')
  const first = busy(s.project)[0]!
  const save = (...lines: string[]): void => writeFileSync(main, `${lines.join('\n')}\n`)
  save(first, ...make(1, true), ...make(2, false))
  await run(s)
  save(first, ...make(2, false))
  await run(s)
  const ids = async (): Promise<string[]> => (await readCase(s)).map((e) => e.id)
  expect(await ids()).toContain(`${SESSION_ID}:k2:retry`)
  save(first, ...make(1, false), ...make(2, false))
  await run(s)
  expect(await ids()).not.toContain(`${SESSION_ID}:k2:retry`)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: the steps of a subagent keep their task when the result line of its call was cut', async () => {
  const s = setup(false, 'agent-task')
  const slug = join(s.projects, '-work-expense-app')
  const main = join(slug, `${SESSION_ID}.jsonl`)
  const lines = new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: at('10:00:00'), cwd: s.project, message: { role: 'user', content: 'go' } })
    .assistant({ msgId: 'm1', ts: at('10:00:10'), tools: [{ id: 'r9', name: 'Read', input: { file_path: '/a' } }], usage: usage(1, 1, 0) })
    .toolResult({ id: 'r9', ts: at('10:00:11'), content: 'ok' })
    .assistant({ msgId: 'm2', ts: at('10:00:30'), tools: [{ id: 'spawn-1', name: 'Agent', input: { subagent_type: 'Explore', description: 'Task 2 build' } }], usage: usage(1, 1, 0) })
    .toolResult({ id: 'spawn-1', ts: at('10:00:50'), content: 'done\nagentId: ag1' })
    .toString().trimEnd().split('\n')
  writeFileSync(main, `${lines.join('\n')}\n`)
  await run(s)
  const tasks = async (): Promise<string[]> => (await readCase(s)).filter((e) => e.event_type !== 'stage_move').map((e) => `${e.id} ${e.task_id}`)
  const before = await tasks()
  writeFileSync(main, `${lines.slice(0, -1).join('\n')}\n`)
  await run(s)
  expect(await tasks()).toEqual(before)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: the error mark of a call stays when a rerun ends before its result', async () => {
  const s = setup(false, 'until-mark')
  const main = join(s.projects, '-work-expense-app', `${SESSION_ID}.jsonl`)
  rmSync(join(s.projects, '-work-expense-app', SESSION_ID), { recursive: true })
  const lines = [busy(s.project)[0]!, ...new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at('10:00:01'), tools: [{ id: 'k1', name: 'Bash', input: { command: 'make' } }], usage: usage(1, 1, 0) })
    .toolResult({ id: 'k1', ts: at('10:00:09'), content: 'permission denied', isError: true })
    .toString().trimEnd().split('\n')]
  writeFileSync(main, `${lines.join('\n')}\n`)
  await run(s)
  const before = (await readCase(s)).map((e) => e.id)
  await run(s, ms('10:00:05'))
  expect(before).toContain(`${SESSION_ID}:k1:err`)
  expect((await readCase(s)).map((e) => e.id)).toEqual(before)
  rmSync(s.root, { recursive: true, force: true })
})

test('backfill: relative project folder resolves sessions and case name', async () => {
  const s = setup(false, 'relative')
  const rel = `./${relative(process.cwd(), s.project)}`
  const result = await run({ ...s, project: rel })
  expect(result.sessions).toBe(1)
  expect(result.events).toBe(14)
  expect(existsSync(join(s.events, CASE, 'backfill-report.json'))).toBe(true)
  rmSync(s.root, { recursive: true, force: true })
})
