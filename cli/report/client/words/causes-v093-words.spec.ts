import { expect, test } from 'bun:test'

import { CAUSES_V093_WORDS as W } from './causes-v093-words'

test('the rebuild link says why you would use it', () => {
  expect(W.rerunLabel).toContain('latest sessions')
})
