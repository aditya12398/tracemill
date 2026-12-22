import { expect, test } from 'bun:test'

import { HotspotRankCacheFile } from './hotspot-rank-cache-file'
import type { FileHotspot, HotspotReport } from './hotspot-types'

const file = (path: string, rank: number | null): FileHotspot => ({
  path, touches: 5, sessions: 3, tasks: 3, troubleEvents: 0, perTouch: 0, lowConfidence: rank === null, rank, agentTimeMs: 0, tokens: 0,
  breakdown: {} as FileHotspot['breakdown'],
})
const report = (ranked: number, low: number): HotspotReport => ({
  case_name: 'demo', window: 'all', generatedAt: 42, totalFiles: ranked + low, rankedFiles: ranked, signalsMissing: [],
  files: [...Array.from({ length: ranked }, (_, i) => file(`r${i}`, i + 1)), ...Array.from({ length: low }, (_, i) => file(`l${i}`, null))],
})

test('600 ranked files keep 500', () => {
  const c = HotspotRankCacheFile.build(report(600, 0))
  expect(Object.keys(c.files).length).toBe(500)
  expect(c.ranked).toBe(600)
  expect(c.files.r0).toEqual({ rank: 1, low: false })
})
test('2000 low-confidence files keep 1500', () => {
  const c = HotspotRankCacheFile.build(report(0, 2000))
  expect(Object.keys(c.files).length).toBe(1500)
  expect(c.files.l0).toEqual({ rank: null, low: true })
})
test('shape and version', () => {
  expect(HotspotRankCacheFile.build(report(2, 1))).toEqual({
    v: 1, case_name: 'demo', built: 42, ranked: 2, files: { r0: { rank: 1, low: false }, r1: { rank: 2, low: false }, l0: { rank: null, low: true } },
  })
})
test('an empty report gives an empty cache', () => {
  expect(HotspotRankCacheFile.build(report(0, 0))).toMatchObject({ ranked: 0, files: {} })
})
test('path sanitises the case name', () => {
  expect(HotspotRankCacheFile.path('/p', 'a/b c')).toBe('/p/hotspot-ranks/a_b_c.json')
})
