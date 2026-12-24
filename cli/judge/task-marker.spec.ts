import { afterEach, beforeEach, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { MeasureDb } from '../score/measure-db.fixture'
import { FileTaskMarkStore } from './file-task-mark-store'
import { SqliteTaskCandidateSource } from './sqlite-task-candidate-source'
import { taskInput } from './task-judge.fixture'
import type { TaskCandidate, TaskCandidateSource } from './task-candidate-source'
import { TaskMarker } from './task-marker'

let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

const cand = (i: number): TaskCandidate => ({ project: 'p', harness: 'claude-code', input: taskInput({ taskId: `T-${i}` }) })
const listed = (n: number): TaskCandidateSource => {
  const all = Array.from({ length: n }, (_, i) => cand(i))
  return {
    candidates: (exclude, count) => all.filter((c) => !exclude.has(`${c.input.sessionId}/${c.input.taskId}`)).slice(0, count),
    find: (id) => all.find((c) => `${c.input.sessionId}/${c.input.taskId}` === id) ?? null,
  }
}
function world(answers: (string | null)[], source: TaskCandidateSource) {
  const out: string[] = []
  const store = new FileTaskMarkStore(new MemoryFileStore(), '/p/task-marks.json')
  const queue = [...answers]
  return { out, store, queue, marker: new TaskMarker(store, source, { out: (s) => out.push(s), readLine: async () => queue.shift() ?? null, now: () => 42 }) }
}

test('done, not done, unsure and skip; each answer is saved at once', async () => {
  const w = world(['d', 'n', 'u', 's', 'D', 'q'], listed(10))
  await w.marker.run()
  expect((await w.store.load()).map((x) => [x.input.taskId, x.mark, x.marked_at])).toEqual([['T-0', 'done', 42], ['T-1', 'not_done', 42], ['T-2', 'unsure', 42], ['T-4', 'done', 42]])
  const text = w.out.join('\n')
  expect(text).toContain('request: fix the parser')
  expect(text).toContain('2. Bash bun test | files: none | result: fail')
  expect(text).toContain('last test run: passed | commit made: yes')
  // unsure marks do not count toward the 30
  expect(text).toContain('3 of 30')
})

test('30 sure marks are enough and it says what is next; more can be added', async () => {
  const source = listed(45)
  const w = world([...Array(5).fill('u'), ...Array(24).fill('d'), ...Array(6).fill('n'), 'n', 'q'], source)
  await w.marker.run()
  expect((await w.store.load()).length).toBe(35)
  expect(w.out.join('\n')).toContain('judge test --tasks')
  expect(w.queue.length).toBe(2)
  await w.marker.run()
  expect((await w.store.load()).length).toBe(36)
})

test('30 sure marks with too few of one answer are not enough for a test, and it says so', async () => {
  const w = world([...Array(25).fill('d'), ...Array(5).fill('n')], listed(45))
  await w.marker.run()
  expect(w.out.at(-1)).toContain('Only 5 have the rarer answer; the test needs at least 6 done and 6 not done.')
  expect(w.out.join('\n')).not.toContain('judge test --tasks')
})

test('three wrong answers or the end of input stop it', async () => {
  for (const stop of [['x', 'yes', ''], [null]]) {
    const w = world(['d', ...stop] as (string | null)[], listed(5))
    await w.marker.run()
    expect((await w.store.load()).length).toBe(1)
  }
})

test('one task by its id: the mark is changed, not added', async () => {
  const w = world(['d', 'q', 'n'], listed(3))
  await w.marker.run()
  expect(await w.marker.one('s/T-0')).toBe(true)
  expect((await w.store.load()).map((x) => [x.input.taskId, x.mark])).toEqual([['T-0', 'not_done']])
  expect(w.out.join('\n')).toContain('marked before: done')
  expect(await w.marker.one('s/none')).toBe(false)
})

function seed(session: string, task: string, outcome: string, over: { project?: string; finished?: number } = {}): void {
  m.task({ session, task, outcome, project: over.project, finished: over.finished ?? 1, steps: 5 })
  m.db.query("UPDATE task SET prompt_head = 'do it' WHERE id = ?").run(`${session}/${task}`)
  m.step({ id: `${session}:${task}`, session, task, ts: 1000 })
}

test('the pick mixes finished, failing and undecided tasks and spreads over sessions', () => {
  for (let i = 0; i < 40; i++) seed('big', `T-${i}`, 'committed')
  for (let i = 0; i < 4; i++) { seed(`f${i}`, 'T-1', i % 2 ? 'failing' : 'corrected', { finished: 0 }); seed(`u${i}`, 'T-1', 'none', { finished: 0 }); seed(`c${i}`, 'T-1', 'passed') }
  const outcomeOf = (id: string) => (m.db.query('SELECT outcome FROM task WHERE id = ?').get(id) as { outcome: string }).outcome
  const got = new SqliteTaskCandidateSource(m.path).candidates(new Set(), 9).map((c) => `${c.input.sessionId}/${c.input.taskId}`)
  const kinds = got.map((id) => ({ committed: 'ok', passed: 'ok', failing: 'bad', corrected: 'bad', none: 'open' })[outcomeOf(id)]!)
  expect([kinds.filter((k) => k === 'ok').length, kinds.filter((k) => k === 'bad').length, kinds.filter((k) => k === 'open').length]).toEqual([3, 3, 3])
  expect(got.filter((id) => id.startsWith('big/')).length).toBeLessThanOrEqual(1)
  // sessions already marked wait their turn, and everything can be reached in the end
  const seen = new Set<string>()
  for (;;) {
    const next = new SqliteTaskCandidateSource(m.path).candidates(seen, 10)
    if (next.length === 0) break
    for (const c of next) seen.add(`${c.input.sessionId}/${c.input.taskId}`)
  }
  expect(seen.size).toBe(52)
})

test('the pick says nothing of what the logs concluded; no database is a plain message', () => {
  seed('a', 'T-1', 'failing', { finished: 0 })
  const [c] = new SqliteTaskCandidateSource(m.path).candidates(new Set(), 5)
  expect(JSON.stringify(c)).not.toContain('failing')
  expect(new SqliteTaskCandidateSource(m.path).find('a/T-1')?.project).toBe('demo')
  expect(new SqliteTaskCandidateSource(m.path).find('a/T-9')).toBeNull()
  expect(() => new SqliteTaskCandidateSource(`${m.dir}/none.db`).candidates(new Set(), 1)).toThrow('no trajectory database yet')
})
