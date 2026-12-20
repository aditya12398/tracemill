import { expect, test } from 'bun:test'

import { ModeMapper } from './mode-mapper'

test('each of the 7 types maps to one mode', () => {
  expect(ModeMapper.of('bugfix', 0)).toBe('Fix bugs')
  for (const t of ['feature', 'refactor', 'test', 'docs'] as const) expect(ModeMapper.of(t, 0)).toBe('Build features')
  expect(ModeMapper.of('ops', 3)).toBe('Set up and ops')
})

test('general is Build features with edits and Research without', () => {
  expect(ModeMapper.of('general', 1)).toBe('Build features')
  expect(ModeMapper.of('general', 0)).toBe('Research')
})
