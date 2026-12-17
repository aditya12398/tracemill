import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const ev = (n: number, over: Partial<ProcessEvent>): ProcessEvent => ({
  v: 1, id: `s:${n}`, ts: n * 1000, run_id: 'r', session_id: 's', task_id: 'T-1', case: 'c', stage: 'Build', event_type: 'tool_call', raw_tool: 'Bash',
  command_head: 'pytest', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
  tokens: { input: 0, output: 1, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false, ...over,
})
// a failed run, then only the test is changed: one Off track finding on events 2 and 3
const events = [
  ev(1, { event_type: 'user_prompt', raw_tool: '', command_head: '', prompt_tag: 'new_request', intent: 'fix it' }),
  ev(2, { outcome: { status: 'fail' } }),
  ev(3, { raw_tool: 'Edit', command_head: '', file_paths: ['tests/test_a.py'] }),
]

const g = globalThis as { document?: unknown; location?: unknown; window?: unknown }
let saved: unknown[]
beforeEach(() => {
  saved = [g.document, g.location, g.window]
  g.document = new FakeDocument([])
  g.window = undefined
})
afterEach(() => {
  ;[g.document, g.location, g.window] = saved
})

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const cls = (n: FakeNode, name: string): FakeNode[] => all(n, (x) => (x.attributes.class ?? '').split(' ').includes(name))
const app = (hash: string): FakeNode => {
  g.location = { hash }
  const root = new FakeDocument(['app']).createElement('div')
  const data: ShellData = { caseName: 'c', events, config: DEFAULT_CONFIG, truncated: null }
  Shell.render(root as unknown as HTMLElement, data)
  return root
}

describe('a finding names its events', () => {
  test('on the Overview', () => {
    expect(cls(app('#overview'), 'attention-events').map((x) => x.textContent)).toContain('events 2, 3')
  })

  test('in the Flags detail', () => {
    const line = cls(app('#flags'), 'finding-events')[0]!
    expect(line.textContent).toContain('event 2')
    expect(line.textContent).toContain('event 3')
  })
})
