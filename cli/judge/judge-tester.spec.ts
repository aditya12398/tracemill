import { expect, test } from 'bun:test'

import type { JudgeAdapter, JudgeResult, JudgeStep, JudgeVerdict } from './judge-adapter'
import type { JudgeSample } from './judge-sample'
import { JudgeTester } from './judge-tester'
import { JudgeUnavailable } from './judge-unavailable'

type Script = (i: number, goal: string) => JudgeResult | Error
class FakeJudge implements JudgeAdapter {
  readonly id = 'fake'; readonly kind = 'claude' as const; readonly name = 'Fake'; readonly licence = 'x'; readonly runsWhere = 'your Claude' as const
  calls = 0
  constructor(private readonly script: Script) {}
  async judge(_s: JudgeStep, goal: string): Promise<JudgeResult> {
    const r = this.script(this.calls++, goal)
    if (r instanceof Error) throw r
    return r
  }
}
function samples(n: number, expected: JudgeVerdict = 'yes'): JudgeSample[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `id${i}`, project: 'p', prompt_head: '', stage: 'b', goal: 'g', expected, marked_at: 1,
    step: { id: `id${i}`, stage: 'b', tool: 'Bash', cmd_head: '', cmd_sub: '', outcome: 'ok' as const, files: [] },
  }))
}
const ok = (v: JudgeVerdict, reason = 'r'): JudgeResult => ({ verdict: v, reason, tokens: 10 })

test('12: 26 of 30 right, 4 wrong, tokens summed; unsure matches unsure', async () => {
  const j = new FakeJudge((i) => ok(i < 26 ? 'yes' : 'no'))
  const r = await new JudgeTester(j).run(samples(30))
  expect([r.right, r.of, r.failed, r.tokens, r.wrong.length]).toEqual([26, 30, 0, 300, 4])
  expect(r.wrong[0]).toMatchObject({ id: 'id26', expected: 'yes', got: 'no' })
  const u = await new JudgeTester(new FakeJudge(() => ok('unsure'))).run(samples(3, 'unsure'))
  expect(u.right).toBe(3)
})

test('13: fewer samples and zero', async () => {
  const r = await new JudgeTester(new FakeJudge(() => ok('yes'))).run(samples(12))
  expect([r.of, r.right]).toEqual([12, 12])
  const z = await new JudgeTester(new FakeJudge(() => ok('yes'))).run([])
  expect([z.of, z.right]).toEqual([0, 0])
})

test('14: unavailable first rethrows; error on one counts wrong; three in a row throws', async () => {
  await expect(new JudgeTester(new FakeJudge(() => new JudgeUnavailable('down'))).run(samples(5))).rejects.toBeInstanceOf(JudgeUnavailable)
  const r = await new JudgeTester(new FakeJudge((i) => (i === 11 ? new Error('boom') : ok('yes')))).run(samples(30))
  expect([r.right, r.failed]).toEqual([29, 1])
  expect(r.wrong[0]).toMatchObject({ id: 'id11', got: 'error' })
  await expect(new JudgeTester(new FakeJudge((i) => (i >= 2 && i <= 4 ? new Error('x') : ok('yes')))).run(samples(30))).rejects.toThrow('the judge stopped answering')
  const j = new FakeJudge((i) => (i === 1 || i === 3 ? new Error('x') : ok('yes')))
  expect((await new JudgeTester(j).run(samples(6))).failed).toBe(2)
})

test('15: wrong capped at 10; reason cleaned and cut', async () => {
  const j = new FakeJudge(() => ok('no', 'sk-ant-api03-' + 'a'.repeat(20) + '<x>' + 'y'.repeat(500)))
  const r = await new JudgeTester(j).run(samples(30))
  expect(r.wrong.length).toBe(10)
  expect(r.right).toBe(0)
  expect(r.wrong[0].reason.length).toBeLessThanOrEqual(200)
  expect(r.wrong[0].reason).not.toMatch(/sk-ant|</)
})

test('12: project deleted: samples carry their own text, tester reads no database', async () => {
  const r = await new JudgeTester(new FakeJudge((_i, goal) => ok(goal === 'g' ? 'yes' : 'no'))).run(samples(2))
  expect(r.right).toBe(2)
})
