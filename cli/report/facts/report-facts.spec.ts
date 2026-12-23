import { describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../fixtures/report-fixture'
import { WorkFlowModel } from '../client/work-flow-model'
import schema from './facts.schema.json'
import { FactCatalogue } from './fact-catalogue'
import { FactFormat } from './fact-format'
import { FactStamp } from './fact-stamp'
import { FactTemplate } from './fact-template'
import { ReportFacts } from './report-facts'
import { SchemaValidator, type SchemaNode } from './schema-validator'

const data = makeReportFixture()
const facts = ReportFacts.compute(ReportFacts.inputOf(data, data.events))
const byId = ReportFacts.byId(facts)

describe('ReportFacts', () => {
  test('every catalogue row gives exactly one fact, in catalogue order, carrying its rule, base and unit', () => {
    expect(facts.map((f) => f.id)).toEqual(FactCatalogue.ENTRIES.map((e) => e.id))
    for (const f of facts) {
      const e = FactCatalogue.entry(f.id)
      expect([f.rule, f.base, f.unit, f.template]).toEqual([e.rule, e.base, e.unit, e.template])
    }
  })

  test('the loop share is the work flow model figure, measured against step time, and thinking against all time', () => {
    const flow = WorkFlowModel.build(data.events, data.config)
    expect(byId.get('time.loopShare')!.value).toBe(flow.loopBand!.sharePct)
    expect(byId.get('time.loopShare')!.base).toBe('agentStepTime')
    expect(byId.get('time.thinkingShare')!.base).toBe('allTime')
  })

  test('the paths total and the task count are one number: tasks.committed is counted over every task', () => {
    expect(byId.get('tasks.committed')!.n).toBe(byId.get('tasks.all')!.value!)
  })

  test('nothing recorded is not measured, never 0', () => {
    const empty = ReportFacts.compute(ReportFacts.inputOf({ ...data, failureModes: [], failures: { ...data.failures, total: 0 }, judge: { ...data.judge, active: '', answers: undefined }, score: null }, []))
    const m = ReportFacts.byId(empty)
    for (const id of ['calls.failedPct', 'tokens.output', 'time.loopShare', 'time.thinkingShare', 'tests.runs', 'judge.checked', 'tasks.scored'] as const) {
      expect(m.get(id)!.value).toBeNull()
      expect(FactFormat.figure(m.get(id)!)).toBe('not measured')
    }
  })

  test('the same events give the same facts', () => {
    const again = ReportFacts.compute(ReportFacts.inputOf(data, [...data.events]))
    expect(JSON.stringify(again)).toBe(JSON.stringify(facts))
  })
})

describe('FactTemplate', () => {
  test('fills figures and names the base in the words around them', () => {
    const text = FactTemplate.plain('{time.loopShare} of the agent\'s step time', byId)
    expect(text).toBe(`${byId.get('time.loopShare')!.value}% of the agent's step time`)
  })

  test('a template naming a fact that does not exist throws, so no page can show a made-up figure', () => {
    expect(() => FactTemplate.plain('{made.up}', byId)).toThrow('unknown fact made.up')
  })
})

describe('facts.json', () => {
  const set = FactStamp.set(facts, FactStamp.of(data.events, Date.UTC(2026, 11, 23)))

  test('a built set validates against facts.schema.json', () => {
    expect(SchemaValidator.errors(JSON.parse(JSON.stringify(set)), schema as SchemaNode)).toEqual([])
  })

  test('the validator refuses a fact with no base, an unknown unit and an extra field', () => {
    const bad = JSON.parse(JSON.stringify(set))
    delete bad.facts[0].base
    bad.facts[1].unit = 'furlongs'
    bad.extra = 1
    const errors = SchemaValidator.errors(bad, schema as SchemaNode)
    expect(errors).toContain('$.facts[0].base: missing')
    expect(errors.some((e) => e.startsWith('$.facts[1].unit: must be one of'))).toBe(true)
    expect(errors).toContain('$.extra: not allowed')
  })

  test('the stamp is the same for the same events in any order and key order, and changes when an event changes', () => {
    const a = FactStamp.of(data.events, 1)
    const reordered = [...data.events].reverse().map((e) => Object.fromEntries(Object.entries(e).reverse()) as typeof e)
    expect(FactStamp.of(reordered, 1).eventsHash).toBe(a.eventsHash)
    const changed = data.events.map((e, i) => (i === 0 ? { ...e, duration_ms: e.duration_ms + 1 } : e))
    expect(FactStamp.of(changed, 1).eventsHash).not.toBe(a.eventsHash)
    expect(a.versions.rules).toBe(FactCatalogue.RULES_VERSION)
  })
})

describe('steps with a problem', () => {
  test('a step that two patterns flag counts once', () => {
    const d = makeReportFixture()
    const [m1, m2] = d.failureModes
    d.failureModes = [
      { ...m1!, count: 3, stepIds: ['s:1', 's:2', 's:3'] },
      { ...m2!, count: 2, stepIds: ['s:3', 's:4'] },
    ]
    const f = ReportFacts.byId(ReportFacts.compute(ReportFacts.inputOf(d, d.events)))
    expect(f.get('findings.total')!.value).toBe(4)
  })
})
