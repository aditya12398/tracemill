import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { BudgetedJudgeRunner } from './budgeted-judge-runner'
import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import type { JudgeJob } from './judge-runner'
import { JudgeUnavailable } from './judge-unavailable'
import { SqliteJudgeStore } from './sqlite-judge-store'

let dir = ''
let store: SqliteJudgeStore
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tmr-'))
  const p = join(dir, 't.db')
  const t = new SqliteTrajectoryStore()
  t.open(p)
  t.close()
  store = new SqliteJudgeStore()
  store.open(p)
})
afterEach(async () => {
  store.close()
  await rm(dir, { recursive: true, force: true })
})

class FakeJudge implements JudgeAdapter {
  readonly id = 'fake'
  readonly kind = 'claude'
  readonly name = 'Fake'
  readonly licence = 'none'
  readonly runsWhere = 'this machine'
  calls = 0
  constructor(private script: (n: number) => JudgeResult | Error = () => ({ verdict: 'yes', reason: '', tokens: 300 })) {}
  async judge(_s: JudgeStep, _g: string): Promise<JudgeResult> {
    const r = this.script(this.calls++)
    if (r instanceof Error) throw r
    return r
  }
}
const jobs = (n: number): JudgeJob[] =>
  Array.from({ length: n }, (_, i) => ({ step: { id: `s${i}`, stage: 'b', tool: 'Bash', cmd_head: 'x', cmd_sub: '', outcome: 'ok', files: [] }, goal: 'g' }))

test('24: J-07 cache, and a new rubric version misses', async () => {
  const j = new FakeJudge()
  const r = new BudgetedJudgeRunner(j, store, 100000)
  const a = await r.run(jobs(3))
  expect([a.judged, a.cached, a.skipped, a.stopped, a.notice]).toEqual([3, 0, 0, 'none', null])
  const b = await r.run(jobs(3))
  expect([b.judged, b.cached]).toEqual([0, 3])
  expect(j.calls).toBe(3)
  expect(b.results.get('s1')?.verdict).toBe('yes')
  const c = await new BudgetedJudgeRunner(j, store, 100000, 4).run(jobs(3))
  expect(c.judged).toBe(3)
  expect(j.calls).toBe(6)
  expect(store.judgeRow('fake')?.rubric_version).toBe(4)
})
test('25: J-07 only the jobs passed', async () => {
  const j = new FakeJudge()
  await new BudgetedJudgeRunner(j, store, 100000).run(jobs(3))
  expect(j.calls).toBe(3)
})
test('26: J-07 budget', async () => {
  const j = new FakeJudge()
  const r = await new BudgetedJudgeRunner(j, store, 1000).run(jobs(10))
  expect([r.judged, r.skipped, r.stopped, r.tokensUsed, r.budget]).toEqual([4, 6, 'budget', 1200, 1000])
  expect(j.calls).toBe(4)
  expect(r.notice).toContain('1000 tokens')
  expect(r.notice).toContain('6 steps')
  expect(r.notice).toContain('config judge.budgetTokens')
  // cached answers are served even with nothing left to spend
  const again = await new BudgetedJudgeRunner(j, store, 0).run(jobs(10))
  expect([again.cached, again.judged, again.skipped, again.results.size]).toEqual([4, 0, 6, 4])
  expect(j.calls).toBe(4)
  const z = new FakeJudge()
  const zr = await new BudgetedJudgeRunner(z, new Proxy(store, {}), 0, 9).run(jobs(2))
  expect([z.calls, zr.judged, zr.skipped, zr.stopped]).toEqual([0, 0, 2, 'budget'])
  expect(zr.notice).toContain('0 tokens')
})
test('26: 10,000 jobs with a budget of 1,000', async () => {
  const j = new FakeJudge()
  const r = await new BudgetedJudgeRunner(j, store, 1000).run(jobs(10000))
  expect([r.judged, r.skipped]).toEqual([4, 9996])
  expect(j.calls).toBe(4)
})
test('27: J-08 unavailable stops without throwing', async () => {
  const j = new FakeJudge(() => new JudgeUnavailable('the claude command was not found on this machine'))
  const r = await new BudgetedJudgeRunner(j, store, 1000).run(jobs(5))
  expect([r.stopped, r.skipped, r.judged, j.calls]).toEqual(['unavailable', 5, 0, 1])
  expect(r.notice?.startsWith('The judge is off')).toBe(true)
  expect(r.notice).toContain('not found')
})
test('27: three plain errors in a row stop; one between successes does not', async () => {
  const j = new FakeJudge(() => new Error('weird'))
  const r = await new BudgetedJudgeRunner(j, store, 1000).run(jobs(10))
  expect([r.stopped, j.calls, r.skipped]).toEqual(['unavailable', 3, 10])
  const k = new FakeJudge((n) => (n === 1 ? new Error('once') : { verdict: 'no', reason: '', tokens: 1 }))
  const r2 = await new BudgetedJudgeRunner(k, store, 1000, 3).run(jobs(4))
  expect([r2.stopped, r2.judged, r2.skipped]).toEqual(['none', 3, 1])
})
test('zero jobs', async () => {
  const r = await new BudgetedJudgeRunner(new FakeJudge(), store, 10).run([])
  expect([r.judged, r.cached, r.skipped, r.tokensUsed, r.stopped, r.notice]).toEqual([0, 0, 0, 0, 'none', null])
})
