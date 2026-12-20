import { describe, expect, test } from 'bun:test'
import { StepFixture } from '../failure-modes/step-fixture'
import { FakeModelCaller } from './fake-model-caller'
import { WhyFixture } from './fixtures'
import { TemplateWhy } from './template-why'
import { WhyCost } from './why-cost'
import type { WhyResult } from './why-writer'

const res = (p: Partial<WhyResult>): WhyResult => ({ text: '', chain: [], source: 'template', model: '', tokens: 0, steps_cited: [], evidence_lines: [], note: '', ...p })
const ZERO = 'Recording and counting cost 0 tokens'

describe('WhyCost', () => {
  test('13 only template', () => {
    expect(WhyCost.line([res({}), res({})])).toBe(ZERO)
    expect(WhyCost.line([])).toBe(ZERO)
  })
  test('14 D-03: template over 50 inputs makes 0 model calls', async () => {
    const fake = new FakeModelCaller('x', 100)
    const w = new TemplateWhy()
    const out: WhyResult[] = []
    for (let i = 0; i < 50; i++) out.push(await w.write({ mode: WhyFixture.mode(), hit_reason: 'r', steps: [StepFixture.row({ tool: 'Bash' })] }))
    expect(fake.calls).toBe(0)
    expect(WhyCost.line(out)).toBe(ZERO)
  })
  test('15 model plus budget exhausted', () => {
    expect(WhyCost.line([
      res({ source: 'model', model: 'haiku', tokens: 12000 }),
      res({ source: 'model', model: 'haiku', tokens: 345 }),
      res({ note: 'budget exhausted' }),
    ])).toBe('Recording and counting cost 0 tokens. Model-written why used 12,345 tokens (haiku). 1 used the template because the token budget was used up.')
  })
  test('16 unavailable', () => {
    expect(WhyCost.line([res({ note: 'model unavailable: offline' })]))
      .toBe('Recording and counting cost 0 tokens. 1 used the template because the model was unavailable.')
  })
})
