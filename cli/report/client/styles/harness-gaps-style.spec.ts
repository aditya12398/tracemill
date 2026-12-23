import { expect, test } from 'bun:test'
import { HARNESS_GAPS_STYLE } from './harness-gaps-style'

test('a filled gaps bar never wears the empty-track colour, so a bar never reads as an empty track', () => {
  const fills = HARNESS_GAPS_STYLE.match(/\.tm-gaps-bar\.\w+ \{ background: [^;]+;/g) ?? []
  expect(fills.length).toBe(3)
  for (const f of fills) expect(f).not.toContain('var(--track)')
})
