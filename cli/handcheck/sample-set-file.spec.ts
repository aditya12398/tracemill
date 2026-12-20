import { describe, expect, test } from 'bun:test'

import { SampleSetFile } from './sample-set-file'
import type { SampleSet } from './hand-check-types'

const set: SampleSet = {
  version: 1,
  detector: 'rework',
  drawn_at: 42,
  items: [{ id: 'a', text: 'hello', predicted: 'yes', expected: 'no' }],
}

describe('SampleSetFile', () => {
  test('serialize then parse round-trips', () => {
    const text = SampleSetFile.serialize(set)
    expect(text.endsWith('\n')).toBe(true)
    expect(SampleSetFile.parse(text)).toEqual(set)
  })

  test('bad input is refused with the exact errors', () => {
    expect(() => SampleSetFile.parse('not json')).toThrow('sample file is not valid JSON')
    expect(() => SampleSetFile.parse(JSON.stringify({ ...set, version: 2 }))).toThrow()
    const missing = { ...set, items: [{ id: 'a', text: 'x', predicted: 'yes' }] }
    expect(() => SampleSetFile.parse(JSON.stringify(missing))).toThrow('sample item 0 is malformed')
  })

  test('a __proto__ key does not pollute Object.prototype', () => {
    const text = '{"version":1,"detector":"rework","drawn_at":1,"items":[],"__proto__":{"polluted":true}}'
    const parsed = SampleSetFile.parse(text)
    expect(parsed.items).toEqual([])
    expect(({} as any).polluted).toBeUndefined()
  })
})
