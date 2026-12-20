import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { SessionRow } from './session-row'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'
import type { TaskRow } from './task-row'

let dir = ''
let store: SqliteTrajectoryStore
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-hist-'))
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
})
afterEach(async () => { store.close(); await rm(dir, { recursive: true, force: true }) })

function session(id: string, project: string): SessionRow {
  return { id, case_name: project, project, started: 1, ended: 2, branch: '', title: '' }
}
function row(sessionId: string, n: number, over: Partial<TaskRow> = {}): TaskRow {
  return {
    id: `${sessionId}/T-${n}`, session_id: sessionId, task_id: `T-${n}`, case_name: sessionId === 'sa' ? 'A' : 'B',
    prompt_head: 'p', started: 100 * n, ended: 100 * n + 50, type_tag: 'feature', type_reason: 'r', mode: 'Build features',
    outcome: 'committed', finished: true, steps_to_finish: 3, step_count: 4, failed_steps: 0, commit_count: 1, edit_count: 2,
    corrections: 0, loops: 0, rework: 0, tokens_in: 1, tokens_out: 2, cache_read: 3, cache_write: 4, wall_ms: 50, active_ms: 10,
    ...over,
  }
}

function seed(): void {
  store.replaceSessionTasks(session('sa', 'A'), [
    row('sa', 3, { type_tag: 'bugfix', mode: 'Fix bugs' }), row('sa', 1), row('sa', 2, { finished: false, steps_to_finish: -1 }),
  ])
  store.replaceSessionTasks(session('sb', 'B'), [
    row('sb', 4, { type_tag: 'ops', mode: 'Set up and ops' }), row('sb', 5, { finished: false }), row('sb', 6),
  ])
}

test('finishedTasks returns the finished ones with project, ordered by start', () => {
  seed()
  const out = store.finishedTasks()
  expect(out.map((t) => t.id)).toEqual(['sa/T-1', 'sa/T-3', 'sb/T-4', 'sb/T-6'])
  expect(out.map((t) => t.project)).toEqual(['A', 'A', 'B', 'B'])
  expect('finished' in out[0]!).toBe(false)
  expect('prompt_head' in out[0]!).toBe(false)
})

test('filters narrow the list and countFinished agrees', () => {
  seed()
  expect(store.finishedTasks({ mode: 'Fix bugs' }).map((t) => t.id)).toEqual(['sa/T-3'])
  expect(store.finishedTasks({ typeTag: 'ops' }).map((t) => t.id)).toEqual(['sb/T-4'])
  expect(store.finishedTasks({ sinceTs: 400 }).map((t) => t.id)).toEqual(['sb/T-4', 'sb/T-6'])
  expect(store.finishedTasks({ caseName: 'A' }).length).toBe(2)
  for (const f of [{}, { mode: 'Fix bugs' as const }, { typeTag: 'ops' }, { sinceTs: 400 }, { caseName: 'A' }]) {
    expect(store.countFinished(f)).toBe(store.finishedTasks(f).length)
  }
  expect(store.countFinished()).toBe(4)
})

test('an empty database gives [] and 0', () => {
  expect(store.finishedTasks()).toEqual([])
  expect(store.countFinished()).toBe(0)
  expect(store.countTasks()).toBe(0)
})

test('replaceSessionTasks replaces, sessionRow and tasksOfSession read back', () => {
  seed()
  store.replaceSessionTasks(session('sa', 'A'), [row('sa', 1)])
  expect(store.countTasks()).toBe(4)
  expect(store.tasksOfSession('sa').map((t) => t.id)).toEqual(['sa/T-1'])
  expect(store.sessionRow('sa')?.project).toBe('A')
  expect(store.sessionRow('zz')).toBeNull()
  expect(store.tasksOfSession('sa')[0]!.finished).toBe(true)
})

test('unindexedSessions lists sessions with steps but no session row', () => {
  store.upsertSteps([{
    id: 'x', case_name: 'c', session_id: 'sx', task_id: 'T-1', ts: 1, stage: '', event_type: 'tool_call', tool: '', cmd_head: '', cmd_sub: '',
    outcome: 'ok', tokens_in: 0, tokens_out: 0, cache_read: 0, cache_write: 0, duration_ms: 0, actor_kind: 'main', agent_type: '', model: '',
    friction_kind: '', failure_mode_id: '', commit_sha: '', src_file: 'f', src_offset: 0, files: [],
  }])
  expect(store.unindexedSessions()).toEqual([{ case_name: 'c', session_id: 'sx' }])
  store.replaceSessionTasks(session('sx', 'c'), [])
  expect(store.unindexedSessions()).toEqual([])
})

test('a readonly store reads but replaceSessionTasks throws', () => {
  seed()
  store.close()
  const ro = new SqliteTrajectoryStore()
  ro.open(join(dir, 't.db'), { readonly: true })
  try {
    expect(ro.countFinished()).toBe(4)
    expect(() => ro.replaceSessionTasks(session('sa', 'A'), [])).toThrow()
  } finally { ro.close() }
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
})
