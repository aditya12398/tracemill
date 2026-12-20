import { describe, expect, test } from 'bun:test'
import { TokenBudget } from './token-budget'

describe('TokenBudget', () => {
  test('2 spend, used, remaining, canSpend, overshoot, bad limit', () => {
    const b = new TokenBudget(500)
    expect(b.limit()).toBe(500)
    expect(b.canSpend(500)).toBe(true)
    expect(b.canSpend(501)).toBe(false)
    b.spend(450)
    expect(b.used()).toBe(450)
    expect(b.remaining()).toBe(50)
    b.spend(-10)
    expect(b.used()).toBe(450)
    b.spend(200)
    expect(b.used()).toBe(650)
    expect(b.remaining()).toBe(0)
    expect(() => new TokenBudget(-1)).toThrow('budget must be a non-negative number')
    expect(() => new TokenBudget(NaN)).toThrow('budget must be a non-negative number')
  })
})
