import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import type { ViewerData } from './graph-view'
import { ViewState } from './state'
import { VariantsView } from './variants-view'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

function ev(task: string, ts: number, tool: string): ProcessEvent {
  return {
    v: 1, id: `e:${ts}:${task}`, ts, run_id: 'r1', session_id: 's1', task_id: task, case: 'c', stage: 'Build',
    event_type: 'tool_call', raw_tool: tool, command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' },
    intent: '', outcome: { status: 'ok' }, tokens: { input: 1, output: 2, cache_read: 0, cache_write: 3 },
    duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
  }
}

const events = [ev('T1', 0, 'A'), ev('T1', 1000, 'B'), ev('T2', 0, 'A'), ev('T2', 1000, 'C'), ev('T3', 0, 'A'), ev('T3', 1000, 'C')]
const data: ViewerData = { events, config: DEFAULT_CONFIG }

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

const g = globalThis as { document?: unknown }
let saved: unknown
beforeEach(() => {
  saved = g.document
  g.document = new FakeDocument(['app'])
})
afterEach(() => {
  g.document = saved
})

describe('variants list', () => {
  test('it has column headings: path, tasks, mean time, rework, endings', () => {
    const into = new FakeDocument(['app']).createElement('div')
    new VariantsView(Object.assign(new ViewState(), { variantPaths: 'detailed' as const }), data).render(into as unknown as HTMLElement)
    const head = all(into, (n) => n.attributes.class === 'variants-head')[0]
    expect(all(head, (n) => n.nodeName === 'span').map((n) => n.textContent)).toEqual(['Path, and a task that took it', 'Tasks', 'Mean time', 'Went round again', 'How they ended'])
  })

  test('a selected row offers a link to the graph; no row selected offers none', () => {
    const state = Object.assign(new ViewState(), { variantPaths: 'detailed' as const })
    const into = new FakeDocument(['app']).createElement('div')
    new VariantsView(state, data).render(into as unknown as HTMLElement)
    expect(all(into, (n) => (n.attributes.class ?? '').includes('variant-show')).length).toBe(0)
    all(into, (n) => n.attributes.class === 'variant')[0].dispatch('click')
    const link = all(into, (n) => (n.attributes.class ?? '').includes('variant-show'))
    expect(link.length).toBe(1)
    expect(link[0].attributes.href).toBe('#graph')
    expect(link[0].textContent).toBe('Show this path on the graph')
  })
})
