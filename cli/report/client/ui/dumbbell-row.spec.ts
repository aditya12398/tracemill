import { afterEach, beforeEach, expect, test } from 'bun:test'

import { FakeDocument, type FakeNode } from '../../../viewer/fixtures/fake-dom'
import { DumbbellRow } from './dumbbell-row'

const g = globalThis as { document?: unknown }
let saved: unknown
beforeEach(() => { saved = g.document; g.document = new FakeDocument([]) })
afterEach(() => { g.document = saved })

const dots = (n: FakeNode): FakeNode[] => [
  ...((n.attributes.class ?? '').startsWith('tm-db-dot') ? [n] : []),
  ...n.children.flatMap(dots),
]

test('when A and B sit at the same place, A is drawn as a ring around B so neither hides the other', () => {
  const row = DumbbellRow.render({ label: 'Finish rate', a: 1, b: 1, aText: '100%', bText: '100%', max: 1.25, verdict: 'same', verdictText: '0 points' }) as unknown as FakeNode
  expect(dots(row).map((d) => d.attributes.class)).toEqual(['tm-db-dot a ring', 'tm-db-dot b'])
})

test('apart, both are plain dots', () => {
  const row = DumbbellRow.render({ label: 'Steps', a: 1, b: 3, aText: '1', bText: '3', max: 4, verdict: 'worse', verdictText: '200% more' }) as unknown as FakeNode
  expect(dots(row).map((d) => d.attributes.class)).toEqual(['tm-db-dot a', 'tm-db-dot b'])
})
