import { describe, expect, test } from 'bun:test'

import { Format } from './format'

describe('durations', () => {
  test('under a minute: whole seconds, under a second: milliseconds', () => {
    expect(Format.duration(57900)).toBe('58s')
    expect(Format.duration(640)).toBe('640ms')
  })

  test('minutes and seconds as Ym Zs', () => {
    expect(Format.duration(41 * 60000)).toBe('41m 0s')
    expect(Format.duration(2 * 60000 + 18000)).toBe('2m 18s')
  })

  test('hours and minutes as Xh Ym, never 600 m 25 s', () => {
    expect(Format.duration(600 * 60000 + 25000)).toBe('10h 0m')
    expect(Format.duration(37525000)).toBe('10h 25m')
    expect(Format.duration((60 + 54) * 60000)).toBe('1h 54m')
  })
})

describe('counts', () => {
  test('below 10k: thousands separators', () => {
    expect(Format.count(9999)).toBe('9,999')
    expect(Format.count(1234)).toBe('1,234')
  })

  test('10k up to a million: thousands, rounded, with k', () => {
    expect(Format.count(405553)).toBe('406k')
    expect(Format.count(10000)).toBe('10k')
  })

  test('a million and over: one decimal with M', () => {
    expect(Format.count(1005866)).toBe('1.0M')
  })

  test('table numbers keep every digit, with separators', () => {
    expect(Format.thousands(405553)).toBe('405,553')
    expect(Format.thousands(0)).toBe('0')
  })

  test('tokens are a count with the word tokens', () => {
    expect(Format.tokens(1005866)).toBe('1.0M tokens')
    expect(Format.tokens(0)).toBe('0 tokens')
  })
})

describe('names', () => {
  test('event type names read as words', () => {
    expect(Format.step('user_prompt')).toBe('Prompt')
    expect(Format.step('context_loss')).toBe('Context loss')
    expect(Format.step('tool_call')).toBe('Tool call')
  })

  test('unknown names are words with a capital first letter', () => {
    expect(Format.step('run_command')).toBe('Run command')
  })

  test('a flag label becomes sentence case words joined by an arrow', () => {
    expect(Format.flagLabel('context_loss -> user_prompt')).toBe('Context loss → Prompt')
    expect(Format.flagLabel('Run command/cat')).toBe('Run command/cat')
  })
})

test('a step named like a built-in of the language is only a name', () => {
  expect(Format.step('constructor')).toBe('Constructor')
})

test('dayTime: date and time in UTC, as every report time is written', () => {
  expect(Format.dayTime(Date.UTC(2026, 11, 11, 9, 5))).toBe('11 Dec 09:05')
})
