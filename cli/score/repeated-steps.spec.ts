import { describe, expect, test } from 'bun:test'
import { RepeatedSteps } from './repeated-steps'

describe('RepeatedSteps', () => {
  const sig = RepeatedSteps.signature('Bash', 'pytest', '', '')

  test('the same call again in the same task counts, unless it failed', () => {
    const r = new RepeatedSteps()
    expect(r.next('a', sig, false)).toBe(false)
    expect(r.next('a', sig, false)).toBe(true)
    expect(r.next('a', sig, true)).toBe(false)
  })

  test('another task or another file is not a repeat', () => {
    const r = new RepeatedSteps()
    r.next('a', sig, false)
    expect(r.next('b', sig, false)).toBe(false)
    expect(r.next('b', RepeatedSteps.signature('Bash', 'pytest', '', 'x.py'), false)).toBe(false)
  })
})
