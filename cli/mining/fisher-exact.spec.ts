import { expect, test } from 'bun:test'

import { FisherExact } from './fisher-exact'

test('fisher: 3,1,1,3 gives the two-sided exact p', () => {
  expect(FisherExact.p(3, 1, 1, 3)).toBeCloseTo(0.4857142857, 9)
})

test('fisher: 10,0,0,10 gives the two-sided exact p', () => {
  const p = FisherExact.p(10, 0, 0, 10)
  expect(Math.abs(p - 1.0825e-5) / 1.0825e-5).toBeLessThan(0.01)
})
