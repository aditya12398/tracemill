import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'
import { ViewState } from './state'
import { VariantsView } from './variants-view'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { Variants } from '../../../hooks/process/analysis/variants'

let n = 0
const ev = (task: string, tool: string, over: Partial<ProcessEvent> = {}): ProcessEvent => {
  n += 1
  return { id: `e${n}`, ts: n * 1000, run_id: 'r', session_id: 's', task_id: task, stage: 'Build', event_type: 'tool_call', raw_tool: tool, command_head: '', command_sub: '', file_paths: ['/a.ts'], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, ...over } as ProcessEvent
}
const task = (id: string, tools: string[]) => tools.map((t) => (t === 'stage' ? ev(id, '', { event_type: 'stage_move' }) : ev(id, t)))
const events = [
  ...task('A', ['Read', 'Edit', 'Grep']),
  ...task('B', ['stage', 'Read', 'Read', 'stage', 'Edit', 'Edit', 'Grep']),
  ...task('C', ['Read', 'Edit', 'Read', 'Edit', 'Read', 'Edit', 'Grep']),
  ...task('D', ['Edit', 'Read']),
]
const mapper = ActivityMapper.shared(DEFAULT_CONFIG.mapping)

describe('paths compared by their shape', () => {
  test('stage changes and back-to-back repeats, of one step or of a round, do not make a new path', () => {
    const v = Variants.of(TraceBuilder.build(events, 'task'), mapper, 'group', true)
    expect(v.map((x) => [x.path.join(' > '), x.count])).toEqual([['Read code > Edit code > Read code', 3], ['Edit code > Read code', 1]])
  })

  test('the exact path is still there for whoever asks', () => {
    expect(Variants.of(TraceBuilder.build(events, 'task'), mapper, 'group').length).toBe(4)
  })
})

describe('on screen', () => {
  const g = globalThis as { document?: unknown }
  let saved: unknown
  beforeEach(() => {
    saved = g.document
    g.document = new FakeDocument(['app'])
  })
  afterEach(() => {
    g.document = saved
  })
  const data = { events, config: DEFAULT_CONFIG }
  const all = (root: FakeNode, cls: string): FakeNode[] => [...(root.attributes.class === cls ? [root] : []), ...root.children.flatMap((c) => all(c, cls))]

  test('Variants groups them and says what it leaves out', () => {
    const into = new FakeDocument(['app']).createElement('div')
    new VariantsView(Object.assign(new ViewState(), { variantPaths: 'detailed' as const }), data).render(into as unknown as HTMLElement)
    expect(all(into, 'variant').length).toBe(2)
    expect(into.textContent).toContain('Stage changes and back-to-back repeats are left out when paths are compared.')
  })

  test('the graph names the same paths, so a picked one is found there', () => {
    const state = new ViewState()
    expect(GraphView.model(state, data).variants).toBe(2)
  })
})

describe('key steps', () => {
  const g = globalThis as { document?: unknown }
  let saved: unknown
  beforeEach(() => {
    saved = g.document
    g.document = new FakeDocument(['app'])
  })
  afterEach(() => {
    g.document = saved
  })

  const test_ = (id: string) => ev(id, 'Bash', { command_head: 'bun', command_sub: 'test' })
  const commit = (id: string) => ev(id, '', { event_type: 'commit' })
  const work = [
    ...task('A', ['Read', 'Edit', 'Grep']), test_('A'), commit('A'),
    ...task('B', ['Edit', 'Read']), test_('B'), ...task('B', ['Write']), test_('B'), commit('B'),
    ...task('C', ['Read', 'Grep']),
  ]
  const data = { events: work, config: DEFAULT_CONFIG }
  const all = (root: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
  const rows = (root: FakeNode): string[] => all(root, (x) => (x.attributes.class ?? '').split(' ')[0] === 'variant-path').map((x) => x.textContent)
  const render = (state = new ViewState()) => {
    const into = new FakeDocument(['app']).createElement('div')
    new VariantsView(state, data).render(into as unknown as HTMLElement)
    return into
  }
  const pick = (root: FakeNode, name: string) => all(root, (x) => x.attributes['data-control'] === `paths:${name}`)[0]

  test('only changing, testing and committing count', () => {
    expect(Variants.key(TraceBuilder.build(work, 'task'), mapper).map((v) => [v.path.join(' > '), v.count])).toEqual([[ '', 1], ['Change > Test > Commit', 2]].sort((a, b) => (b[1] as number) - (a[1] as number)))
  })

  test('is what Variants shows first, with a task that did none of them named as such', () => {
    const root = render()
    expect(rows(root)).toEqual(['Change › Test › Commit', 'No change, test or commit'])
    expect(pick(root, 'key').attributes['aria-pressed']).toBe('true')
  })

  test('the detailed paths are one switch away, and stay chosen', () => {
    const state = new ViewState()
    const root = render(state)
    pick(root, 'detailed').dispatch('click')
    expect(rows(root).some((p) => p.includes('Read code'))).toBe(true)
    expect(rows(render(state))).toEqual(rows(root))
    pick(root, 'key').dispatch('click')
    expect(rows(root)).toEqual(['Change › Test › Commit', 'No change, test or commit'])
  })

  test('a key path, which the graph cannot draw, offers no link to it', () => {
    const root = render()
    all(root, (x) => (x.attributes.class ?? '').split(' ')[0] === 'variant')[0].dispatch('click')
    expect(all(root, (x) => (x.attributes.class ?? '').includes('variant-show'))).toEqual([])
  })
})
