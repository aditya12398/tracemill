import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { BackgroundJudge } from './background-judge'
import type { JudgeAdapter } from './judge-adapter'
import { JudgeLock } from './judge-lock'

function db(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'tm-bj-')), 't.db')
  const d = new Database(path)
  d.run('CREATE TABLE task (session_id, task_id, prompt_head, type_tag, step_count, failed_steps)')
  d.run('CREATE TABLE step (id, case_name, session_id, task_id, ts, stage, tool, cmd_head, cmd_sub, outcome, failure_mode_id, friction_kind)')
  d.run('CREATE TABLE step_file (step_id, path)')
  // the privacy gate reads which harness recorded each session
  d.run('CREATE TABLE session (id, harness)')
  d.run("INSERT INTO session VALUES ('a', 'claude-code')")
  for (let i = 0; i < 4; i++) d.run(`INSERT INTO step VALUES ('s${i}','p','a','1',${i},'Edit','Edit','','','ok','','')`)
  d.close()
  return path
}
const seen: string[] = []
const judge: JudgeAdapter = { id: 'f', kind: 'claude', name: 'F', licence: '', runsWhere: 'your Claude', judge: async (s) => { seen.push(s.id); return { verdict: 'yes', reason: '', tokens: 5 } } }
const store = () => ({ saveJudge() {}, getJudgment: () => null, putJudgment() {}, recordTest() {}, open() {}, close() {} }) as never
const lockFile = () => join(mkdtempSync(join(tmpdir(), 'tm-bjl-')), 'x.lock')

test('judges every step with no time limit and frees the lock', async () => {
  seen.length = 0
  const lock = new JudgeLock(lockFile())
  const r = await new BackgroundJudge({ lock, chooser: { choose: async () => ({ judge, reason: '', offer: null }) }, openStore: store }).run(db(), 'p', JudgeSettingsReader.from({ kind: 'claude' }))
  expect([r.ran, seen.length, lock.held()]).toEqual([true, 4, false])
})

test('a second run while one holds the lock does nothing', async () => {
  seen.length = 0
  const path = lockFile()
  new JudgeLock(path).acquire()
  const r = await new BackgroundJudge({ lock: new JudgeLock(path), chooser: { choose: async () => ({ judge, reason: '', offer: null }) }, openStore: store }).run(db(), 'p', JudgeSettingsReader.from(undefined))
  expect([r.ran, seen.length]).toEqual([false, 0])
})
