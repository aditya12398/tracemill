import { describe, expect, test } from 'bun:test'

import type { FixStatus } from './harness-data'
import { FixLifecycle } from './fix-lifecycle'

const STATES: (FixStatus | null)[] = [null, 'proposed', 'trial', 'proven', 'enforced', 'rejected', 'removed']
const LEGAL: [FixStatus | null, FixStatus][] = [
  [null, 'proposed'],
  ['proposed', 'trial'],
  ['proposed', 'rejected'],
  ['trial', 'proven'],
  ['trial', 'rejected'],
  ['proven', 'enforced'],
  ['proven', 'removed'],
  ['enforced', 'proven'],
  ['enforced', 'removed'],
  ['removed', 'trial'],
]

describe('FixLifecycle', () => {
  test('every legal move is allowed', () => {
    for (const [from, to] of LEGAL) {
      const gate = to === 'proven' ? { accepted: true, p: 0, threshold: 1 } : undefined
      expect([from, to, FixLifecycle.allowed(from, to, gate)]).toEqual([from, to, null])
    }
  })

  test('every illegal pair is refused with a reason', () => {
    const legal = new Set(LEGAL.map(([f, t]) => `${f}>${t}`))
    let refused = 0
    for (const from of STATES) {
      for (const to of ['proposed', 'trial', 'proven', 'enforced', 'rejected', 'removed'] as FixStatus[]) {
        if (legal.has(`${from}>${to}`)) continue
        const reason = FixLifecycle.allowed(from, to, { accepted: true, p: 0, threshold: 1 })
        expect(typeof reason).toBe('string')
        expect(reason!.length).toBeGreaterThan(0)
        refused++
      }
    }
    expect(refused).toBe(STATES.length * 6 - LEGAL.length)
  })

  test('trial to proven without a gate is refused, and so is a gate that did not accept', () => {
    expect(typeof FixLifecycle.allowed('trial', 'proven')).toBe('string')
    expect(typeof FixLifecycle.allowed('trial', 'proven', { accepted: false, p: 0.5, threshold: 0.1 })).toBe('string')
  })

  test('rejected has no moves at all', () => {
    for (const to of ['proposed', 'trial', 'proven', 'enforced', 'rejected', 'removed'] as FixStatus[]) {
      expect(typeof FixLifecycle.allowed('rejected', to, { accepted: true, p: 0, threshold: 1 })).toBe('string')
    }
  })

  test('a gate that says accepted while its own numbers say no is refused', () => {
    expect(FixLifecycle.allowed('trial', 'proven', { accepted: true, p: 0.5, threshold: 0.01 })).not.toBeNull()
  })
})
