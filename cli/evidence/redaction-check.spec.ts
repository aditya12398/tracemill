import { describe, expect, test } from 'bun:test'
import { Redactor } from '../../hooks/process/redactor'

import { RedactionCheck } from './redaction-check'

describe('RedactionCheck', () => {
  test('E-05: leaks finds each seed in a text built from them; after redaction nothing leaks', () => {
    const text = RedactionCheck.SEEDS.join('\n')
    for (const seed of RedactionCheck.SEEDS) {
      expect(RedactionCheck.leaks(text)).toContain(seed)
    }
    const redacted = Redactor.text(text)
    expect(RedactionCheck.leaks(redacted)).toEqual([])
    expect(RedactionCheck.residual(redacted)).toBe(false)
  })

  test('residual: plain text is clean, a seed is residual', () => {
    expect(RedactionCheck.residual('plain text')).toBe(false)
    expect(RedactionCheck.residual(RedactionCheck.SEEDS[0])).toBe(true)
  })

  test('documented gap (E-05): an unknown secret shape is not found', () => {
    // The redactor knows common shapes only. This pins the known gap: an unknown
    // shape passes through and the check does not flag it.
    const unknown = 'zzsecret_abcdefghijklmnopqrstuvwxyz0123'
    expect(Redactor.text(unknown)).toBe(unknown)
    expect(RedactionCheck.residual(unknown)).toBe(false)
  })
})
