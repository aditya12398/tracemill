import { Database } from 'bun:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'bun:test'

import { JudgeRubric } from './judge-rubric'
import { ProjectJudgeJobs } from './project-judge-jobs'

let dir: string
let path: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tm-jobs-'))
  path = join(dir, 't.db')
  const d = new Database(path)
  d.run('CREATE TABLE step (id, case_name, session_id, task_id, ts, stage, tool, cmd_head, cmd_sub, outcome, failure_mode_id, friction_kind)')
  d.run('CREATE TABLE step_file (step_id, path)')
  d.run('CREATE TABLE task (session_id, task_id, type_tag, step_count, failed_steps, prompt_head)')
  d.run("INSERT INTO task VALUES ('s1', 'T1', 'build', 2, 1, 'fix the parser')")
  const ins = d.query('INSERT INTO step VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  ins.run('flagged', 'demo', 's1', 'T1', 2, 'build', 'Bash', 'bun', 'test', 'fail', 'repeat-loop', 'tool_error')
  ins.run('plain', 'demo', 's1', 'T1', 1, 'build', 'Bash', 'bun', 'test', 'fail', '', '')
  d.run("INSERT INTO step_file VALUES ('flagged', 'src/a.ts')")
  d.run("INSERT INTO step_file VALUES ('plain', 'src/a.ts')")
  d.close()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

test('a flagged step and its unflagged twin give the same prompt, which never says flagged', () => {
  const jobs = new ProjectJudgeJobs(path).jobs('demo')
  expect(jobs).toHaveLength(2)
  const byId = new Map(jobs.map((j) => [j.step.id, j]))
  const a = byId.get('flagged')!
  const b = byId.get('plain')!
  expect(JudgeRubric.prompt(a.step, a.goal)).toBe(JudgeRubric.prompt(b.step, b.goal))
  expect(JudgeRubric.prompt(a.step, a.goal)).not.toContain('flagged')
  expect(a.step.context).toEqual({ taskType: 'build', stepsInTask: 2, failedInTask: 1 })
})
