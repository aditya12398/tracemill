import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { ConfigKeys } from '../../hooks/process/settings/config-keys'
import { StepFixture } from '../failure-modes/step-fixture'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { BackgroundJudge } from './background-judge'
import type { SpawnFn } from './claude-caller'
import { JudgeChooser } from './judge-chooser'
import { JudgeLock } from './judge-lock'
import { ReportJudge } from './report-judge'

let dir = ''
let db = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-consent-'))
  db = join(dir, 't.db')
  const store = new SqliteTrajectoryStore()
  store.open(db)
  store.upsertSteps([StepFixture.row({ id: 'a', case_name: 'app', tool: 'Bash' })])
  store.close()
  // recorded by Claude Code, so a yes for Claude covers it under the privacy gate
  const raw = new Database(db)
  const sid = (raw.query("SELECT session_id FROM step WHERE id = 'a'").get() as { session_id: string }).session_id
  raw.run("INSERT OR REPLACE INTO session (id, case_name, project, started, ended, branch, title, harness) VALUES (?, 'app', 'app', 1, 2, '', '', 'claude-code')", [sid])
  raw.close()
})
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

/** a chooser on a machine where claude and agy both exist, that counts every process it starts */
function machine() {
  const spawned: string[][] = []
  const spawn = ((argv: string[]) => { spawned.push(argv); throw new Error('no process may start') }) as unknown as SpawnFn
  return { spawned, chooser: new JudgeChooser({ spawn, claudeAvailable: async () => true, agyAvailable: async () => true }) }
}

const UNANSWERED: unknown[] = [undefined, null, {}, { budgetTokens: 5000 }, { kind: 'nonsense' }, { model: 'haiku' }, { kind: 'off' }, { kind: 'off', sendConsent: 'agy' }]

test('with no yes on file, no report build starts the judge and nothing is spawned', async () => {
  for (const raw of UNANSWERED) {
    const m = machine()
    const started: string[] = []
    const r = await new ReportJudge({ env: {}, chooser: m.chooser, start: (n) => started.push(n) }).run(db, 'app', JudgeSettingsReader.from(raw))
    expect(started).toEqual([])
    expect(m.spawned).toEqual([])
    expect(r.judgeId).toBeNull()
    expect(r.notice).toContain('The judge is off')
  }
})

test('with no yes on file, `judge run` judges nothing even when called directly', async () => {
  for (const raw of UNANSWERED) {
    const m = machine()
    const r = await new BackgroundJudge({ chooser: m.chooser, lock: new JudgeLock(join(dir, 'lock')) }).run(db, 'app', JudgeSettingsReader.from(raw))
    expect(r.ran).toBe(false)
    expect(m.spawned).toEqual([])
  }
})

test('a yes starts it', async () => {
  const started: string[] = []
  await new ReportJudge({ env: {}, chooser: machine().chooser, start: (n) => started.push(n) }).run(db, 'app', JudgeSettingsReader.from({ kind: 'claude' }))
  expect(started).toEqual(['app'])
})

test('the reason says how to turn it on, and differs for not asked and turned off', async () => {
  const none = await machine().chooser.choose(JudgeSettingsReader.from({}))
  const off = await machine().chooser.choose(JudgeSettingsReader.from({ kind: 'off' }))
  expect(none.reason).toContain('nobody has turned it on')
  expect(off.reason).toContain('you turned it off')
  for (const r of [none, off]) expect(r.reason).toContain('judge claude')
})

test('judge off is a setting and takes no values', () => {
  expect(ConfigKeys.plan('judge', ['off'], {}).sets).toEqual([{ path: ['judge', 'kind'], value: 'off' }])
  expect(() => ConfigKeys.plan('judge', ['off', 'x'], {})).toThrow('judge off takes no values')
  expect(() => ConfigKeys.plan('judge', ['off'], { model: 'x' })).toThrow('judge off takes no options')
})
