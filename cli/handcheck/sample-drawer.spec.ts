import { describe, expect, test } from 'bun:test'

import type { Candidate } from './hand-check-types'
import { SampleDrawer } from './sample-drawer'

const fake = (...parts: string[]): string => parts.join('')
const SECRET = fake('sk', '-ant-', 'Ab3'.repeat(12))

const candidates = (n: number): Candidate[] =>
  Array.from({ length: n }, (_, i) => ({ id: `c${String(i).padStart(4, '0')}`, text: `text ${i}`, predicted: 'yes' }))

describe('SampleDrawer', () => {
  test('100 candidates give 30 ascending items, the same twice, expected blank', () => {
    const first = SampleDrawer.draw('loop', candidates(100), 5)
    const second = SampleDrawer.draw('loop', candidates(100), 5)
    expect(first).toEqual(second)
    expect(first.version).toBe(1)
    expect(first.detector).toBe('loop')
    expect(first.drawn_at).toBe(5)
    expect(first.items.length).toBe(30)
    const ids = first.items.map((item) => item.id)
    expect([...ids].sort()).toEqual(ids)
    for (const item of first.items) expect(item.expected).toBe('')
  })

  test('12 candidates are refused', () => {
    expect(() => SampleDrawer.draw('loop', candidates(12), 1)).toThrow('only 12 candidates; need 30')
  })

  test('secrets are redacted, text is cut to 200 code points, duplicate ids dropped', () => {
    const list = candidates(30)
    list[0] = { id: 'c0000', text: `key ${SECRET} end`, predicted: 'yes' }
    list[1] = { id: 'c0001', text: 'x'.repeat(4000), predicted: 'yes' }
    list.push({ id: 'c0000', text: 'duplicate', predicted: 'no' })
    const set = SampleDrawer.draw('loop', list, 1)
    const text = JSON.stringify(set)
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('duplicate')
    expect(set.items.find((item) => item.id === 'c0001')?.text.length).toBe(200)
  })

  test('bad detector name is refused', () => {
    expect(() => SampleDrawer.draw('../x', candidates(30), 1)).toThrow('bad detector name')
  })
})
