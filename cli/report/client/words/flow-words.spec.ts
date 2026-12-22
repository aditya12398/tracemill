import { describe, expect, test } from 'bun:test'
import { FlowText } from './flow-words'

describe('FlowText fail callout', () => {
  test('says Claude keeps going back only when most failures were followed by an edit', () => {
    expect(FlowText.failCalloutTitle(8, 32, 1)).toBe('Tests fail in 25% of runs.')
    expect(FlowText.failCalloutTitle(8, 32, 5)).toBe('Tests fail in 25% of runs, and Claude keeps going back to edit.')
  })
  test('singular and plural runs read correctly', () => {
    expect(FlowText.failCalloutDetail(8, 31, 26, 1)).toBe('8 of 31 runs failed (26%). After 1 test run, Claude went straight back to editing.')
    expect(FlowText.failCalloutDetail(8, 31, 26, 3)).toContain('After 3 test runs,')
    expect(FlowText.failCalloutDetail(8, 31, 26, 0)).toBe('8 of 31 runs failed (26%).')
  })
})
