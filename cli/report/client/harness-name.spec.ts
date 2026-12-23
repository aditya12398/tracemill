import { describe, expect, test } from 'bun:test'
import { HarnessName } from './harness-name'

describe('HarnessName', () => {
  test('a recorded harness id reads as its product name', () => {
    expect(HarnessName.of('claude-code')).toBe('Claude Code')
    expect(HarnessName.of('agy')).toBe("Google's agy (Antigravity)")
    expect(HarnessName.of('codex')).toBe('Codex')
    expect(HarnessName.of('gemini-cli')).toBe('Gemini CLI')
  })
  test('an id it does not know is kept as it is', () => {
    expect(HarnessName.of('my-harness')).toBe('my-harness')
  })
})
