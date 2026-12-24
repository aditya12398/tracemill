import { afterEach, beforeEach, expect, test } from 'bun:test'
import { join } from 'node:path'

import { NodeFileStore } from '../node-file-store'
import { MeasureDb } from '../score/measure-db.fixture'
import { FileTaskMarkStore } from './file-task-mark-store'
import { SqliteJudgeStore } from './sqlite-judge-store'
import { SqliteTaskVerdictSource } from './sqlite-task-verdict-source'
import { taskInput } from './task-judge.fixture'
import type { TaskVerdict } from './task-judge-input'
import { TaskRubric } from './task-rubric'

let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

const marks = () => new FileTaskMarkStore(new NodeFileStore(), join(m.dir, 'task-marks.json'))
const mark = (session: string, task: string, answer: TaskVerdict) => marks().set({ project: 'p', harness: '', input: taskInput({ sessionId: session, taskId: task }), mark: answer, marked_at: 1 })
function judged(id: string, answers: [string, string, TaskVerdict, string | null][], test?: [number, number], version = TaskRubric.VERSION): void {
  const s = new SqliteJudgeStore()
  s.open(m.path)
  s.saveJudge({ id, kind: 'claude', name: id, licence: '', runs_where: '', rubric_version: 3 })
  for (const [session_id, task_id, verdict, evidence_step_id] of answers) s.tasks!.put({ session_id, task_id, judge_id: id, rubric_version: version, verdict, evidence_step_id, reason: '', tokens: 1 })
  if (test) s.tasks!.recordTest(id, version, test[0], test[1])
  s.close()
}
async function read(judge: string | null, ids: string[]) {
  const source = await SqliteTaskVerdictSource.open(m.path, marks(), judge)
  return ids.map((id) => source.verdictFor(id))
}
const NONE = { mark: null, judge: null, judgeStanding: 'untested', evidenceStepId: null } as const

test('the mark and the judge are given side by side, with how far the judge may be trusted', async () => {
  judged('j', [['a', 'T-1', 'done', 'e1'], ['a', 'T-2', 'not_done', 'e2'], ['a', 'T-3', 'unsure', null]], [27, 30])
  await mark('a', 'T-1', 'not_done')
  await mark('b', 'T-1', 'unsure')
  expect(await read('j', ['a/T-1', 'a/T-2', 'a/T-3', 'b/T-1', 'b/T-9'])).toEqual([
    { mark: 'not_done', judge: 'done', judgeStanding: 'passed', evidenceStepId: 'e1' },
    { mark: null, judge: 'not_done', judgeStanding: 'passed', evidenceStepId: 'e2' },
    { mark: null, judge: 'unsure', judgeStanding: 'passed', evidenceStepId: null },
    { mark: 'unsure', judge: null, judgeStanding: 'passed', evidenceStepId: null },
    { ...NONE, judgeStanding: 'passed' },
  ])
})

test('an answer older than the last thing done in its task no longer counts, and the judge is asked again', async () => {
  judged('j', [['a', 'T-1', 'done', 'e1'], ['a', 'T-2', 'done', 'e2']], [27, 30])
  const answered = () => {
    const s = new SqliteJudgeStore()
    s.open(m.path)
    try { return ['T-1', 'T-2'].map((taskId) => s.tasks!.get({ sessionId: 'a', taskId }, 'j', TaskRubric.VERSION) !== null) } finally { s.close() }
  }
  const at = Date.now()
  m.db.run(
    `INSERT INTO task (id, session_id, task_id, case_name, started, ended, prompt_head, type_tag, type_reason, mode, outcome, finished, steps_to_finish, step_count, failed_steps, commit_count, edit_count, corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write, wall_ms, active_ms)
     VALUES ('a/T-1', 'a', 'T-1', 'p', 1, ?, '', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), ('a/T-2', 'a', 'T-2', 'p', 1, ?, '', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)`,
    [at + 60_000, at - 60_000],
  )
  expect(await read('j', ['a/T-1', 'a/T-2'])).toEqual([{ ...NONE, judgeStanding: 'passed' }, { mark: null, judge: 'done', judgeStanding: 'passed', evidenceStepId: 'e2' }])
  expect(answered()).toEqual([false, true])
})

test('an untested or failed judge is given as such, never as passed', async () => {
  judged('u', [['a', 'T-1', 'done', 'e1']])
  judged('f', [['a', 'T-1', 'done', 'e1']], [26, 30])
  expect((await read('u', ['a/T-1']))[0]).toMatchObject({ judge: 'done', judgeStanding: 'untested' })
  expect((await read('f', ['a/T-1']))[0]).toMatchObject({ judge: 'done', judgeStanding: 'failed' })
})

test('only the chosen judge and the current rubric count', async () => {
  judged('other', [['a', 'T-1', 'done', 'e1']], [30, 30])
  judged('j', [['a', 'T-1', 'done', 'e1']], [30, 30], TaskRubric.VERSION + 1)
  expect(await read('j', ['a/T-1'])).toEqual([NONE])
  await mark('a', 'T-1', 'done')
  // with the check off, the user's own marks still count
  expect(await read(null, ['a/T-1'])).toEqual([{ ...NONE, mark: 'done' }])
})

test('a database from before version 11 gives the marks and no judge; it is not changed', async () => {
  judged('j', [], [30, 30])
  await mark('a', 'T-1', 'done')
  m.db.run('DROP TABLE task_judgment')
  m.db.run('PRAGMA user_version = 10')
  expect(await read('j', ['a/T-1'])).toEqual([{ ...NONE, mark: 'done' }])
  expect(m.db.query('PRAGMA user_version').get()).toEqual({ user_version: 10 })
})

test('a marks file that is not right is an error, not an empty list', async () => {
  await Bun.write(join(m.dir, 'task-marks.json'), '{')
  await expect(SqliteTaskVerdictSource.open(m.path, marks(), 'j')).rejects.toThrow('task-marks.json is not valid')
})
