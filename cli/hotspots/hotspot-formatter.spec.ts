import { expect, test } from 'bun:test'

import { HotspotFormatter } from './hotspot-formatter'
import { HotspotRanker } from './hotspot-ranker'
import { session, StubSource, tally } from './hotspot-test-data'

function report(missing: string[] = []) {
  const src = new StubSource([
    session('a', { 'src/a.ts': tally(2, 2), 'low.ts': tally(1, 1) }),
    session('b', { 'src/a.ts': tally(2, 1) }),
    session('c', { 'src/a.ts': tally(1, 0) }),
  ], missing)
  return HotspotRanker.rank(src, 'demo', 'all', 0)
}

test('header, one line per file with counts, and a low confidence suffix', () => {
  const lines = HotspotFormatter.text(report(), 20)
  expect(lines[0]).toBe('Hotspots for demo (all): 1 ranked of 2 files')
  expect(lines[1]).toBe('#1 src/a.ts  0.6 per touch  (3 trouble in 5 touches, 3 sessions)  loops 3 rework 0 failed tests 0 tool errors 0 corrections 0')
  expect(lines[2]).toBe('#- low.ts  1 per touch  (1 trouble in 1 touches, 1 sessions)  loops 1 rework 0 failed tests 0 tool errors 0 corrections 0  low confidence')
  expect(lines.length).toBe(3)
})

test('the limit cuts the file lines', () => {
  expect(HotspotFormatter.text(report(), 1).length).toBe(2)
})

test('the Missing signals line appears only when needed', () => {
  expect(HotspotFormatter.text(report(), 20).some((l) => l.startsWith('Missing signals'))).toBe(false)
  expect(HotspotFormatter.text(report(['corrections']), 20).at(-1)).toBe('Missing signals: corrections')
})

test('json parses back with the evidence kept', () => {
  const parsed = JSON.parse(HotspotFormatter.json(report()))
  expect(parsed.files[0].breakdown.loops.evidence).toEqual(['step:e0', 'step:e1', 'step:e0'])
  expect(parsed.case_name).toBe('demo')
})
