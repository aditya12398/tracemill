import { expect, test } from 'bun:test'

import { JudgeText } from './judge-text'

const KEY = 'sk-ant-api03-' + 'abcdefghijklmnopqrst'

test('6: removes angle brackets, control characters and newlines', () => {
  expect(JudgeText.clean('a<b>c\n\td\u0000e\u2028f\u0085g')).toBe('abc d e f g')
})
test('6: cuts to 200 code points, redacts, accepts non-strings', () => {
  expect(Array.from(JudgeText.clean('x'.repeat(4096))).length).toBe(200)
  expect(Array.from(JudgeText.clean('😀'.repeat(300))).length).toBe(200)
  expect(JudgeText.clean(`use ${KEY} now`)).not.toContain('sk-ant')
  expect(JudgeText.clean(`use ${KEY} now`)).toContain('[redacted]')
  expect(JudgeText.clean(undefined as unknown as string)).toBe('')
  expect(JudgeText.clean(42 as unknown as string)).toBe('')
  expect(JudgeText.clean('  a   b  ', 3)).toBe('a b')
})
