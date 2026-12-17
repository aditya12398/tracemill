import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { CompareView } from './compare-view'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

let n = 0
/** active time is the gap before an event, so each run has its own clock and a first event to count from */
const clock: Record<string, number> = {}
const ev = (run: string, stage: string, ms: number, output = 0): ProcessEvent => {
  n += 1
  clock[run] = (clock[run] ?? 0) + ms
  return { v: 1, id: `e${n}`, ts: clock[run], run_id: run, session_id: run, task_id: 'T', case: 'c', stage, event_type: 'model_turn', raw_tool: '', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output, cache_read: 0, cache_write: 0 }, duration_ms: ms, commit_sha: '', source: 'live', approximate: false }
}
const events = [ev('r1', 'Explore', 0), ev('r2', 'Explore', 0), ev('r1', 'Explore', 100000, 1000), ev('r1', 'Plan', 50000), ev('r1', 'Test', 50000, 1000), ev('r2', 'Explore', 10000, 500), ev('r2', 'Test', 90000, 500)]
const g = globalThis as { document?: unknown; localStorage?: unknown }
let saved: [unknown, unknown]
beforeEach(() => {
  saved = [g.document, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
})
afterEach(() => {
  ;[g.document, g.localStorage] = saved
})

const all = (x: FakeNode, p: (y: FakeNode) => boolean): FakeNode[] => [...(p(x) ? [x] : []), ...x.children.flatMap((c) => all(c, p))]
const cls = (x: FakeNode, name: string): FakeNode[] => all(x, (y) => (y.attributes.class ?? '').split(' ').includes(name))
const render = (): FakeNode => {
  const into = new FakeDocument(['app']).createElement('div')
  new CompareView(new ViewState(), { events, config: DEFAULT_CONFIG }).render(into as unknown as HTMLElement)
  return into
}

describe('Compare reads as a comparison', () => {
  test('opens with a sentence saying how B did against A', () => {
    expect(cls(render(), 'compare-verdict')[0].textContent).toBe('B took 50% less active time than A and wrote 50% fewer tokens.')
  })

  test('says which colour is which and which way is better', () => {
    const root = render()
    expect(cls(root, 'compare-legend')[0].textContent).toContain('A shorter bar is better')
    expect(cls(root, 'compare-key').map((k) => k.textContent)).toEqual(['A', 'B'])
  })

  test('each total is a pair of bars with the difference in words', () => {
    const stat = cls(render(), 'compare-stat')[0]
    expect(cls(stat, 'bar').length).toBe(2)
    expect(cls(stat, 'compare-words')[0].textContent).toBe('B 1m 40s less')
  })

  test('the stages face each other, A on the left and B on the right, with the difference written out', () => {
    const rows = cls(render(), 'mirror-row')
    expect(rows.map((r) => cls(r, 'mirror-stage')[0].textContent)).toEqual(['Explore', 'Plan', 'Test'])
    expect(rows.map((r) => cls(r, 'mirror-diff')[0].textContent)).toEqual(['1m 30s less (-90%)', 'only in A', '40s more (+80%)'])
    expect(cls(rows[1], 'mirror-b')[0].textContent).toBe('not done')
  })

  test('the exact figures are one click away', () => {
    const details = cls(render(), 'compare-exact')[0]
    expect(details.nodeName).toBe('details')
    expect(cls(details, 'compare-table').length).toBe(1)
  })
})
