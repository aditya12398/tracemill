import { afterEach, beforeEach, expect, test } from 'bun:test'
import { join } from 'node:path'

import { FileTaskMarkStore } from '../judge/file-task-mark-store'
import { SqliteJudgeStore } from '../judge/sqlite-judge-store'
import { taskInput } from '../judge/task-judge.fixture'
import type { TaskVerdict } from '../judge/task-judge-input'
import { TaskRubric } from '../judge/task-rubric'
import { NodeFileStore } from '../node-file-store'
import { MeasureDb } from '../score/measure-db.fixture'
import { SqliteMeasureSource } from '../score/sqlite-measure-source'
import { SuccessMeasure } from '../score/success-measure'
import { TaskSettlingSource } from './task-settling-source'

let m: MeasureDb
beforeEach(async () => {
  m = await MeasureDb.create()
  // T-1 and T-2 committed, T-3 corrected; T-4 and T-5 have nothing the logs can go by; T-6 is not real work
  for (const [task, outcome] of [['T-1', 'committed'], ['T-2', 'committed'], ['T-3', 'corrected'], ['T-4', 'none'], ['T-5', 'none']] as const) m.task({ session: 'a', task, outcome, finished: outcome === 'none' ? 0 : 1, steps: 5 })
  m.task({ session: 'a', task: 'T-6', outcome: 'none', finished: 0, steps: 1 })
  m.step({ id: 'c', session: 'a', task: 'T-1', ts: 1, event: 'commit' })
  m.db.run("UPDATE task SET prompt_head = 'fix <b> the  cart' WHERE id = 'a/T-2'")
})
afterEach(async () => { await m.close() })

const marks = () => new FileTaskMarkStore(new NodeFileStore(), join(m.dir, 'task-marks.json'))
const mark = (session: string, task: string, answer: TaskVerdict) => marks().set({ project: 'p', harness: '', input: taskInput({ sessionId: session, taskId: task }), mark: answer, marked_at: 1 })
function judged(answers: [string, TaskVerdict, string | null][], test?: [number, number], version = TaskRubric.VERSION): void {
  const s = new SqliteJudgeStore()
  s.open(m.path)
  s.saveJudge({ id: 'j', kind: 'claude', name: 'j', licence: '', runs_where: '', rubric_version: 3 })
  for (const [task_id, verdict, evidence_step_id] of answers) s.tasks!.put({ session_id: 'a', task_id, judge_id: 'j', rubric_version: TaskRubric.VERSION, verdict, evidence_step_id, reason: '', tokens: 1, step_count: 5 })
  if (test) s.tasks!.recordTest('j', version, test[0], test[1], 10)
  s.close()
}
async function read(judge: string | null = 'j') {
  const source = await TaskSettlingSource.open(m.path, marks(), judge)
  const db = new SqliteMeasureSource(m.path)
  const tasks = db.tasksInScope({ kind: 'project', id: 'demo' })
  const axis = new SuccessMeasure(source.settler).measure(tasks, db.context())
  db.close()
  return { settling: source.of(tasks), axis }
}

test('marks, logs and a passed judge: who decided each task, and what the judge says otherwise', async () => {
  await mark('a', 'T-1', 'not_done')
  await mark('b', 'T-9', 'done')
  await mark('b', 'T-8', 'unsure')
  judged([['T-1', 'done', 'e1'], ['T-2', 'not_done', 'e2'], ['T-3', 'not_done', 'e3'], ['T-4', 'done', 'e4'], ['T-5', 'unsure', null], ['T-6', 'done', 'e6']], [27, 30])
  const { settling, axis } = await read()
  expect(settling.by).toEqual({ 'a/T-1': 'mark', 'a/T-2': 'logs', 'a/T-3': 'logs', 'a/T-4': 'judge', 'a/T-5': 'open' })
  expect(settling.counts).toEqual({ mark: 1, logs: 2, judge: 1, open: 1 })
  expect(settling.disagreements).toEqual([
    { taskId: 'a/T-1', request: '', decidedBy: 'mark', decided: 'not_done', judge: 'done', evidenceStepId: 'e1' },
    { taskId: 'a/T-2', request: 'fix b the cart', decidedBy: 'logs', decided: 'done', judge: 'not_done', evidenceStepId: 'e2' },
  ])
  expect([settling.judged, settling.marked, settling.standing, settling.marksError]).toEqual([5, { sure: 2, needed: 30 }, 'passed', undefined])
  expect(settling.test).toMatchObject({ right: 27, of: 30 })
  expect([Math.round(settling.test!.low * 100), Math.round(settling.test!.high * 100)]).toEqual([74, 97])
  // the page and the score count the same tasks the same way
  expect(axis.settled).toEqual({ counts: settling.counts, disagreements: settling.disagreements.map((d) => d.taskId) })
  expect([axis.n, axis.raw]).toEqual([4, 0.5])
})

test('the pass mark: 27 of 30 counts, 26 of 30, 29 of 29 and another rubric do not', async () => {
  for (const [right, of, version, by] of [[27, 30, 0, 'judge'], [26, 30, 0, 'open'], [29, 29, 0, 'open'], [30, 30, 1, 'open']] as const) {
    judged([['T-4', 'done', 'e4']], [right, of], TaskRubric.VERSION + version)
    const { settling } = await read()
    expect([right, of, settling.by['a/T-4']]).toEqual([right, of, by])
    expect(settling.test === null).toBe(version === 1)
  }
})

test('with the judge off its old answers count for nothing', async () => {
  judged([['T-1', 'not_done', 'e1'], ['T-4', 'done', 'e4']], [30, 30])
  const { settling } = await read(null)
  expect([settling.counts.judge, settling.judged, settling.disagreements, settling.test, settling.standing]).toEqual([0, 0, [], null, 'untested'])
})

test('a marks file that cannot be read: nothing is settled, the reason is given, and Success is left out', async () => {
  judged([['T-4', 'done', 'e4']], [30, 30])
  await Bun.write(join(m.dir, 'task-marks.json'), '{')
  const { settling, axis } = await read()
  expect(settling.marksError).toContain('task-marks.json is not valid')
  expect(settling.counts).toEqual({ mark: 0, logs: 0, judge: 0, open: 5 })
  expect(settling.test).toMatchObject({ right: 30 })
  expect([axis.raw, axis.enough]).toEqual([null, false])
})
