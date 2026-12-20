import { describe, expect, test } from 'bun:test'

import { SignalSettings } from './signal-settings'

describe('SignalSettings.parse', () => {
  test('defaults: counts on, free text off', () => {
    const d = SignalSettings.parse(undefined)
    expect(d).toEqual({ permissions: true, hooks: true, mcp: true, cache: true, timing: true, git: true, tests: true, content: false, thinking: false })
    expect(SignalSettings.DEFAULTS).toEqual(d)
  })
  test('a partial object', () => {
    expect(SignalSettings.parse({ thinking: true, mcp: false })).toEqual({ ...SignalSettings.DEFAULTS, thinking: true, mcp: false })
  })
  test('non-boolean values give the default per key', () => {
    expect(SignalSettings.parse({ thinking: 'yes', cache: 0, content: 1, git: false })).toEqual({ ...SignalSettings.DEFAULTS, git: false })
  })
  test('a string, null, an array give the defaults', () => {
    for (const v of ['x', null, [], 5]) expect(SignalSettings.parse(v)).toEqual(SignalSettings.DEFAULTS)
  })
})
