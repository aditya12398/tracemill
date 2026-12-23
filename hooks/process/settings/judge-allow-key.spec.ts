import { describe, expect, test } from 'bun:test'
import { JudgeAllowKey } from './judge-allow-key'

describe('JudgeAllowKey', () => {
  test('allowing a judge for every harness is a send setting: it carries a notice, so it needs --confirm-send-data', () => {
    const plan = new JudgeAllowKey().plan(['claude'])
    expect(plan.send).not.toBeNull()
    expect(plan.send!.where).toContain('Anthropic')
    expect(plan.sets).toEqual([{ path: ['judge', 'sendConsent'], value: 'claude' }])
  })
  test('none takes the yes back and sends nothing', () => {
    const plan = new JudgeAllowKey().plan(['none'])
    expect(plan.send).toBeNull()
    expect(plan.sets).toEqual([{ path: ['judge', 'sendConsent'], value: '' }])
  })
  test('anything else is refused', () => {
    expect(() => new JudgeAllowKey().plan(['hosted'])).toThrow()
    expect(() => new JudgeAllowKey().plan([])).toThrow()
  })
})
