import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { MistakeTrend } from '../../../hooks/process/analysis/mistake-trend'
import type { TaskProfile } from '../../../hooks/process/analysis/task-profiler'
import { ReportDigest } from './report-digest'
import { Shell, type ShellData } from './shell'
import { TrendView } from './trend-view'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'

const demo = DemoData.build()
const data = (): ShellData => ({ ...demo, truncated: null })
const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; navigator?: unknown }
let saved: [unknown, unknown, unknown]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
  g.location = { hash: '#overview' }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage] = saved
})

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const section = (d: ShellData): FakeNode | null => TrendView.section(d) as unknown as FakeNode | null
const titled = (root: FakeNode): FakeNode[] => all(root, (n) => n.nodeName === 'h3' && n.textContent === 'Are mistakes going down?')

const session = demo.events[0]!.session_id
const TITLE = 'Are mistakes going down?'

/** 10 tasks, oldest first: corrections fall from 3 to 0 a task, rework rises from 0 to 4, loops stay at 1 */
const falling = (): TaskProfile[] => Array.from({ length: 10 }, (_, i) => ({
  key: `k${i}`, session_id: session, task_id: `T${i}`, run_id: 'r', case: 'c', started: (i + 1) * 1000,
  harness: 'h', model: 'm', problem_class: 'bugfix', reason: '', request: '', finished: true, steps: 1,
  loops: 1, rework: i < 5 ? 0 : 4, detours: 1, stagesRecorded: true, corrections: i < 5 ? 3 : 0,
}) as TaskProfile)

const withProfiles = (profiles: TaskProfile[], tooFew = 5): ShellData => ({
  ...data(), profiles, config: { ...demo.config, thresholds: { ...demo.config.thresholds, tooFew } },
})

describe('mistake trend on the overview', () => {
  test('the whole app at the overview route shows the section last', () => {
    const root = new FakeDocument(['app']).createElement('div')
    Shell.render(root as unknown as HTMLElement, data())
    const overview = cls(root, 'overview')[0]!
    expect(titled(root).length).toBe(1)
    expect(overview.children.at(-1)!.attributes.class).toContain('trend')
  })

  test('shows the earlier and later counts, per task values, and coloured change words', () => {
    const root = new FakeDocument(['app']).createElement('div')
    const block = section(withProfiles(falling()))!
    root.appendChild(block!)
    expect(cls(root, 'trend-note')[0]!.textContent).toBe('Earlier 5 tasks against the 5 after them, oldest first. A small sample: read it as a hint, not proof.')
    const rows = cls(cls(root, 'trend-table')[0]!, 'trend-row')
    expect(rows.map((r) => cls(r, 'trend-name')[0]!.textContent)).toEqual(['Corrections', 'Loops', 'Rework'])
    const corrections = cls(rows[0]!, 'trend-change')[0]!
    expect(corrections.textContent).toBe('down, 15 to 0')
    expect(corrections.attributes.style).toContain('var(--success)')
    expect(cls(rows[2]!, 'trend-change')[0]!.attributes.style).toContain('var(--fail)')
    expect(cls(rows[1]!, 'trend-change')[0]!.attributes.style).toContain('var(--muted)')
  })

  test('too few tasks: the title and the reason, no table', () => {
    const block = section(withProfiles(falling(), 6))!
    expect(cls(block, 'trend-empty')[0]!.textContent).toBe('Too few tasks to say: each half needs 6.')
    expect(cls(block, 'trend-row').length).toBe(0)
  })

  test('no tasks: no section', () => {
    expect(section({ ...data(), events: [], profiles: [] })).toBeNull()
  })

  test('by problem type is a details block with one table per class that has enough tasks', () => {
    const block = section(withProfiles(falling()))!
    const details = cls(block, 'trend-types')[0]!
    expect(details.nodeName).toBe('details')
    expect(cls(details, 'trend-class').map((c) => c.textContent)).toEqual(['bugfix'])
  })

  test('no problem type block when no class has enough tasks', () => {
    const block = section(withProfiles(falling(), 6))!
    expect(cls(block, 'trend-types').length).toBe(0)
  })

  test('profiles only come from sessions in view', () => {
    const other = falling().map((p) => ({ ...p, session_id: 'elsewhere' }))
    expect(section(withProfiles(other))).toBeNull()
  })
})

describe('mistake trend in the report', () => {
  test('the same figures as the overview, after Setups compared', () => {
    const md = ReportDigest.markdown(withProfiles(falling()))
    const expected = MistakeTrend.of(falling(), 5).rows!
    expect(expected.map((r) => r.change)).toEqual(['down', 'same', 'up'])
    expect(md).toContain('## Are mistakes going down?')
    expect(md).toContain('| Per task | Earlier | Later | Change |')
    expect(md).toContain('| Corrections | 3.00 | 0.00 | down, 15 to 0 |')
    expect(md).toContain('| Loops | 1.00 | 1.00 | no clear change, 5 to 5 |')
    expect(md).toContain('| Rework | 0.00 | 4.00 | up, 0 to 20 |')
    expect(md.indexOf('## Are mistakes going down?')).toBeGreaterThan(md.indexOf('## Setups compared'))
    expect(md.indexOf('## Corrections')).toBeGreaterThan(md.indexOf('## Are mistakes going down?'))
  })

  test('lists each by-class measure that is not the same', () => {
    const md = ReportDigest.markdown(withProfiles(falling()))
    expect(md).toContain('- bugfix: corrections down, 15 to 0')
    expect(md).toContain('- bugfix: rework up, 0 to 20')
    expect(md).not.toContain('- bugfix: loops')
  })

  test('too few says so', () => {
    const md = ReportDigest.markdown(withProfiles(falling(), 6))
    expect(md).toContain('Too few tasks to say: each half needs 6.')
  })

  test('no tasks: the section is left out', () => {
    expect(ReportDigest.markdown({ ...data(), events: [], profiles: [] })).not.toContain(TITLE)
  })
})
