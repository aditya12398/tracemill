import { describe, expect, test } from 'bun:test'

import { ContrastCheck } from './contrast-check'
import { Theme } from '../../viewer/client/theme'

describe('ContrastCheck', () => {
  test('computes known black on white contrast as 21:1', () => {
    expect(ContrastCheck.ratio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(ContrastCheck.ratio('#ffffff', '#ffffff')).toBeCloseTo(1, 2)
  })

  test('dark muted token matches board 27 (#a89e8e)', () => {
    expect(Theme.DARK.muted.toLowerCase()).toBe('#a89e8e')
  })

  test('light and dark primary text pairs meet WCAG AA 4.5:1', () => {
    expect(ContrastCheck.ratio('#2d2926', '#f6f1e7')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#2d2926', '#fbf8f1')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#2f4b6e', '#f6f1e7')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#fffdf8', '#2f4b6e')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#ede6d8', '#1f1c19')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#ede6d8', '#27231f')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#a89e8e', '#1f1c19')).toBeGreaterThanOrEqual(4.5)
    expect(ContrastCheck.ratio('#8fb3de', '#1f1c19')).toBeGreaterThanOrEqual(4.5)
  })

  test('measures muted and status pairs accurately', () => {
    expect(ContrastCheck.ratio('#7a6f63', '#f6f1e7')).toBeGreaterThan(4.0)
    expect(ContrastCheck.ratio('#c8432b', '#f6f1e7')).toBeGreaterThan(4.0)
    expect(ContrastCheck.ratio('#6f8240', '#f6f1e7')).toBeGreaterThan(3.5)
    expect(ContrastCheck.ratio('#e8705a', '#1f1c19')).toBeGreaterThan(4.5)
    expect(ContrastCheck.ratio('#a9bf70', '#1f1c19')).toBeGreaterThan(4.5)
  })
})
