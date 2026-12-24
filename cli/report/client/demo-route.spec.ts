import { expect, test } from 'bun:test'

import type { ReportData } from '../report-data'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DemoRoute } from './demo-route'
import { ReportRouter } from './report-router'

const at = (hash: string, over: Partial<ReportData> = {}) => DemoRoute.apply(ReportRouter.parse(hash), makeReportFixture(over))

test('in the demo, the pages that are not built yet open on the labelled sample', () => {
  for (const page of ['growth', 'process', 'stage']) expect(at(`#problems/${page}`, { demo: true }).query).toEqual({ sample: '1' })
  // an old address opens the same page
  expect(at('#harness/growth', { demo: true })).toEqual({ tab: 'problems', section: 'growth', query: { sample: '1' } })
})

test('the rest of the address is kept', () => {
  expect(at('#problems/stage/2?more=method', { demo: true })).toEqual({ tab: 'problems', section: 'stage', id: '2', query: { more: 'method', sample: '1' } })
})

test('pages that are built keep the demo project’s own numbers', () => {
  for (const hash of ['#overview', '#problems/mistakes', '#problems/evidence', '#work/cost']) expect(at(hash, { demo: true }).query?.sample).toBeUndefined()
})

test('a report of real work never opens on made-up numbers', () => {
  for (const page of ['growth', 'process', 'stage']) expect(at(`#problems/${page}`).query).toBeUndefined()
})
