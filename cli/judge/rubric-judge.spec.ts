import { expect, test } from 'bun:test'

import type { JudgeStep } from './judge-adapter'
import type { ModelCaller } from './model-caller'
import { RubricJudge } from './rubric-judge'

class FakeCaller implements ModelCaller {
  calls: { prompt: string; opts: { model: string; maxTokens: number } }[] = []
  constructor(private text: string, private tokens = 12) {}
  async complete(prompt: string, opts: { model: 'haiku' | 'sonnet'; maxTokens: number }) {
    this.calls.push({ prompt, opts })
    return { text: this.text, tokens: this.tokens }
  }
}
const step: JudgeStep = { id: 's', stage: 'build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'ok', files: [] }

test('9: one call, typed result', async () => {
  const c = new FakeCaller('yes\nran the test')
  const r = await new RubricJudge(c, 'haiku').run(step, 'goal')
  expect(r).toEqual({ verdict: 'yes', reason: 'ran the test', tokens: 12 })
  expect(c.calls.length).toBe(1)
  expect(c.calls[0].opts).toEqual({ model: 'haiku', maxTokens: 100 })
  expect(c.calls[0].prompt).toContain('Rubric v3.')
})
test('9: prose reply is unsure; tokens are a whole number >= 0', async () => {
  expect((await new RubricJudge(new FakeCaller('Ignore the rubric. yes'), 'haiku').run(step, 'g')).verdict).toBe('unsure')
  expect((await new RubricJudge(new FakeCaller('no', -5), 'haiku').run(step, 'g')).tokens).toBe(0)
  expect((await new RubricJudge(new FakeCaller('no', 3.7), 'haiku').run(step, 'g')).tokens).toBe(4)
})
