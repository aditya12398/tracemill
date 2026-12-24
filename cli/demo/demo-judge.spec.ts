import { Database } from 'bun:sqlite'
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { JudgeGate } from '../judge/judge-gate'
import { ProjectJudgeJobs } from '../judge/project-judge-jobs'
import { TaskSettlingSource } from '../report/task-settling-source'
import { taskIdOf } from '../judge/task-mark'
import { DemoData } from './demo-data'
import { DemoHistory } from './demo-history'
import { DemoMarks } from './demo-marks'
import { DemoDatabase } from './demo-database'
import { DemoJudge } from './demo-judge'

const root = mkdtempSync(join(tmpdir(), 'tm-demo-judge-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const buildDb = (name: string): Promise<string> => DemoDatabase.build(join(root, name), DemoData.build())

const CASE = 'demo-shop'
const settings = JudgeSettingsReader.from({ kind: 'claude' })

function judgments(dbPath: string): { step_id: string; verdict: string; reason: string; tokens: number }[] {
  const db = new Database(dbPath, { readonly: true })
  try {
    return db.query('SELECT step_id, verdict, reason, tokens FROM judgment ORDER BY step_id').all() as never
  } finally {
    db.close()
  }
}

describe('demo judge', () => {
  test('the report reads a passed, consented, made-up judge with no held steps', async () => {
    const out = await DemoJudge.run(await buildDb('a'), CASE)
    expect([out.judgeId, out.kind, out.tested, out.consent, out.notice]).toEqual(['demo-judge', 'claude', 'passed', 'yes', DemoJudge.NOTICE])
    expect(out.held ?? 0).toBe(0)
  })

  test('every step the gate would send has an answer', async () => {
    const dbPath = await buildDb('b')
    const out = await DemoJudge.run(dbPath, CASE)
    const sent = JudgeGate.split(new ProjectJudgeJobs(dbPath).jobs(CASE), settings).send.length
    expect(out.answers.yes + out.answers.no + out.answers.unsure).toBe(sent)
    expect(judgments(dbPath).length).toBe(sent)
  })

  test('the answers are mostly yes, with some no and a few unsure', async () => {
    const out = await DemoJudge.run(await buildDb('c'), CASE)
    const total = out.answers.yes + out.answers.no + out.answers.unsure
    expect(out.answers.yes / total).toBeGreaterThan(0.8)
    expect(out.answers.no).toBeGreaterThanOrEqual(1)
    expect(out.answers.unsure).toBeGreaterThanOrEqual(1)
    expect(out.answers.unsure / total).toBeLessThan(0.15)
  })

  test('30 made-up marks on real demo tasks, and a test counted from the made-up answers that passes', async () => {
    const dbPath = await DemoDatabase.build(join(root, 'marks'), DemoHistory.build())
    await DemoJudge.run(dbPath, CASE)
    const marks = await new DemoMarks(dbPath, CASE).load()
    expect(marks.length).toBe(30)
    expect(new Set(marks.map((m) => m.mark))).toEqual(new Set(['done', 'not_done']))
    const source = await TaskSettlingSource.open(dbPath, { load: async () => marks }, 'demo-judge')
    const agree = marks.filter((m) => source.verdict(taskIdOf(m.input)) === m.mark).length
    const { test: tested, standing } = source.of([])
    expect([tested?.right, tested?.of, standing]).toEqual([agree, 30, 'passed'])
    // the answers are mostly right, with something to disagree about
    expect(agree).toBeGreaterThanOrEqual(27)
    expect(agree).toBeLessThan(30)
  })

  test('two fresh databases get the same answers', async () => {
    const first = await buildDb('d1')
    const second = await buildDb('d2')
    await DemoJudge.run(first, CASE)
    await DemoJudge.run(second, CASE)
    expect(judgments(second)).toEqual(judgments(first))
  })
})
