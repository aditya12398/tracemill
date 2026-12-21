import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FailureModeAssigner } from './failure-mode-assigner'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { StepRow } from '../trajectory/step-row'
import { StepFixture } from './step-fixture'

let dir = ''
let store: SqliteTrajectoryStore | null = null

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fm-'))
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 'trajectory.db'))
})

afterEach(async () => {
  store?.close()
  await rm(dir, { recursive: true, force: true })
})

const db = (): SqliteTrajectoryStore => store!
const bunFail = (session: string, over: Partial<StepRow> = {}) =>
  StepFixture.row({ session_id: session, tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'fail', ...over })

/** a loop of 4 failing test runs, a permission denial, and a syntax slip (edit, failed tsc, edit) */
function mixedSession(session: string): StepRow[] {
  return [
    bunFail(session), bunFail(session), bunFail(session), bunFail(session),
    StepFixture.row({ session_id: session, tool: 'Bash', cmd_head: 'git', outcome: 'fail', friction_kind: 'permission_denial' }),
    StepFixture.row({ session_id: session, tool: 'Edit', files: ['/p/a.ts'] }),
    StepFixture.row({ session_id: session, tool: 'Bash', cmd_head: 'tsc', outcome: 'fail' }),
    StepFixture.row({ session_id: session, tool: 'Edit', files: ['/p/a.ts'] }),
    StepFixture.row({ session_id: session, tool: 'Read', outcome: 'fail' }),
  ]
}

describe('FailureModeAssigner', () => {
  test('D-02: a session holding a loop, a denial and a syntax slip gets those modes; a failed Read stays unclassified', () => {
    const rows = mixedSession('s1')
    db().upsertSteps(rows)
    const report = new FailureModeAssigner(db()).assignSession('s1')
    expect(report.steps_seen).toBe(rows.length)
    expect(report.by_mode.loop).toBe(4)
    expect(report.by_mode.permission_denial).toBe(1)
    expect(report.by_mode.syntax_edit).toBe(1)
    expect(db().stepsByMode('loop', 10).length).toBe(4)
    expect(db().stepsByMode('permission_denial', 10).length).toBe(1)
    expect(db().stepsByMode('syntax_edit', 10).length).toBe(1)
    const read = db().stepsBySession('s1').find((r) => r.tool === 'Read')!
    expect(read.failure_mode_id).toBe('')
  })

  test('priority: a loop step that is also a tool error gets tool_error; the rest of the loop gets loop', () => {
    const rows = [
      bunFail('s1', { tokens_in: 20000 }), bunFail('s1', { tokens_in: 20000, friction_kind: 'tool_error' }),
      bunFail('s1', { tokens_in: 20000 }), bunFail('s1', { tokens_in: 20000 }),
    ]
    db().upsertSteps(rows)
    new FailureModeAssigner(db()).assignSession('s1')
    const byId = new Map(db().stepsBySession('s1').map((r) => [r.id, r.failure_mode_id]))
    expect(byId.get(rows[1].id)).toBe('tool_error')
    expect(byId.get(rows[0].id)).toBe('loop')
    expect(byId.get(rows[3].id)).toBe('loop')
  })

  test('idempotent: a second assignAll assigns nothing and a preset mode is kept', () => {
    const rows = mixedSession('s1')
    rows[0] = { ...rows[0], failure_mode_id: 'rework' }
    db().upsertSteps(rows)
    const assigner = new FailureModeAssigner(db())
    const first = assigner.assignAll(['s1'])
    const second = assigner.assignAll(['s1'])
    expect(second.assigned).toBe(0)
    expect(second.by_mode).toEqual({})
    expect(first.assigned).toBeGreaterThan(0)
    expect(db().stepsBySession('s1').find((r) => r.id === rows[0].id)!.failure_mode_id).toBe('rework')
  })

  test('fresh: a stale mark the rules no longer give is cleared, and the right mark is set', () => {
    const rows = mixedSession('s1')
    const stale = { ...StepFixture.row({ session_id: 's1' }), failure_mode_id: 'loop' }
    db().upsertSteps([...rows, stale])
    new FailureModeAssigner(db()).assignAll(['s1'], { fresh: true })
    const after = db().stepsBySession('s1')
    expect(after.find((r) => r.id === stale.id)!.failure_mode_id).toBe('')
    expect(after.some((r) => r.failure_mode_id === 'loop')).toBe(true)
  })

  test('assignAll sums the sessions; an unknown session gives zeros', () => {
    db().upsertSteps([...[1, 2, 3, 4].map(() => bunFail('s1')), ...[1, 2, 3].map(() => StepFixture.row({ session_id: 's2' }))])
    const report = new FailureModeAssigner(db()).assignAll(['s1', 's2', 'nope'])
    expect(report.sessions).toBe(3)
    expect(report.steps_seen).toBe(7)
    expect(report.assigned).toBe(4)
    expect(report.by_mode).toEqual({ loop: 4 })
  })

  test('a failing upsert rolls the session back: no partial assignment', () => {
    db().upsertSteps(mixedSession('s1'))
    class FailingStore extends SqliteTrajectoryStore {
      upsertSteps(rows: StepRow[]): void {
        super.upsertSteps(rows.slice(0, 1))
        throw new Error('disk full')
      }
    }
    const failing = new FailingStore()
    failing.open(join(dir, 'trajectory.db'))
    try {
      expect(() => new FailureModeAssigner(failing).assignSession('s1')).toThrow('disk full')
    } finally {
      failing.close()
    }
    expect(db().stepsBySession('s1').every((r) => r.failure_mode_id === '')).toBe(true)
  })

  test('100,000 rows in one session assign within 60 seconds', () => {
    const rows = Array.from({ length: 100000 }, (_, n) =>
      n % 1000 < 4 ? bunFail('big') : StepFixture.row({ session_id: 'big', tool: 'Read', files: [`/p/f${n % 50}.ts`] }))
    db().upsertSteps(rows)
    const started = performance.now()
    const report = new FailureModeAssigner(db()).assignSession('big')
    const elapsed = performance.now() - started
    console.log(`100k rows assigned in ${Math.round(elapsed)} ms`)
    expect(report.steps_seen).toBe(100000)
    expect(elapsed).toBeLessThan(60000)
  }, 120000)

  test('hostile command text and a long tool name are stored and assigned without error', () => {
    const longTool = 'x'.repeat(1024)
    const rows = [
      bunFail('s1', { cmd_sub: "'); DROP TABLE step;--" }),
      StepFixture.row({ session_id: 's1', tool: longTool, files: ['/p/new\nline.ts'] }),
    ]
    db().upsertSteps(rows)
    expect(() => new FailureModeAssigner(db()).assignSession('s1')).not.toThrow()
    expect(db().countSteps()).toBe(2)
  })
})
