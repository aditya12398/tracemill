import { expect, test } from 'bun:test'

import { SessionName } from './session-name'

test('a named session keeps its name; an unnamed one shows the first 8 characters of its id', () => {
  expect([...SessionName.of(['ce6fe500-c825-487b', 'b'], { b: 'Order history' })]).toEqual([['ce6fe500-c825-487b', 'Session ce6fe500'], ['b', 'Order history']])
  expect(SessionName.of(['x'], { x: '' }).get('x')).toBe('Session x')
})

test('two unnamed sessions that share those 8 show enough to tell them apart', () => {
  expect([...SessionName.of(['backfill-2026-a', 'backfill-2026-b', 'ce6fe500-c825']).values()]).toEqual(['Session backfill-2026-a', 'Session backfill-2026-b', 'Session ce6fe500'])
  expect([...SessionName.of(['12345678', '12345678-9']).values()]).toEqual(['Session 12345678', 'Session 12345678-'])
})

test('a named session that begins the same does not lengthen the other', () => {
  expect(SessionName.of(['12345678-a', '12345678-b'], { '12345678-b': 'Named' }).get('12345678-a')).toBe('Session 12345678')
})
