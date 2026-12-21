import { expect, test } from 'bun:test'
import { ClaudeBinary } from './claude-binary'

test('uses the binary the finder reports', () => {
  expect(new ClaudeBinary({ find: () => ({ path: '/ext/claude' }) }).path()).toBe('/ext/claude')
})
test('falls back to claude on PATH when nothing is found', () => {
  expect(new ClaudeBinary({ find: () => null }).path()).toBe('claude')
})
