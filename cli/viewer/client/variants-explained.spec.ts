import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { VariantsView } from './variants-view'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

let n = 0
const ev = (task: string, tool: string, over: Partial<ProcessEvent> = {}): ProcessEvent => {
  n += 1
  return { v: 1, id: `e${n}`, ts: n * 1000, run_id: 'r', session_id: 's', task_id: task, case: 'c', stage: 'Build', event_type: 'tool_call', raw_tool: tool, command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false, ...over } as ProcessEvent
}
const prompt = (task: string, intent: string) => ev(task, '', { event_type: 'user_prompt', intent })
const edit = (task: string) => ev(task, 'Edit')
const run = (task: string) => ev(task, 'Bash', { command_head: 'bun', command_sub: 'test' })
const events = [
  prompt('A', 'Add card payments'), edit('A'), run('A'), edit('A'), run('A'),
  prompt('B', 'Fix rounding'), edit('B'), run('B'), edit('B'), run('B'),
  prompt('C', 'Rename the button'), edit('C'), run('C'), run('C'),
]
const g = globalThis as { document?: unknown }
let saved: unknown
beforeEach(() => {
  saved = g.document
  g.document = new FakeDocument(['app'])
})
afterEach(() => {
  g.document = saved
})

const all = (x: FakeNode, p: (y: FakeNode) => boolean): FakeNode[] => [...(p(x) ? [x] : []), ...x.children.flatMap((c) => all(c, p))]
const cls = (x: FakeNode, name: string): FakeNode[] => all(x, (y) => (y.attributes.class ?? '').split(' ').includes(name))
const render = (): FakeNode => {
  const into = new FakeDocument(['app']).createElement('div')
  new VariantsView(new ViewState(), { events, config: DEFAULT_CONFIG }).render(into as unknown as HTMLElement)
  return into
}

describe('Variants explains itself', () => {
  test('says what a task and a path are', () => {
    expect(cls(render(), 'variants-what')[0].textContent).toContain('A task starts at your prompt')
  })

  test('each path shows a task that took it, and opens to all of them', () => {
    const tasks = cls(render(), 'variant-tasks')[0]
    expect(tasks.nodeName).toBe('details')
    expect(tasks.children[0].textContent).toBe('e.g. “Add card payments”')
    expect(all(tasks, (x) => x.nodeName === 'a').map((a) => a.textContent)).toEqual(['Add card payments', 'Fix rounding', 'Rename the button'])
  })

  test('rework is a column of the table, not a list under it', () => {
    const root = render()
    expect(cls(root, 'variants-head')[0].textContent).toContain('Went round again')
    expect(cls(root, 'variant-again').length).toBe(cls(root, 'variant').length)
    expect(cls(root, 'flag').length).toBe(0)
  })

  test('a task that only ran the tests again is told apart from one that changed code in between', () => {
    expect(cls(render(), 'variant-again').map((x) => x.textContent)).toEqual(['fix, test again in 2 tasks · tests rerun in 1 task'] /* a count of tasks, said as tasks, so it is not read as runs */)
  })
})
