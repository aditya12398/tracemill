import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../fixtures/report-fixture'
import { EvidenceModel } from './evidence-model'
import { ProblemsFindingsPage } from './problems-findings-page'
import type { PageContext } from './page-registry'
import { ReportState } from './report-state'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.location = { hash: '#problems/evidence' }
  g.localStorage = { getItem: () => null, setItem: () => {} }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function ctxFor(events = makeReportFixture().events): PageContext {
  const data = makeReportFixture({ events })
  return {
    data,
    events,
    route: { tab: 'problems', section: 'evidence' },
    state: new ReportState(),
    navigate: () => {},
    rerender: () => {},
  }
}

/** the count the old Findings page shows on its "All" pill, rendered from the same events */
function oldAllCount(ctx: PageContext): number {
  const host = (g.document as FakeDocument).createElement('div')
  ProblemsFindingsPage.render(host as unknown as HTMLElement, { ...ctx, route: { tab: 'problems', section: 'findings' } })
  const pill = all(host, (n) => n.nodeName === 'button' && n.textContent.startsWith('All '))[0]
  return Number(pill.textContent.replace('All ', ''))
}

describe('EvidenceModel', () => {
  test('items has the same count the old Findings page shows on All', () => {
    const ctx = ctxFor()
    expect(EvidenceModel.items(ctx).length).toBe(oldAllCount(ctx))
  })

  test('items are newest first and each has a kind, group, rule and session', () => {
    const items = EvidenceModel.items(ctxFor())
    expect(items.length).toBeGreaterThan(0)
    for (let i = 1; i < items.length; i++) expect(items[i - 1].time).toBeGreaterThanOrEqual(items[i].time)
    for (const item of items) {
      expect(item.kind.length).toBeGreaterThan(0)
      expect(item.group.length).toBeGreaterThan(0)
      expect(item.ruleId).toBe(item.kind)
      expect(typeof item.sessionId).toBe('string')
    }
  })

  test('groups start with All and the counts sum to the total', () => {
    const items = EvidenceModel.items(ctxFor())
    const groups = EvidenceModel.groups(items)
    expect(groups[0]).toEqual({ label: 'All', count: items.length })
    const rest = groups.slice(1)
    expect(rest.reduce((n, g) => n + g.count, 0)).toBe(items.length)
    for (const grp of rest) expect(items.filter((i) => i.group === grp.label).length).toBe(grp.count)
  })

  test('groups use the filter labels for friction kinds and the flag kinds the old page maps', () => {
    const labels = EvidenceModel.groups(EvidenceModel.items(ctxFor())).map((g) => g.label)
    for (const label of labels) {
      expect(['All', 'Blocked', 'Rework', 'Repeated failing steps', 'Off track', 'High cost', 'Deviation', 'Context break', 'User wait', 'Idle wait', 'Rough handoff']).toContain(label)
    }
  })

  test('groups is empty apart from All when there are no items', () => {
    expect(EvidenceModel.groups([])).toEqual([{ label: 'All', count: 0 }])
  })

  test('rule returns what it checks and an example for a rule that fired, null otherwise', () => {
    const ctx = ctxFor()
    const first = EvidenceModel.items(ctx)[0]
    const info = EvidenceModel.rule(ctx, first.ruleId)
    expect(info).not.toBeNull()
    expect(info!.id).toBe(first.ruleId)
    expect(info!.checks.length).toBeGreaterThan(0)
    expect(info!.example).toContain(first.reason)
    expect(EvidenceModel.rule(ctx, 'no-such-rule')).toBeNull()
  })
})
