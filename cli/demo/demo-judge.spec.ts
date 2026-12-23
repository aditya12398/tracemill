import { Database } from 'bun:sqlite'
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { FailureModeAssigner } from '../failure-modes/failure-mode-assigner'
import { NodeFileStore } from '../node-file-store'
import { JudgeGate } from '../judge/judge-gate'
import { ProjectJudgeJobs } from '../judge/project-judge-jobs'
import { JsonlIngestor } from '../trajectory/jsonl-ingestor'
import { SessionTaskIndexer } from '../trajectory/session-task-indexer'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { DemoData } from './demo-data'
import { DemoJudge } from './demo-judge'

const root = mkdtempSync(join(tmpdir(), 'tm-demo-judge-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** builds the demo trajectory database the same way demo-command.ts does */
async function buildDb(name: string): Promise<string> {
  const demo = DemoData.build()
  const dir = join(root, name)
  const eventsRoot = join(dir, 'events')
  const dbPath = join(dir, 'trajectories.db')
  const nodeFiles = new NodeFileStore()
  const bySession = new Map<string, typeof demo.events>()
  for (const e of demo.events) {
    const list = bySession.get(e.session_id)
    if (list) list.push(e)
    else bySession.set(e.session_id, [e])
  }
  for (const [sessionId, evs] of bySession) {
    await nodeFiles.write(join(eventsRoot, demo.caseName, `${sessionId}.jsonl`), evs.map((e) => JSON.stringify(e)).join('\n') + '\n')
  }
  const store = new SqliteTrajectoryStore()
  store.open(dbPath)
  try {
    const indexer = new SessionTaskIndexer(nodeFiles, store, eventsRoot, demo.config)
    await new JsonlIngestor(nodeFiles, store, eventsRoot, indexer).ingestAll()
    new FailureModeAssigner(store, demo.config).assignAll([...bySession.keys()])
  } finally {
    store.close()
  }
  return dbPath
}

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
  test('the report reads a passed, consented, made-up AI check with no held steps', async () => {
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

  test('two fresh databases get the same answers', async () => {
    const first = await buildDb('d1')
    const second = await buildDb('d2')
    await DemoJudge.run(first, CASE)
    await DemoJudge.run(second, CASE)
    expect(judgments(second)).toEqual(judgments(first))
  })
})
