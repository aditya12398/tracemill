import { describe, expect, test } from 'bun:test'
import { StepFixture } from '../failure-modes/step-fixture'
import { StepLine } from './step-line'

describe('StepLine', () => {
  test('1 field order, outcome suffix, empty, control chars, secret, cut', () => {
    expect(StepLine.of(StepFixture.row({ tool: 'Edit', cmd_head: 'sed', cmd_sub: '-i', files: ['/a/b.ts', '/c'], outcome: 'fail' })))
      .toBe('Edit sed -i /a/b.ts (fail)')
    expect(StepLine.of(StepFixture.row({ tool: '', outcome: 'unknown' }))).toBe('step (unknown)')
    expect(StepLine.of(StepFixture.row({ tool: 'Bash', cmd_sub: 'a\nb\x00c' }))).toBe('Bash a b c (ok)')
    const secret = 'sk-ant-api03-' + 'abcdefghijklmnopqrst'
    expect(StepLine.of(StepFixture.row({ tool: 'Bash', cmd_sub: secret }))).not.toContain(secret)
    const long = StepLine.of(StepFixture.row({ tool: 'Bash', cmd_sub: '😀'.repeat(500) }))
    expect(Array.from(long).length).toBe(200)
  })
})
