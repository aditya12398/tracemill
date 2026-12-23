import { describe, expect, test } from 'bun:test'

import { FactFixture } from '../fixtures/fact-fixture'
import type { FactSet } from './fact'
import { FactsDiff } from './facts-diff'

function withValue(set: FactSet, id: string, value: number | null): FactSet {
  return { ...set, facts: set.facts.map((f) => (f.id === id ? { ...f, value } : f)) }
}

describe('FactsDiff', () => {
  test('the same facts have no differences', () => {
    const { facts } = FactFixture.data()
    expect(FactsDiff.lines(facts!, facts!)).toEqual([])
  })

  test('each changed figure is one line, in catalogue order, saying not measured where there is no value', () => {
    const a = FactFixture.data().facts!
    const b = withValue(withValue(a, 'tasks.all', 27), 'tokens.output', null)
    expect(FactsDiff.lines(a, b)).toEqual(['tasks.all: 26 → 27', 'tokens.output: 192k → not measured'])
  })

  test('a different input stamp is reported, so a changed number can be traced to changed inputs', () => {
    const a = { ...FactFixture.data().facts!, stamp: { eventsHash: 'a'.repeat(64), eventCount: 1, versions: { rules: 1, rubric: 3, schema: 1, tool: '1.0.0' }, reportDate: 1 } }
    const b = { ...a, stamp: { ...a.stamp, eventsHash: 'b'.repeat(64), eventCount: 2 } }
    expect(FactsDiff.lines(a, b)).toEqual(['stamp.eventCount: 1 → 2', `stamp.eventsHash: ${'a'.repeat(64)} → ${'b'.repeat(64)}`])
  })
})
