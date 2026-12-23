import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { JudgeChooser } from './judge-chooser'
import { JudgeRubric } from './judge-rubric'
import type { JudgeAdapter } from './judge-adapter'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { ReportJudge } from './report-judge'

function db(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'tm-rj-')), 't.db')
  const d = new Database(path)
  d.run('CREATE TABLE task (session_id, task_id, prompt_head, type_tag, step_count, failed_steps)')
  d.run('CREATE TABLE step (id, case_name, session_id, task_id, ts, stage, tool, cmd_head, cmd_sub, outcome, failure_mode_id, friction_kind)')
  // the privacy gate reads which harness recorded each session
  d.run('CREATE TABLE session (id, harness)')
  d.run("INSERT INTO session VALUES ('a', 'claude-code'), ('b', 'claude-code')")
  d.run('CREATE TABLE step_file (step_id, path)')
  for (let i = 0; i < 8; i++) d.run(`INSERT INTO step VALUES ('s${i}','p','a','1',${i},'Edit','Edit','','','ok','','')`)
  d.run("INSERT INTO step VALUES ('x','other','b','1',9,'Edit','Edit','','','ok','','')")
  d.close()
  return path
}

const calls: string[] = []
const judge: JudgeAdapter = {
  id: 'fake', kind: 'claude', name: 'Fake', licence: '', runsWhere: 'your Claude',
  judge: async (step) => { calls.push(step.id); return { verdict: 'yes', reason: '', tokens: 10 } },
}
const store = () => ({ saveJudge() {}, getJudgment: () => null, judgeRow: () => null, putJudgment() {}, recordTest() {}, open() {}, close() {} }) as never
// the user said yes to Claude: a report reads its cached answers (the fake chooser stands in for the real one)
const settings = JudgeSettingsReader.from({ kind: 'claude' })
const make = (env: Record<string, string> = {}) =>
  new ReportJudge({ env, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: store })

test('takes the newest 8 steps of each task of this project only', () => {
  expect(new ProjectJudgeJobs(db()).jobs('p').map((j) => j.step.id)).toEqual(['s7', 's6', 's5', 's4', 's3', 's2', 's1', 's0'])
})

test('reads cached answers, never calls the judge, and starts the background run when steps are missing', async () => {
  calls.length = 0
  const started: string[] = []
  const cached = { saveJudge() {}, getJudgment: (id: string) => (id === 's7' ? { verdict: 'yes' } : null), judgeRow: () => null, putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const rj = new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => cached, start: (c) => started.push(c) })
  const out = await rj.run(db(), 'p', settings)
  expect(calls.length).toBe(0)
  expect([out.judgeId, out.answers.yes, started]).toEqual(['fake', 1, ['p']])
  expect(out.notice).toContain('7 more steps')
})

test('nothing pending: no background run', async () => {
  const started: string[] = []
  const all = { saveJudge() {}, getJudgment: () => ({ verdict: 'no' }), judgeRow: () => null, putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const rj = new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => all, start: (c) => started.push(c) })
  const out = await rj.run(db(), 'p', settings)
  expect([started.length, out.answers.no, out.notice]).toEqual([0, 8, null])
})

test('reports whether the judge passed its test on the current rubric', async () => {
  const row = (right: number) => ({ id: 'fake', kind: 'claude', name: 'Fake', licence: '', runs_where: 'your Claude', rubric_version: JudgeRubric.VERSION, tested_right: right, tested_of: 30 })
  const passed = { saveJudge() {}, getJudgment: () => null, judgeRow: () => row(29), putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const rj = new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => passed })
  expect((await rj.run(db(), 'p', settings)).tested).toBe('passed')
  const failed = { saveJudge() {}, getJudgment: () => null, judgeRow: () => row(28), putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const rf = new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => failed })
  expect((await rf.run(db(), 'p', settings)).tested).toBe('failed')
  expect((await make({ TRACEMILL_JUDGE: '1' }).run(db(), 'p', settings)).tested).toBe('untested')
})

test('never judges from inside a judge call', async () => {
  const started: string[] = []
  const out = await new ReportJudge({ env: { TRACEMILL_JUDGE: '1' }, start: (c) => started.push(c) }).run(db(), 'p', settings)
  expect([started.length, out.judgeId]).toEqual([0, null])
})

test('agy is never used without consent', async () => {
  const chooser = new JudgeChooser({ agyAvailable: async () => true })
  expect((await chooser.choose(JudgeSettingsReader.from({ kind: 'agy' }))).judge).toBeNull()
  expect((await chooser.choose(JudgeSettingsReader.from({ kind: 'agy', sendConsent: 'agy' }))).judge?.kind).toBe('agy')
})

test('the outcome says whether the user was asked and what they answered', async () => {
  const of = async (raw: unknown) => (await new ReportJudge({ env: {}, openStore: store }).run(db(), 'p', JudgeSettingsReader.from(raw)))
  const never = await of(undefined)
  expect([never.judgeId, never.consent]).toEqual([null, 'not-asked'])
  const no = await of({ kind: 'off' })
  expect([no.judgeId, no.consent]).toEqual([null, 'no'])
  const yes = await new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: store }).run(db(), 'p', JudgeSettingsReader.from({ kind: 'claude' }))
  expect([yes.judgeId, yes.consent]).toEqual(['fake', 'yes'])
})

test('privacy gate: steps of another harness are held, never started, and the notice says how to check them later', async () => {
  const path = db()
  const d = new Database(path)
  d.run("UPDATE session SET harness = 'opencode' WHERE id = 'a'")
  d.close()
  const started: string[] = []
  const none = { saveJudge() {}, getJudgment: () => null, judgeRow: () => null, putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const rj = new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => none, start: (c) => started.push(c) })
  const out = await rj.run(path, 'p', settings)
  expect(out.held).toBe(8)
  expect(started).toEqual([])
  expect(out.notice).toContain('8 steps were not checked')
  expect(out.notice).toContain('tracemill config judge.allow claude --confirm-send-data, then: tracemill judge run p')
  // with the yes saved, the same steps are no longer held and the background run starts
  const yes = await rj.run(path, 'p', JudgeSettingsReader.from({ kind: 'claude', sendConsent: 'claude' }))
  expect([yes.held, started]).toEqual([0, ['p']])
})

test('reports the tokens the judge used and its test result, only on the current rubric', async () => {
  const row = (version: number) => ({ id: 'fake', kind: 'claude', name: 'Fake', licence: '', runs_where: 'your Claude', rubric_version: version, tested_right: 29, tested_of: 30 })
  const current = { saveJudge() {}, getJudgment: () => null, judgeRow: () => row(JudgeRubric.VERSION), tokensUsed: () => 1234, putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const now = await new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => current }).run(db(), 'p', settings)
  expect([now.tokensUsed, now.testedRight, now.testedOf, now.tested]).toEqual([1234, 29, 30, 'passed'])
  const older = { saveJudge() {}, getJudgment: () => null, judgeRow: () => row(JudgeRubric.VERSION - 1), tokensUsed: () => 1234, putJudgment() {}, recordTest() {}, open() {}, close() {} } as never
  const old = await new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: () => older }).run(db(), 'p', settings)
  expect([old.testedRight, old.testedOf, old.tested]).toEqual([null, null, 'untested'])
})
