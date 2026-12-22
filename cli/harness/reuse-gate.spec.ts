import { describe, expect, test } from 'bun:test'

import { Mulberry32 } from '../hotspots/mulberry32'
import { ReuseGate } from './reuse-gate'
import type { GateCandidate, GateState } from './reuse-gate'

const START: GateState = { round: 0, promotions: 0 }

/** fair coin per discordant task: wins and losses both come from the seeded generator */
function coinCandidates(rng: Mulberry32, id: string, discordant: number): GateCandidate {
  let wins = 0
  for (let i = 0; i < discordant; i++) if (rng.next() < 0.5) wins++
  return { fixId: id, wins, losses: discordant - wins }
}

describe('ReuseGate', () => {
  test('budget(1, 0, 8) is exactly 0.0015625', () => {
    expect(new ReuseGate(8).budget(1, 0)).toBeCloseTo(0.0015625, 12)
  })

  test('winsNeeded for the first round with one candidate is 8', () => {
    expect(new ReuseGate(1).winsNeeded(START)).toBe(8)
  })

  test('a rejected round still raises round and keeps promotions', () => {
    const gate = new ReuseGate(4)
    const d = gate.decide(START, [{ fixId: 'weak', wins: 2, losses: 1 }])
    expect(d.accepted).toBeNull()
    expect(d.next).toEqual({ round: 1, promotions: 0 })
  })

  test('an accepted round raises promotions by one and records p for each candidate', () => {
    const gate = new ReuseGate(4)
    const d = gate.decide(START, [{ fixId: 'strong', wins: 25, losses: 2 }])
    expect(d.accepted).toBe('strong')
    expect(d.next).toEqual({ round: 1, promotions: 1 })
    expect(d.p.strong).toBeLessThanOrEqual(d.threshold)
  })

  test('among passing candidates the largest wins minus losses is accepted', () => {
    const gate = new ReuseGate(4)
    const d = gate.decide(START, [
      { fixId: 'a', wins: 20, losses: 0 },
      { fixId: 'b', wins: 24, losses: 1 },
    ])
    expect(d.accepted).toBe('b')
  })

  test('a tie on wins minus losses goes to the smaller fixId', () => {
    const gate = new ReuseGate(4)
    const d = gate.decide({ round: 0, promotions: 0 }, [
      { fixId: 'zeta', wins: 25, losses: 0 },
      { fixId: 'alpha', wins: 25, losses: 0 },
    ])
    expect(d.accepted).toBe('alpha')
  })

  test('an empty candidate list throws; alpha or rho outside (0,1) throws', () => {
    expect(() => new ReuseGate(4).decide(START, [])).toThrow()
    expect(() => new ReuseGate(1, 0)).toThrow()
    expect(() => new ReuseGate(1, 1)).toThrow()
    expect(() => new ReuseGate(1, 0.05, 1.5)).toThrow()
  })

  test('the number of candidates a round is fixed for the whole run: a small round gets no larger budget, a bigger one is refused', () => {
    const gate = new ReuseGate(4)
    const one = gate.decide({ round: 3, promotions: 2 }, [{ fixId: 'a', wins: 9, losses: 1 }])
    const four = gate.decide({ round: 3, promotions: 2 }, ['a', 'b', 'c', 'd'].map((fixId) => ({ fixId, wins: 9, losses: 1 })))
    expect(one.threshold).toBe(four.threshold)
    expect(() => gate.decide(START, ['a', 'b', 'c', 'd', 'e'].map((fixId) => ({ fixId, wins: 9, losses: 1 })))).toThrow('allows 4')
    expect(() => new ReuseGate(0)).toThrow('perRound')
  })

  test('the budgets of every possible history add up to no more than alpha', () => {
    const K = 3
    const gate = new ReuseGate(K)
    const choose = (n: number, k: number): number => (k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k)
    let spent = 0
    for (let t = 1; t <= 40; t++) for (let p = 0; p < t; p++) spent += choose(t - 1, p) * K ** p * K * gate.budget(t, p)
    expect(spent).toBeLessThanOrEqual(0.05)
    expect(spent).toBeGreaterThan(0.03)
  })

  test('an impossible state throws instead of getting an infinite budget', () => {
    const gate = new ReuseGate(4)
    const one = [{ fixId: 'a', wins: 0, losses: 9 }]
    for (const state of [{ round: 0, promotions: 1 }, { round: 2, promotions: 3 }, { round: -1, promotions: 0 }, { round: 1.5, promotions: 0 }, { round: NaN, promotions: 0 }]) {
      expect(() => gate.decide(state, one), JSON.stringify(state)).toThrow('no such gate state')
    }
    expect(() => gate.decide(START, [one[0]!, one[0]!])).toThrow('same id')
  })

  test('gate simulation: no candidate truly better, at most 5% of 400 runs of 20 rounds promote anything', () => {
    const started = Date.now()
    const rng = new Mulberry32(20260922)
    const gate = new ReuseGate(4)
    let runsWithPromotion = 0
    for (let run = 0; run < 400; run++) {
      let state: GateState = START
      let promoted = false
      for (let round = 0; round < 20; round++) {
        const candidates = [0, 1, 2, 3].map((k) => coinCandidates(rng, `c${k}`, 20))
        const d = gate.decide(state, candidates)
        if (d.accepted !== null) promoted = true
        state = d.next
      }
      if (promoted) runsWithPromotion++
    }
    expect(runsWithPromotion / 400).toBeLessThanOrEqual(0.05)
    expect(Date.now() - started).toBeLessThan(5000)
  })

  test('gate simulation: a candidate that wins 25 of 27 discordant tasks in round 1 is accepted', () => {
    const d = new ReuseGate(4).decide(START, [{ fixId: 'real', wins: 25, losses: 2 }])
    expect(d.accepted).toBe('real')
  })
})
