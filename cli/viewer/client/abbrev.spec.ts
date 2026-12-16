import { describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'

describe('abbrev: only values of 10,000 and up are shortened', () => {
  test('below 10,000 the full number is shown with a thousands separator', () => {
    expect(GraphView.abbrev(0)).toBe('0')
    expect(GraphView.abbrev(950)).toBe('950')
    expect(GraphView.abbrev(1809)).toBe('1,809')
    expect(GraphView.abbrev(9999)).toBe('9,999')
  })

  test('from 10,000 up the value is shortened', () => {
    expect(GraphView.abbrev(10000)).toBe('10k')
    expect(GraphView.abbrev(38000)).toBe('38k')
    expect(GraphView.abbrev(2900000)).toBe('2.9M')
  })
})
