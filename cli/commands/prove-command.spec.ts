import { beforeEach, expect, test } from 'bun:test'

import { EventLine } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { GuardFile } from '../../hooks/process/guard/guard-file'
import type { RunRecord } from '../harness/run-record'
import { LabPlanReader } from '../lab/lab-plan-reader'
import { LabSchedule } from '../lab/lab-schedule'
import { call } from '../mining/mining-test-data'
import type { CliEnv } from './cli-env'
import { GuardsCommand } from './guards-command'
import { ProveCommand } from './prove-command'
import { UndoCommand } from './undo-command'

const ID = 'read-before-edit'
const PLAN = '/lab/base.json'
const READY = '/lab/base-read-before-edit.json'
let files: MemoryFileStore
let out: string[]
let err: string[]

beforeEach(async () => {
  files = new MemoryFileStore()
  out = []
  err = []
  // edits without a read that fail: the guard is offered
  for (let i = 0; i < 12; i++) {
    const e = call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error', tokens: 5 })
    await files.write(`/events/demo/s${i}.jsonl`, `${EventLine.serialize({ ...e, id: `s${i}:0`, session_id: `s${i}`, task_id: 'task', case: 'demo', ts: i })}\n`)
  }
  await files.write(PLAN, JSON.stringify(base()))
})

const base = (tasks = 20, over: object = {}): object => ({
  v: 1, name: 'base', seed: 1, repeats: 1, timeoutMs: 60000, checkTimeoutMs: 30000,
  tasks: Array.from({ length: tasks }, (_, i) => ({ id: `t${i}`, set: 'check', dir: `t${i}`, prompt: 'fix', check: ['true'], protect: [] })),
  harnesses: [{ id: 'now', model: 'm', command: ['agent', '{prompt}'], env: {} }], ...over,
})
const env = (): CliEnv => ({ pipelineDir: '/p', eventsRoot: '/events', out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => 9 })
const prove = (...a: string[]): Promise<number> => ProveCommand.run(a, env())
const guards = (...a: string[]): Promise<number> => GuardsCommand.run(['demo', ...a], env())

/** a finished run for every job: the current setup passes the tasks in `old`, the one with the guard those in `now` */
async function finish(old: (n: number) => boolean, now: (n: number) => boolean, skip = 0, path = READY): Promise<void> {
  const plan = LabPlanReader.read((await files.read(path))!, '/lab')
  const runs = LabSchedule.jobs(plan).slice(skip).map((j): RunRecord => {
    const n = Number(j.task.id.slice(1))
    return { v: 1, id: j.id, at: 1, harnessId: j.harness.id, model: 'm', taskId: j.task.id, set: j.task.set, repeat: 1, passed: j.harness.guard === undefined ? old(n) : now(n), tokens: 1, durationMs: 1, mistakes: [], codeSteps: 0, modelSteps: 0 }
  })
  await files.write(`/lab/${plan.name}.runs.jsonl`, runs.map((r) => `${JSON.stringify(r)}\n`).join(''))
}

test('a plan with your current setup becomes a plan with and without the guard, next to it', async () => {
  expect(await prove('demo', ID, '--plan', PLAN)).toBe(0)
  const plan = LabPlanReader.read((await files.read(READY))!, '/lab')
  expect(plan.name).toBe('base-read-before-edit')
  expect(plan.harnesses.map((h) => [h.id, h.guard?.id])).toEqual([['now', undefined], ['now+read-before-edit', ID]])
  expect(plan.harnesses[1]!.command).toEqual(plan.harnesses[0]!.command)
  expect(out.join('\n')).toContain(`lab run ${READY}`)
  expect(await files.read('/p/proofs/demo.jsonl')).toBeNull()
})

test('it never writes over a plan that is already there', async () => {
  await files.write(READY, 'mine')
  expect(await prove('demo', ID, '--plan', PLAN)).toBe(1)
  expect(await files.read(READY)).toBe('mine')
})

test('enough tasks won: proven, and switching it on makes it enforced', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  out = []
  expect(await prove('demo', ID, '--plan', READY)).toBe(0)
  expect(out.join('\n')).toContain('Proven')
  expect(out.join('\n')).toContain('9 tasks passed only with it, 0 only without it')
  expect(await guards('--on', ID)).toBe(0)
  out = []
  await guards()
  expect(out.join('\n')).toContain('Proof: proven in a test.')
  await UndoCommand.run([ID], env())
  expect((await files.read('/p/proofs/demo.jsonl'))!.trim().split('\n').map((l) => JSON.parse(l).to)).toEqual(['proposed', 'trial', 'proven', 'enforced', 'proven'])
})

test('no help shown: rejected, and it cannot be switched on; watching stays allowed', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true)
  out = []
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(out.join('\n')).toContain('Not proven')
  expect(out.join('\n')).toContain('about 100% of the time; the limit for this test was 0.63%')
  err = []
  expect(await guards('--on', ID)).toBe(1)
  expect(err.join('\n')).toContain('did not show that it helps')
  expect(await files.read(GuardFile.path('/p', 'demo'))).toBeNull()
  expect(await guards('--watch', ID)).toBe(0)
})

test('asked twice, the first verdict stands and nothing is spent', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  await prove('demo', ID, '--plan', READY)
  const record = await files.read('/p/proofs/demo.jsonl')
  expect(await prove('demo', ID, '--plan', READY)).toBe(0)
  expect(await files.read('/p/proofs/demo.jsonl')).toBe(record)
})

test('unfinished runs give no verdict and no result', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true, 3)
  err = []
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(err.join('\n')).toContain('3 of 40 runs are not finished')
  expect(err.join('\n')).not.toMatch(/only with it/)
  expect(await files.read('/p/proofs/demo.jsonl')).toBeNull()
})

test('too few tasks to ever pass: said before any run, and no test is spent', async () => {
  await files.write(PLAN, JSON.stringify(base(7)))
  expect(await prove('demo', ID, '--plan', PLAN)).toBe(1)
  expect(err.join('\n')).toContain('at least 8 tasks')
  expect(await files.read(READY)).toBeNull()
})

test('only check tasks count: learn and sealed ones are left out', async () => {
  const p = base(20) as { tasks: { set: string }[] }
  p.tasks.forEach((t, i) => { if (i >= 8) t.set = i % 2 === 0 ? 'learn' : 'sealed' })
  await files.write(PLAN, JSON.stringify(p))
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => false, (n) => n >= 8)
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(out.join('\n')).toContain('0 tasks passed only with it')
})

test('the two setups may differ in the guard only', async () => {
  await prove('demo', ID, '--plan', PLAN)
  const p = JSON.parse((await files.read(READY))!)
  p.harnesses[1].command = ['better-agent', '{prompt}']
  await files.write(READY, JSON.stringify(p))
  err = []
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(err.join('\n')).toContain('differ only in the guard')
})

test('the tested rule must be the rule the logs give now', async () => {
  await prove('demo', ID, '--plan', PLAN)
  const p = JSON.parse((await files.read(READY))!)
  p.harnesses[1].guard.message = 'changed'
  await files.write(READY, JSON.stringify(p))
  err = []
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(err.join('\n')).toContain('not the rule')
})

test('a rule that asks you cannot be tested with nobody there', async () => {
  for (let i = 0; i < 6; i++) await files.write(`/events/demo/c${i}.jsonl`, [call({ tool: 'Bash', head: 'bun', sub: 'test' }), call({ tool: 'Bash', head: 'git', sub: 'commit' })].map((e, k) => `${EventLine.serialize({ ...e, id: `c${i}:${k}`, session_id: `c${i}`, task_id: 'task', case: 'demo', ts: 100 + i * 10 + k })}\n`).join(''))
  expect(await prove('demo', 'test-before-commit', '--plan', PLAN)).toBe(1)
  expect(err.join('\n')).toContain('nobody there to answer')
})

test('an unknown guard, a missing plan and missing words are said plainly', async () => {
  expect(await prove('demo', 'nope', '--plan', PLAN)).toBe(1)
  expect(await prove('demo', ID, '--plan', '/no.json')).toBe(2)
  expect(await prove('demo', ID)).toBe(2)
  expect(err.at(-1)).toContain('usage: prove')
})

test('a guard that is on without a test says so', async () => {
  await guards('--on', ID)
  out = []
  await guards()
  expect(out.join('\n')).toContain('Proof: none yet. It is on because you chose it')
})

const FULL = (): Promise<string | null> => files.read(READY)
const change = async (f: (p: { tasks: { id: string; set: string; dir: string; prompt: string }[] }) => void): Promise<void> => {
  const p = JSON.parse((await FULL())!)
  f(p)
  await files.write(READY, JSON.stringify(p))
}

test('one task under many names counts once: refused before any run', async () => {
  const p = base(8) as { tasks: { dir: string }[] }
  p.tasks.forEach((t) => { t.dir = 't0' })
  await files.write(PLAN, JSON.stringify(p))
  expect(await prove('demo', ID, '--plan', PLAN)).toBe(1)
  expect(err.join('\n')).toContain('t0 and t1 are the same task')
  expect(await FULL()).toBeNull()
})

test('tasks taken out or moved to another set after the runs: no verdict, no test spent', async () => {
  const cuts = [
    (p: { tasks: { id: string; set: string }[] }) => { p.tasks.forEach((t) => { if (Number(t.id.slice(1)) >= 9) t.set = 'learn' }) },
    (p: { tasks: { id: string }[] }) => { p.tasks = p.tasks.filter((t) => Number(t.id.slice(1)) < 9) },
  ]
  await prove('demo', ID, '--plan', PLAN)
  const made = (await FULL())!
  for (const cut of cuts) {
    await files.write(READY, made)
    await finish((n) => n >= 9, (n) => n < 9)
    await change(cut as never)
    err = []
    expect(await prove('demo', ID, '--plan', READY)).toBe(1)
    expect(err.join('\n')).toContain('not the plan that was written down')
  }
  expect(await files.read('/p/proofs/demo.jsonl')).toBeNull()
})

test('a second plan for the same guard is refused once the first has results', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true, 10)
  await files.write('/lab/again.json', JSON.stringify(base(20, { name: 'again' })))
  err = []
  expect(await prove('demo', ID, '--plan', '/lab/again.json')).toBe(1)
  expect(err.join('\n')).toContain('already has a test with results')
})

/** every try of one task broke, on the side given */
async function breakTasks(ids: string[], guarded: boolean): Promise<void> {
  const plan = LabPlanReader.read((await FULL())!, '/lab')
  const path = `/lab/${plan.name}.runs.jsonl`
  const broke = new Set(LabSchedule.jobs(plan).filter((j) => ids.includes(j.task.id) && (j.harness.guard !== undefined) === guarded).map((j) => j.id))
  const lines = (await files.read(path))!.trim().split('\n').flatMap((l) => {
    const r = JSON.parse(l) as RunRecord
    return broke.has(r.id) ? ['', '~r2', '~r3'].map((x) => JSON.stringify({ ...r, id: `${r.id}${x}`, passed: null })) : [l]
  })
  await files.write(path, `${lines.join('\n')}\n`)
}

test('a task that always breaks without the guard is left out; the others still give a verdict', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  await breakTasks(['t19'], false)
  expect(await prove('demo', ID, '--plan', READY)).toBe(0)
  expect(out.join('\n')).toContain('kept breaking without the guard too: t19')
  expect(out.join('\n')).toContain('9 tasks passed only with it, 0 only without it, 10 the same')
})

test('a task that always breaks with the guard counts against the guard', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  await breakTasks(['t19'], true)
  await prove('demo', ID, '--plan', READY)
  expect(out.join('\n')).toContain('9 tasks passed only with it, 1 only without it')
})

test('too few tasks left after breaking: no test is spent, and a new plan is allowed', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  await breakTasks(Array.from({ length: 13 }, (_, i) => `t${i}`), false)
  err = []
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(err.join('\n')).toContain('7 tasks are left and a verdict needs at least 8')
  expect(await files.read('/p/proofs/demo.jsonl')).toBeNull()
  await files.write('/lab/again.json', JSON.stringify(base(20, { name: 'again' })))
  expect(await prove('demo', ID, '--plan', '/lab/again.json')).toBe(0)
})

test('a guard that is on and fails its test: said at once and in the list', async () => {
  await guards('--on', ID)
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true)
  out = []
  await prove('demo', ID, '--plan', READY)
  expect(out.join('\n')).toContain('Switch it off with: guards demo --off read-before-edit')
  out = []
  await guards()
  expect(out.join('\n')).toContain('the test did not show that it helps')
  expect(out.join('\n')).not.toContain('Proof: none')
})

test('a damaged record of tests: the guard cannot be switched on, watching it is still possible', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true)
  await prove('demo', ID, '--plan', READY)
  const lines = (await files.read('/p/proofs/demo.jsonl'))!.trim().split('\n')
  await files.write('/p/proofs/demo.jsonl', `${[...lines.slice(0, -1), lines.at(-1)!.slice(0, 40)].join('\n')}\n`)
  err = []
  expect(await guards('--on', ID)).toBe(1)
  expect(err.join('\n')).toContain('is damaged')
  expect(await guards('--watch', ID)).toBe(0)
})

test('switched on twice: said, and only one entry to undo', async () => {
  await guards('--on', ID)
  const log = await files.read('/p/installs.jsonl')
  out = []
  expect(await guards('--on', ID)).toBe(0)
  expect(out.join('\n')).toContain('already on')
  expect(await files.read('/p/installs.jsonl')).toBe(log)
})

test('undo does not switch a guard back on that failed its test since', async () => {
  await guards('--on', ID)
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true)
  await prove('demo', ID, '--plan', READY)
  await guards('--off', ID)
  err = []
  expect(await UndoCommand.run([ID], env())).toBe(1)
  expect(err.join('\n')).toContain('did not show that it helps')
  expect(GuardFile.parse(await files.read('/p/guards/demo.json'))).toEqual([])
})

test('a plan set aside frees its place only once: the next plan there counts', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  await breakTasks(Array.from({ length: 13 }, (_, i) => `t${i}`), false)
  await prove('demo', ID, '--plan', READY)
  await files.remove(READY)
  err = []
  expect(await prove('demo', ID, '--plan', PLAN)).toBe(1)
  expect(err.join('\n')).toContain('already has runs')
  await files.remove('/lab/base-read-before-edit.runs.jsonl')
  expect(await prove('demo', ID, '--plan', PLAN)).toBe(0)
  await finish(() => false, () => true)
  await files.write('/lab/third.json', JSON.stringify(base(20, { name: 'third' })))
  err = []
  expect(await prove('demo', ID, '--plan', '/lab/third.json')).toBe(1)
  expect(err.join('\n')).toContain('already has a test with results')
})

test('a test with results and no verdict, or whose verdict was deleted: not switched on', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true)
  await prove('demo', ID, '--plan', READY)
  await files.remove('/p/proofs/demo.jsonl')
  err = []
  expect(await guards('--on', ID)).toBe(1)
  expect(err.join('\n')).toContain('has results but no verdict')
  expect(await guards('--watch', ID)).toBe(0)
})

test('undo does not switch a guard back on whose test has results but no verdict', async () => {
  await guards('--on', ID)
  await guards('--off', ID)
  await prove('demo', ID, '--plan', PLAN)
  await finish(() => true, () => true)
  err = []
  expect(await UndoCommand.run([ID], env())).toBe(1)
  expect(err.join('\n')).toContain('has results but no verdict')
})

test('two plans made before any run: the one with results counts, not the one picked after', async () => {
  await files.write('/lab/second.json', JSON.stringify(base(20, { name: 'second' })))
  await prove('demo', ID, '--plan', PLAN)
  expect(await prove('demo', ID, '--plan', '/lab/second.json')).toBe(0)
  await finish(() => true, () => true)
  await finish((n) => n >= 9, () => true, 0, '/lab/second-read-before-edit.json')
  err = []
  expect(await prove('demo', ID, '--plan', '/lab/second-read-before-edit.json')).toBe(1)
  expect(err.join('\n')).toContain(`already has a test with results: ${READY}`)
  expect(await files.read('/p/proofs/demo.jsonl')).toBeNull()
})

test('run records of another model do not count', async () => {
  await prove('demo', ID, '--plan', PLAN)
  await finish((n) => n >= 9, () => true)
  const log = '/lab/base-read-before-edit.runs.jsonl'
  await files.write(log, (await files.read(log))!.replaceAll('"model":"m"', '"model":"other"'))
  expect(await prove('demo', ID, '--plan', READY)).toBe(1)
  expect(err.join('\n')).toContain('runs are not finished')
})
