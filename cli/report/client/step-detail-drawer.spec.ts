import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { StepDetailDrawer } from './step-detail-drawer'
import type { FlowStepSummary } from './work-flow-model'

const g = globalThis as { document?: unknown }
let savedDoc: unknown

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]

function makeStep(overrides: Partial<FlowStepSummary> = {}): FlowStepSummary {
  const failedItems = Array.from({ length: 14 }, (_, i) => ({
    id: `ev-${i}`,
    command: 'pytest -q',
    reason: i === 0 ? 'rounding off by one cent' : i === 1 ? 'same test, third run' : `failure ${i + 1}`,
    session: 'S3',
    time: `09:${String(40 + (i % 20)).padStart(2, '0')}`,
  }))
  return {
    id: 'Runs tests',
    label: 'Runs tests',
    count: 96,
    avgMs: 11_000,
    totalMs: 96 * 11_000,
    timeShare: 0.43,
    level: 'high',
    failed: 14,
    loops: 3,
    tokensOut: 41_000,
    events: [],
    intents: ['Run the tests', 'Verify checkout rounding'],
    failedItems,
    paths: [
      { path: 'Edits code → Runs tests → Fixes', count: 39 },
      { path: 'Edits code → Runs tests → Commits', count: 21 },
    ],
    findings: [{ id: 'f-1', kind: 'loop', text: 'Repeated test failure loop' }],
    ...overrides,
  }
}

beforeEach(() => {
  savedDoc = g.document
  g.document = new FakeDocument(['host'])
})

afterEach(() => {
  g.document = savedDoc
})

describe('StepDetailDrawer', () => {
  test('renders header, 3 stats, 4 expandable sections, and primary CTA link', () => {
    const host = (g.document as FakeDocument).createElement('div')
    let closed = false
    StepDetailDrawer.render(host as unknown as HTMLElement, makeStep(), () => { closed = true })

    expect(host.textContent).toContain('Runs tests')
    expect(host.textContent).toContain('96 runs · 14 failed (15%) · looped 3 times')
    expect(host.textContent).toContain('96')
    expect(host.textContent).toContain('Events')
    expect(host.textContent).toContain('11s')
    expect(host.textContent).toContain('Average time')
    expect(host.textContent).toContain('41k')
    expect(host.textContent).toContain('Tokens out')

    const toggles = all(host, (n) => n.attributes['data-section-toggle'] !== undefined)
    expect(toggles.length).toBe(4)
    expect(toggles[0].textContent).toContain('What it was trying to do')
    expect(toggles[0].attributes['aria-expanded']).toBe('false')
    expect(toggles[1].textContent).toContain('Failed or repeated (14)')
    expect(toggles[1].attributes['aria-expanded']).toBe('true')
    expect(toggles[2].textContent).toContain('Paths through this step')
    expect(toggles[2].attributes['aria-expanded']).toBe('false')
    expect(toggles[3].textContent).toContain('Findings')
    expect(toggles[3].attributes['aria-expanded']).toBe('false')

    const failedRows = all(host, (n) => n.attributes['data-failed-row'] !== undefined)
    expect(failedRows.length).toBe(3)
    expect(host.textContent).toContain('Show all 14 ›')

    const showAllBtn = all(host, (n) => n.attributes['data-control'] === 'show-all-failed')[0]
    showAllBtn.dispatch('click')
    expect(all(host, (n) => n.attributes['data-failed-row'] !== undefined).length).toBe(14)

    const cta = all(host, (n) => n.nodeName === 'a' && n.textContent === 'Open the 96 events')[0]
    expect(cta).toBeDefined()
    expect(cta.attributes.href).toBe('#work/tasks?step=Runs%20tests')

    expect(host.textContent).toContain('Click another box to switch. Click the background to go back to the summary.')
    expect(all(host, (n) => n.attributes['data-evidence-meaning'] !== undefined).length).toBeGreaterThanOrEqual(5)

    const closeBtn = all(host, (n) => n.attributes['data-control'] === 'close-step-detail')[0]
    closeBtn.dispatch('click')
    expect(closed).toBe(true)
  })

  test('starts Failed or repeated (0) collapsed and shows calm message when expanded', () => {
    const host = (g.document as FakeDocument).createElement('div')
    StepDetailDrawer.render(
      host as unknown as HTMLElement,
      makeStep({ id: 'Reads code', label: 'Reads code', failed: 0, loops: 0, failedItems: [], count: 12 }),
      () => {},
    )

    const failedToggle = all(host, (n) => n.attributes['data-section-toggle'] === 'failed')[0]
    expect(failedToggle.textContent).toContain('Failed or repeated (0)')
    expect(failedToggle.attributes['aria-expanded']).toBe('false')

    failedToggle.dispatch('click')
    const reopened = all(host, (n) => n.attributes['data-section-toggle'] === 'failed')[0]
    expect(reopened.attributes['aria-expanded']).toBe('true')
    expect(host.textContent).toContain('No failed or repeated events in this step.')
  })

  test('renders hostile HTML strings strictly as text nodes', () => {
    const hostile = '<img src=x onerror=alert(1)><script>boom()</script>'
    const host = (g.document as FakeDocument).createElement('div')
    StepDetailDrawer.render(
      host as unknown as HTMLElement,
      makeStep({
        label: hostile,
        intents: [hostile],
        failedItems: [{ id: 'x1', command: hostile, reason: hostile, session: 'S1', time: '01:02' }],
        findings: [{ id: 'fn1', kind: 'error', text: hostile }],
      }),
      () => {},
    )

    expect(all(host, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(all(host, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(host.textContent).toContain(hostile)
  })

  test('no tokens logged on the step reads "not measured", never 0', () => {
    const host = (g.document as FakeDocument).createElement('div')
    StepDetailDrawer.render(host as unknown as HTMLElement, makeStep({ tokensOut: 0 }), () => {})
    const stat = all(host, (n) => n.attributes['data-evidence-meaning'] === 'step-detail-stats')[0]!.children[2]!
    expect(stat.textContent).toBe('not measuredTokens out')
  })
})
