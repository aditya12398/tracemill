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
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { CliEnv } from './cli-env'
import { FailureReporter } from '../monitoring/failure-reporter'
import { JudgeCommand } from './judge-command'

class FakeJudge implements JudgeAdapter {
  readonly kind = 'claude' as const; readonly licence = 'Test licence'; readonly runsWhere = 'your Claude' as const
  calls = 0
  constructor(readonly id: string, readonly name: string, private readonly script: (i: number) => JudgeResult | Error) {}
  async judge(_s: JudgeStep, _g: string): Promise<JudgeResult> {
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
async function mark(n: number): Promise<void> {
  const s = new FileJudgeSampleStore(mem, join(dir, 'judge-samples.json'))
  for (let i = 0; i < n; i++) {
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

test('judge run: an AI check that is off is not a failure', async () => {
  stepsDb(2)
  const code = await JudgeCommand.run(['run', 'p'], env(), { chooser: chooserOf(null, 'AI check is off') })
  expect(code).toBe(0)
  expect(text()).toContain('Nothing judged: AI check is off.')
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
