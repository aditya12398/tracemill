import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { JudgeChooser } from './judge-chooser'
import type { JudgeAdapter } from './judge-adapter'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { ReportJudge } from './report-judge'

function db(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'tm-rj-')), 't.db')
  const d = new Database(path)
  d.run('CREATE TABLE task (session_id, task_id, prompt_head)')
  d.run('CREATE TABLE step (id, case_name, session_id, task_id, ts, stage, tool, cmd_head, cmd_sub, outcome)')
  d.run('CREATE TABLE step_file (step_id, path)')
  for (let i = 0; i < 8; i++) d.run(`INSERT INTO step VALUES ('s${i}','p','a','1',${i},'Edit','Edit','','','ok')`)
  d.run("INSERT INTO step VALUES ('x','other','b','1',9,'Edit','Edit','','','ok')")
  d.close()
  return path
}

const calls: string[] = []
const judge: JudgeAdapter = {
  id: 'fake', kind: 'claude', name: 'Fake', licence: '', runsWhere: 'your Claude',
  judge: async (step) => { calls.push(step.id); return { verdict: 'yes', reason: '', tokens: 10 } },
}
const store = () => ({ saveJudge() {}, getJudgment: () => null, putJudgment() {}, recordTest() {}, open() {}, close() {} }) as never
const settings = JudgeSettingsReader.from(undefined)
const make = (env: Record<string, string> = {}) =>
  new ReportJudge({ env, chooser: { choose: async () => ({ judge, reason: 'default', offer: null }) }, openStore: store })

test('takes the newest 8 steps of each task of this project only', () => {
  expect(new ProjectJudgeJobs(db()).jobs('p').map((j) => j.step.id)).toEqual(['s7', 's6', 's5', 's4', 's3', 's2', 's1', 's0'])
})

test('judges the jobs and reports who judged', async () => {
  calls.length = 0
  const out = await make().run(db(), 'p', settings)
  expect([calls.length, out.judgeId, out.tokensUsed, out.notice]).toEqual([8, 'fake', 80, null])
})

test('never judges from inside a judge call', async () => {
  calls.length = 0
  const out = await make({ TRACEMILL_JUDGE: '1' }).run(db(), 'p', settings)
  expect([calls.length, out.judgeId]).toEqual([0, null])
})

test('agy is never used without consent', async () => {
  const chooser = new JudgeChooser({ agyAvailable: async () => true })
  expect((await chooser.choose(JudgeSettingsReader.from({ kind: 'agy' }))).judge).toBeNull()
  expect((await chooser.choose(JudgeSettingsReader.from({ kind: 'agy', sendConsent: 'agy' }))).judge?.kind).toBe('agy')
})
