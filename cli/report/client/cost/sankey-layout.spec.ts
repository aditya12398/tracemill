import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { CostFixture } from './cost-fixture'
import { CostFlows } from './cost-flows'
import { SankeyLayout } from './sankey-layout'

describe('SankeyLayout', () => {
  test('every node is at least 3 units tall, and the bands fill each node exactly', () => {
    // one tiny activity next to a huge one: 300M against 5 tokens
    const events = CostFixture.events([
      { id: 'a', name: 'big', stages: { Build: 300_000_000 }, finished: true, failing: false },
      { id: 'b', name: 'tiny', stages: { Ship: 5 }, finished: false, failing: true },
    ])
    const set = CostFlows.tokens(events, DEFAULT_CONFIG)
    const { nodes, bands } = SankeyLayout.of(set)
    for (const n of nodes) expect(n.h).toBeGreaterThanOrEqual(SankeyLayout.MIN)
    for (const n of nodes) {
      const out = bands.filter((b) => b.col === n.col && b.from === n.id).reduce((a, b) => a + b.ha, 0)
      const into = bands.filter((b) => b.col + 1 === n.col && b.to === n.id).reduce((a, b) => a + b.hb, 0)
      if (n.col < 2 && n.value > 0) expect(out).toBeCloseTo(n.h, 6)
      if (n.col > 0 && n.value > 0) expect(into).toBeCloseTo(n.h, 6)
    }
    for (const col of [0, 1, 2]) {
      const last = nodes.filter((n) => n.col === col).at(-1)!
      expect(last.y + last.h).toBeLessThanOrEqual(SankeyLayout.HEIGHT + 1e-6)
    }
  })
})
