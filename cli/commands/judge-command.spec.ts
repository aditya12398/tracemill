import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import type { Candidate, CandidateSource } from '../judge/candidate-source'
import { FileJudgeSampleStore } from '../judge/file-judge-sample-store'
import type { JudgeAdapter, JudgeResult, JudgeStep, JudgeVerdict } from '../judge/judge-adapter'
import type { JudgeChoice } from '../judge/judge-chooser'
import { JudgeUnavailable } from '../judge/judge-unavailable'
import { SqliteJudgeStore } from '../judge/sqlite-judge-store'
import { FileTaskMarkStore } from '../judge/file-task-mark-store'
import { ScriptedJudge, taskInput } from '../judge/task-judge.fixture'
import type { TaskVerdict } from '../judge/task-judge-input'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { CliEnv } from './cli-env'
import { FailureReporter } from '../monitoring/failure-reporter'
import { JudgeCommand } from './judge-command'

class FakeJudge implements JudgeAdapter {
  readonly kind = 'claude' as const; readonly licence = 'Test licence'; readonly runsWhere = 'your Claude' as const
  calls = 0
  readonly seen: string[] = []
  constructor(readonly id: string, readonly name: string, private readonly script: (i: number) => JudgeResult | Error) {}
  async judge(s: JudgeStep, _g: string): Promise<JudgeResult> {
    this.seen.push(s.id)
    const r = this.script(this.calls++)
    if (r instanceof Error) throw r
    return r
  }
}
const ok = (v: JudgeVerdict): JudgeResult => ({ verdict: v, reason: 'because', tokens: 5 })
const chooserOf = (judge: JudgeAdapter | null, reason = 'test') => ({ choose: async (): Promise<JudgeChoice> => ({ judge, reason, offer: null }) })

let dir = ''
let mem: MemoryFileStore
let out: string[]
let err: string[]
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jcmd-'))
  mem = new MemoryFileStore()
  out = []
  err = []
})
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

function env(over: Partial<CliEnv> = {}): CliEnv {
  return { pipelineDir: dir, eventsRoot: `${dir}/events`, out: (s) => out.push(s), err: (s) => err.push(s), files: mem, now: () => 7, ...over }
}
function migrate(): void {
  const t = new SqliteTrajectoryStore()
  t.open(join(dir, 'trajectories.db'))
  t.close()
}
const allowClaude = (extra: object = {}) => mem.write(join(dir, 'process-config.json'), JSON.stringify({ judge: { kind: 'claude', ...extra } }))
/** puts steps in the database as recorded by one harness */
function recorded(ids: string[], harness: string): void {
  const d = new Database(join(dir, 'trajectories.db'))
  const session = `rec-${harness}`
  d.run("INSERT OR IGNORE INTO session (id, case_name, project, started, ended, branch, title, harness) VALUES (?, 'p', 'p', 0, 1, '', '', ?)", [session, harness])
  for (const id of ids) {
    d.run(
      "INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset) VALUES (?, 'p', ?, '1', 1, 'b', 'tool_call', 'Bash', '', '', 'ok', 0, 0, 0, 0, 0, 'main', '', '', '', '', '', 'f', 0)",
      [id, session],
    )
  }
  d.close()
}
/** n marked steps, recorded by `harness` (null: the database does not know the step) */
async function mark(n: number, harness: string | null = 'claude-code', from = 0): Promise<void> {
  const s = new FileJudgeSampleStore(mem, join(dir, 'judge-samples.json'))
  if (harness !== null) recorded(Array.from({ length: n }, (_, i) => `id${from + i}`), harness)
  if ((await mem.read(join(dir, 'process-config.json'))) === null) await allowClaude()
  for (let i = from; i < from + n; i++) {
    await s.add({
      id: `id${i}`, project: 'p', prompt_head: '', stage: 'b', goal: 'g', expected: 'yes', marked_at: 1,
      step: { id: `id${i}`, stage: 'b', tool: 'Bash', cmd_head: '', cmd_sub: '', outcome: 'ok', files: [] },
    })
  }
}
const right = (n: number) => (i: number) => ok(i < n ? 'yes' : 'no')
const text = () => out.join('\n')
const row = (id: string) => {
  const s = new SqliteJudgeStore()
  s.open(join(dir, 'trajectories.db'))
  const r = s.judgeRow(id)
  s.close()
  return r
}

test('16: judge test stores 27 of 30 and show prints it', async () => {
  migrate()
  await mark(30)
  const judge = new FakeJudge('fj', 'Fake Judge', right(27))
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })).toBe(0)
  expect(text()).toContain('Judge Fake Judge: 27 of 30 right on the steps you marked (rubric v3). Tokens used: 150.')
  expect(text()).toContain('wrong: id27')
  expect(text()).toContain('It needs 29 of 30, so its answers are shown but do not count toward Quality.')
  expect(row('fj')).toMatchObject({ tested_right: 27, tested_of: 30 })
  out.length = 0
  expect(await JudgeCommand.run(['show'], env(), { chooser: chooserOf(judge) })).toBe(0)
  expect(text()).toContain('Tested: 27 of 30 steps you marked (rubric v3)')
  expect(text()).toContain('Judge: Fake Judge (test)')
  expect(text()).toContain('Runs: your Claude')
  expect(text()).toContain('Licence: Test licence')
})

test('16b: 29 of 30 passes and says its answers now count', async () => {
  migrate()
  await mark(30)
  const judge = new FakeJudge('fj', 'Fake Judge', right(29))
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })).toBe(0)
  expect(text()).toContain('It passed, so its answers now count toward Quality.')
  expect(row('fj')).toMatchObject({ tested_right: 29, tested_of: 30 })
})

test('17: show says Not tested yet: no database, untested, rubric changed', async () => {
  const judge = new FakeJudge('fj', 'Fake Judge', right(0))
  expect(await JudgeCommand.run(['show'], env(), { chooser: chooserOf(judge) })).toBe(0)
  expect(text()).toContain('Not tested yet')
  migrate()
  out.length = 0
  await JudgeCommand.run(['show'], env(), { chooser: chooserOf(judge) })
  expect(text()).toContain('Not tested yet')
  const s = new SqliteJudgeStore()
  s.open(join(dir, 'trajectories.db'))
  s.saveJudge({ id: 'fj', kind: 'claude', name: 'Fake Judge', licence: 'x', runs_where: 'your Claude', rubric_version: 1 })
  s.recordTest('fj', 1, 20, 30)
  s.close()
  const db = new Database(join(dir, 'trajectories.db'))
  db.run("UPDATE judge SET rubric_version = 0 WHERE id = 'fj'")
  db.close()
  out.length = 0
  await JudgeCommand.run(['show'], env(), { chooser: chooserOf(judge) })
  expect(text()).toContain('Not tested yet (the rubric changed from v0 to v3; run judge test)')
  out.length = 0
  await JudgeCommand.run(['show'], env(), { chooser: chooserOf(null, 'nothing here') })
  expect(text()).toContain('Judge: none (nothing here). The AI-judged parts of the score are left out.')
})

test('18: fewer than 30 and failures print their sentences', async () => {
  migrate()
  await mark(12)
  const judge = new FakeJudge('fj', 'Fake Judge', (i) => (i === 4 ? new Error('x') : ok('yes')))
  await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })
  expect(text()).toContain('Only 12 of 30 are marked; mark the rest for a full test.')
  expect(text()).toContain('1 steps could not be judged and count as wrong.')
  expect(row('fj')).toMatchObject({ tested_right: 11, tested_of: 12 })
})

test('19: no samples, no judge, unavailable, no database', async () => {
  migrate()
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(new FakeJudge('a', 'A', right(1))) })).toBe(2)
  expect(err.join('\n')).toContain('No marked steps yet')
  await mark(3)
  err.length = 0
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(null, 'no claude') })).toBe(1)
  expect(err.join('\n')).toContain('No working judge: no claude. Nothing was tested.')
  expect(row('a')).toBeNull()
  err.length = 0
  const down = new FakeJudge('d', 'D', () => new JudgeUnavailable('offline'))
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(down) })).toBe(1)
  expect(err.join('\n')).toContain('The judge could not be reached: offline. Nothing was stored.')
  expect(row('d')).toBeNull()
  await rm(join(dir, 'trajectories.db'))
  err.length = 0
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(new FakeJudge('a', 'A', right(3))) })).toBe(1)
  expect(err.join('\n')).toContain('database not found')
  const db = new Database(join(dir, 'trajectories.db'))
  db.run('PRAGMA user_version = 6')
  db.close()
  err.length = 0
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(new FakeJudge('a', 'A', right(3))) })).toBe(1)
  expect(err.join('\n')).toContain('needs migration')
})

test('judge test: marked steps of another harness, or of none on record, are not sent without a yes', async () => {
  migrate()
  await mark(3)
  await mark(2, 'codex', 3)
  await mark(1, '', 5)
  await mark(1, null, 6)
  const judge = new FakeJudge('fj', 'Fake Judge', right(9))
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })).toBe(0)
  expect(judge.seen).toEqual(['id0', 'id1', 'id2'])
  expect(text()).toContain('4 marked steps were not sent: recorded by another company\'s agent, or by one not known yet.')
  expect(text()).toContain('To test on them too: tracemill config judge.allow claude --confirm-send-data')
  expect(text()).toContain('Only 3 of 30 could be used; a full test needs 30.')
  expect(row('fj')).toMatchObject({ tested_right: 3, tested_of: 3 })
  // the saved yes for this judge covers them
  await allowClaude({ sendConsent: 'claude' })
  const allowed = new FakeJudge('fj', 'Fake Judge', right(9))
  await JudgeCommand.run(['test'], env(), { chooser: chooserOf(allowed) })
  expect(allowed.seen.length).toBe(7)
})

test('judge test: a yes for another judge or another address covers nothing, and nothing is stored', async () => {
  migrate()
  await mark(2, 'codex')
  for (const extra of [{ sendConsent: 'agy' }, { kind: 'jev' }, { kind: 'hosted', url: 'https://b.example/v1', sendConsent: 'hosted', sendConsentUrl: 'https://a.example/v1' }, { kind: 'off' }]) {
    await allowClaude(extra)
    const judge = new FakeJudge('fj', 'Fake Judge', right(9))
    expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })).toBe(1)
    expect(judge.seen).toEqual([])
    expect(err.join('\n')).toContain('No marked step may be sent to this judge. Nothing was tested.')
    expect(row('fj')).toBeNull()
  }
})

test('judge test: a judge on this machine reads every marked step', async () => {
  migrate()
  await mark(1, 'codex')
  await mark(1, null, 1)
  await allowClaude({ kind: 'local' })
  const judge = new FakeJudge('fj', 'Fake Judge', right(9))
  await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })
  expect(judge.seen).toEqual(['id0', 'id1'])
  expect(text()).not.toContain('not sent')
})

test('judge test: a database that does not record harnesses holds every step', async () => {
  migrate()
  await mark(2)
  const d = new Database(join(dir, 'trajectories.db'))
  d.run('ALTER TABLE session DROP COLUMN harness')
  d.run('PRAGMA user_version = 9')
  d.close()
  const judge = new FakeJudge('fj', 'Fake Judge', right(9))
  expect(await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })).toBe(1)
  expect(judge.seen).toEqual([])
})

class FakeSource implements CandidateSource {
  candidates(exclude: Set<string>, count: number): Candidate[] {
    return Array.from({ length: 40 }, (_, i): Candidate => ({
      project: 'p', prompt_head: '', goal: 'Work on p',
      step: { id: `c${i}`, stage: 'b', tool: 'Bash', cmd_head: '', cmd_sub: '', outcome: 'ok', files: [] },
    })).filter((c) => !exclude.has(c.step.id)).slice(0, count)
  }
}
test('20: mark needs a terminal; scripted input stores; usage', async () => {
  expect(await JudgeCommand.run(['mark'], env(), { source: new FakeSource() })).toBe(2)
  expect(err.join('\n')).toContain('needs a terminal')
  const answers = ['y', 'n', 'u', 'q']
  expect(await JudgeCommand.run(['mark'], env({ readLine: async () => answers.shift() ?? null }), { source: new FakeSource() })).toBe(0)
  expect(await mem.read(join(dir, 'judge-samples.json'))).toContain('"expected": "unsure"')
  expect(text()).toContain('3 of 30 marked.')
  for (const args of [[], ['bogus']]) {
    err.length = 0
    expect(await JudgeCommand.run(args, env())).toBe(2)
    expect(err.join('\n')).toContain('usage: judge mark | judge test | judge show')
  }
  expect(await JudgeCommand.run(['mark'], env({ readLine: async () => null }), { source: { candidates: () => { throw new Error('no trajectory database yet: run migrate first') } } })).toBe(1)
})

test('21: a second judge does not change the first one\'s row', async () => {
  migrate()
  await mark(30)
  const a = new FakeJudge('ja', 'Judge A', right(27))
  const b = new FakeJudge('jb', 'Judge B', right(10))
  await JudgeCommand.run(['test'], env(), { chooser: chooserOf(a) })
  await JudgeCommand.run(['test'], env(), { chooser: chooserOf(b) })
  expect(row('ja')).toMatchObject({ tested_right: 27, tested_of: 30 })
  expect(row('jb')).toMatchObject({ tested_right: 10, tested_of: 30 })
  out.length = 0
  await JudgeCommand.run(['show'], env(), { chooser: chooserOf(a) })
  expect(text()).toContain('27 of 30')
  out.length = 0
  await JudgeCommand.run(['show'], env(), { chooser: chooserOf(b) })
  expect(text()).toContain('10 of 30')
})

test('config: judge block is read from process-config.json; bad JSON falls back', async () => {
  migrate()
  let seen: unknown = null
  const chooser = { choose: async (s: unknown): Promise<JudgeChoice> => { seen = s; return { judge: null, reason: 'x', offer: null } } }
  await mem.write(join(dir, 'process-config.json'), JSON.stringify({ judge: { kind: 'local' } }))
  await JudgeCommand.run(['show'], env(), { chooser })
  expect((seen as { kind: string }).kind).toBe('local')
  await mem.write(join(dir, 'process-config.json'), '{bad')
  await JudgeCommand.run(['show'], env(), { chooser })
  expect((seen as { kind: unknown }).kind).toBeNull()
})

function stepsDb(steps: number, harness = 'claude-code'): void {
  migrate()
  const d = new Database(join(dir, 'trajectories.db'))
  for (let i = 0; i < steps; i++) {
    d.run(
      "INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset) VALUES (?, 'p', 'a', '1', ?, 'Edit', 'tool_call', 'Edit', '', '', 'ok', 0, 0, 0, 0, 0, 'main', '', '', '', '', '', 'f', 0)",
      [`s${i}`, i],
    )
  }
  // recorded by Claude Code: the privacy gate lets a Claude judge read it
  d.run("INSERT OR REPLACE INTO session (id, case_name, project, started, ended, branch, title, harness) VALUES ('a', 'p', 'p', 0, 1, '', '', ?)", [harness])
  d.close()
}
const judgeNotices = () => FailureReporter.read(dir).then((all) => all.filter((n) => n.source === 'judge'))

test('judge run: every step failing leaves a judge notice', async () => {
  stepsDb(2)
  await mem.write(join(dir, 'process-config.json'), JSON.stringify({ judge: { kind: 'claude' } }))
  const code = await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(new FakeJudge('f', 'F', () => new Error('judge refused'))) })
  expect(code).toBe(0)
  expect(await judgeNotices()).toMatchObject([{ source: 'judge', message: 'no step could be judged' }])
})

test('judge run: a run that throws leaves a judge notice and still throws', async () => {
  stepsDb(1)
  const chooser = { choose: async (): Promise<JudgeChoice> => { throw new Error('chooser broke') } }
  await expect(JudgeCommand.run(['run', 'p'], env(), { chooser })).rejects.toThrow('chooser broke')
  expect(await judgeNotices()).toMatchObject([{ source: 'judge', message: 'chooser broke' }])
})

test('judge run: one step judged clears the judge notice', async () => {
  stepsDb(2)
  await mem.write(join(dir, 'process-config.json'), JSON.stringify({ judge: { kind: 'claude' } }))
  await new FailureReporter(dir, () => 1).report('judge', new Error('old failure'))
  const code = await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(new FakeJudge('f', 'F', right(5))) })
  expect(code).toBe(0)
  expect(await judgeNotices()).toEqual([])
  expect(text()).toContain('Judged 2 steps')
})

test('judge run: a judge that is off is not a failure', async () => {
  stepsDb(2)
  const code = await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(null, 'the judge is off') })
  expect(code).toBe(0)
  expect(text()).toContain('Nothing judged: the judge is off.')
  expect(await judgeNotices()).toEqual([])
})

test('judge run: nothing to do leaves an existing notice unchanged', async () => {
  stepsDb(0)
  await new FailureReporter(dir, () => 1).report('judge', new Error('old failure'))
  const code = await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(new FakeJudge('f', 'F', right(5))) })
  expect(code).toBe(0)
  expect(await judgeNotices()).toMatchObject([{ source: 'judge', message: 'old failure' }])
})

test('judge run: steps of another harness are held back, and the output says how to check them later', async () => {
  stepsDb(2, 'opencode')
  await mem.write(join(dir, 'process-config.json'), JSON.stringify({ judge: { kind: 'claude' } }))
  const first = new FakeJudge('f', 'F', right(5))
  expect(await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(first) })).toBe(0)
  expect(first.calls).toBe(0)
  expect(text()).toContain('2 steps were not checked')
  expect(text()).toContain('tracemill config judge.allow claude --confirm-send-data, then: tracemill judge run p')
  // the user allows it: the same command now checks them
  await mem.write(join(dir, 'process-config.json'), JSON.stringify({ judge: { kind: 'claude', sendConsent: 'claude' } }))
  const second = new FakeJudge('f', 'F', right(5))
  await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(second) })
  expect(second.calls).toBe(2)
})

/** what the made-up user says about task T-i, unless a test says otherwise: every fourth is not done */
const truth = (i: number): TaskVerdict => (i % 4 === 3 ? 'not_done' : 'done')
async function markTasks(n: number, over: { mark?: TaskVerdict; harness?: string; from?: number } = {}): Promise<void> {
  const s = new FileTaskMarkStore(mem, join(dir, 'task-marks.json'))
  const from = over.from ?? 0
  for (let i = from; i < from + n; i++) await s.set({ project: 'p', harness: over.harness ?? 'claude-code', input: taskInput({ taskId: `T-${i}` }), mark: over.mark ?? truth(i), marked_at: 1 })
}
const taskJudge = (right: number) => new ScriptedJudge((input, n) => ({ verdict: (truth(Number(input.taskId.slice(2))) === 'done') === n < right ? 'done' : 'not_done', evidenceStepId: 'a', reason: 'r', tokens: 5 }))

test('judge test --tasks: 27 of 30 passes, unsure marks are left out, and show prints both tests', async () => {
  migrate()
  await allowClaude()
  await markTasks(30)
  await markTasks(4, { mark: 'unsure', from: 30 })
  const judge = taskJudge(27)
  expect(await JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(judge) })).toBe(0)
  expect(judge.asked.length).toBe(30)
  expect(text()).toContain('27 of 30 right on the tasks you marked (task rubric v1)')
  expect(text()).toContain('74% to 97%')
  expect(text()).toContain('It passed')
  expect(row('fake')).toMatchObject({ task_tested_right: 27, task_tested_of: 30, task_rubric_version: 1, tested_right: null })
  await mark(30)
  await JudgeCommand.run(['test'], env(), { chooser: chooserOf(judge) })
  out.length = 0
  await JudgeCommand.run(['show'], env(), { chooser: chooserOf(judge) })
  expect(text()).toContain('Tested: 30 of 30 steps you marked (rubric v3)')
  expect(text()).toContain('Tested on tasks: 27 of 30 tasks you marked (task rubric v1), 74% to 97%')
})

test('judge test --tasks: a judge that always says done cannot pass on marks that are nearly all done', async () => {
  migrate()
  await allowClaude()
  await markTasks(28, { mark: 'done' })
  await markTasks(2, { mark: 'not_done', from: 28 })
  const always = new ScriptedJudge(() => ({ verdict: 'done', evidenceStepId: 'a', reason: 'r', tokens: 5 }))
  expect(await JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(always) })).toBe(0)
  expect(text()).toContain('28 of 30 right')
  expect(text()).toContain('Not a full test: only 2 of the marks have the rarer answer')
  expect(text()).not.toContain('It passed')
})

test('judge test --tasks: 26 of 30 does not pass, and fewer than 30 is no full test', async () => {
  migrate()
  await allowClaude()
  await markTasks(29)
  await JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(taskJudge(29)) })
  expect(text()).toContain('Only 29 of 30')
  expect(text()).not.toContain('It passed')
  out.length = 0
  await markTasks(1, { from: 29 })
  await JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(taskJudge(26)) })
  expect(text()).toContain('It needs 27 of 30')
})

test('judge test --tasks: marked tasks of another harness are not sent without a yes', async () => {
  migrate()
  await allowClaude()
  await markTasks(3)
  await markTasks(2, { harness: 'codex', from: 3 })
  await markTasks(1, { harness: '', from: 5 })
  const judge = taskJudge(9)
  await JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(judge) })
  expect(judge.asked).toEqual(['task s/T-0', 'task s/T-1', 'task s/T-2'])
  expect(text()).toContain('3 marked tasks were not sent')
  expect(text()).toContain('config judge.allow claude --confirm-send-data')
  await allowClaude({ sendConsent: 'claude' })
  const allowed = taskJudge(9)
  await JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(allowed) })
  expect(allowed.asked.length).toBe(6)
})

test('judge test --tasks: nothing marked, no judge, judge gone, old database', async () => {
  migrate()
  await allowClaude()
  const run = (judge: JudgeAdapter | null) => JudgeCommand.run(['test', '--tasks'], env(), { chooser: chooserOf(judge, 'none here') })
  expect(await run(taskJudge(1))).toBe(2)
  expect(err.join()).toContain('judge mark --tasks')
  await markTasks(3, { mark: 'unsure' })
  expect(await run(taskJudge(1))).toBe(2)
  await markTasks(3)
  expect(await run(null)).toBe(1)
  expect(await run(new ScriptedJudge(() => new JudgeUnavailable('offline')))).toBe(1)
  expect(err.join()).toContain('Nothing was stored')
  expect(row('fake')).toBeNull()
  const db = new Database(join(dir, 'trajectories.db'))
  db.run('PRAGMA user_version = 10')
  db.close()
  const judge = taskJudge(3)
  expect(await run(judge)).toBe(1)
  expect(err.join()).toContain('needs migration')
  expect(judge.asked).toEqual([])
})

test('judge mark --tasks needs a terminal; an unknown option or id is refused', async () => {
  migrate()
  expect(await JudgeCommand.run(['mark', '--tasks'], env())).toBe(2)
  expect(err.join()).toContain('needs a terminal')
  const readLine = async () => null
  expect(await JudgeCommand.run(['mark', '--tasks'], env({ readLine }))).toBe(0)
  expect(await JudgeCommand.run(['mark', '--tasks', 'a/none'], env({ readLine }))).toBe(1)
  expect(await JudgeCommand.run(['mark', '--task'], env({ readLine }))).toBe(2)
  expect(await JudgeCommand.run(['test', '--task'], env())).toBe(2)
})

test('judge run says how many tasks and steps it judged', async () => {
  stepsDb(3)
  await allowClaude()
  const d = new Database(join(dir, 'trajectories.db'))
  d.run(`INSERT INTO task (id, session_id, task_id, case_name, prompt_head, started, ended, type_tag, type_reason, mode, outcome, finished, steps_to_finish, step_count, failed_steps, commit_count, edit_count,
    corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write, wall_ms, active_ms) SELECT session_id || '/' || task_id, session_id, task_id, 'p', 'do it', 0, 1, '', '', '', 'none', 1, 1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 FROM step LIMIT 1`)
  d.close()
  await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(taskJudge(1)) })
  expect(text()).toContain('Judged 1 tasks')
  expect(text()).toContain('Judged 3 steps')
})
