import { expect, test } from 'bun:test'

import { VerdictParser } from './verdict-parser'

const NOT_ONE = 'reply was not one of yes, no, unsure'

test('1: plain verdicts, case and spaces, reason from line two', () => {
  expect(VerdictParser.parse('yes').verdict).toBe('yes')
  expect(VerdictParser.parse('no').verdict).toBe('no')
  expect(VerdictParser.parse('unsure').verdict).toBe('unsure')
  expect(VerdictParser.parse('YES').verdict).toBe('yes')
  expect(VerdictParser.parse('  no  ').verdict).toBe('no')
  expect(VerdictParser.parse('yes\nit read the file')).toEqual({ verdict: 'yes', reason: 'it read the file' })
  expect(VerdictParser.parse('yes').reason).toBe('')
})
test('2: anything else is unsure', () => {
  for (const raw of ['yes.', 'yes, because', 'Sure: yes', 'maybe', 'Maybe', '1', '{"verdict":"yes"}']) {
    expect(VerdictParser.parse(raw)).toEqual({ verdict: 'unsure', reason: NOT_ONE })
  }
  for (const raw of ['', '   \n  ', undefined as unknown as string]) {
    expect(VerdictParser.parse(raw)).toEqual({ verdict: 'unsure', reason: 'empty reply' })
  }
})
test('3: first line wins; leading blank lines skipped', () => {
  expect(VerdictParser.parse('no\nyes')).toEqual({ verdict: 'no', reason: 'yes' })
  expect(VerdictParser.parse('\n\n  \nyes')).toMatchObject({ verdict: 'yes' })
})
test('4: long replies', () => {
  expect(VerdictParser.parse('yes\n' + 'a'.repeat(5000))).toEqual({ verdict: 'unsure', reason: 'reply too long' })
  const t = performance.now()
  expect(VerdictParser.parse('yes' + 'a'.repeat(10_000_000)).verdict).toBe('unsure')
  expect(performance.now() - t).toBeLessThan(200)
})
test('5: reason cut and redacted; hostile reply is only text', () => {
  const r = VerdictParser.parse('yes\n' + 'z'.repeat(300))
  expect(r.reason.length).toBe(200)
  expect(VerdictParser.parse('yes\nkey sk-ant-api03-abcdefghijklmnopqrst').reason).toContain('[redacted]')
  expect(VerdictParser.parse('yes\n$(rm -rf ~)')).toEqual({ verdict: 'yes', reason: '$(rm -rf ~)' })
})
