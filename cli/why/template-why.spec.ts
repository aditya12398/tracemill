import { describe, expect, test } from 'bun:test'
import { StepFixture } from '../failure-modes/step-fixture'
import { WhyFixture } from './fixtures'
import { TemplateWhy } from './template-why'

describe('TemplateWhy', () => {
  test('3 loop of 4 steps', async () => {
    const steps = [
      StepFixture.row({ tool: 'Edit', files: ['/p/a.ts'] }), StepFixture.row({ tool: 'Bash' }),
      StepFixture.row({ tool: 'Edit' }), StepFixture.row({ tool: 'Edit' }),
    ]
    const r = await new TemplateWhy().write({ mode: WhyFixture.mode(), hit_reason: 'same edit.', steps })
    expect(r.chain.length).toBe(5)
    expect(r.text).not.toContain('{')
    expect(r.chain[0]).toBe('The call to Edit (a.ts) failed.')
    expect(r.chain[1]).toBe('It happened 4 times: same edit.')
    expect(r.source).toBe('template')
    expect(r.model).toBe('')
    expect(r.tokens).toBe(0)
    expect(r.note).toBe('')
    expect(r.steps_cited).toEqual(steps.map(s => s.id))
    expect(r.evidence_lines.length).toBe(4)
  })
  test('the count is every hit, also when only the first steps are handed over', async () => {
    const steps = [StepFixture.row({ tool: 'Bash' }), StepFixture.row({ tool: 'Bash' })]
    const r = await new TemplateWhy().write({ mode: WhyFixture.mode(), hit_reason: 'x', steps, count: 47 })
    expect(r.chain[1]).toBe('It happened 47 times: x.')
  })
  test('4 no re-expansion, redaction, bad template', async () => {
    const secret = 'sk-ant-api03-' + 'abcdefghijklmnopqrst'
    const r = await new TemplateWhy().write({ mode: WhyFixture.mode(), hit_reason: `{count} ${secret}`, steps: [StepFixture.row({ tool: 'Bash' })] })
    expect(r.chain[1]).toContain('{count}')
    expect(r.text).not.toContain(secret)
    await expect(new TemplateWhy().write({ mode: WhyFixture.mode(['a', 'b', 'c', 'd']), hit_reason: '', steps: [] }))
      .rejects.toThrow('why template must have 5 lines')
  })
  test('5 empty steps', async () => {
    const r = await new TemplateWhy().write({ mode: WhyFixture.mode(), hit_reason: 'x', steps: [] })
    expect(r.chain[0]).toBe('The call to the step (the step) failed.')
    expect(r.chain[1]).toContain('0 times')
    expect(r.steps_cited).toEqual([])
  })
})

describe('TemplateWhy without a tool name', () => {
  test('steps with no tool read "a tool", not "the step (the step)"', async () => {
    const step = { id: 'f', tool: '', cmd_head: '', files: [] } as never
    const r = await new TemplateWhy().write({ mode: WhyFixture.mode(), hit_reason: 'x', steps: [step] })
    expect(r.chain[0]).toBe('The call to a tool failed.')
  })
})
