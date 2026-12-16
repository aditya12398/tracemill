import { expect, test } from 'bun:test'

import { CompareView } from './compare-view'
import { Shell, type ShellData } from './shell'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

function ev(caseName: string, run: string, ts: number): ProcessEvent {
  return {
    v: 1, id: `${run}:${ts}`, ts, run_id: run, session_id: 's', task_id: 'T-1', case: caseName, stage: 'Plan+build', event_type: 'tool_call',
    raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
  }
}

const base: ShellData = { caseName: 'app', events: [ev('app', 'r1', 1_000)], config: DEFAULT_CONFIG, truncated: null }

test('without --compare the compare data is the log itself', () => {
  expect(Shell.compareEvents(base)).toEqual(base.events)
})

test('with --compare the second case adds its runs to the compare choices', () => {
  const data: ShellData = { ...base, other: { caseName: 'app2', events: [ev('app2', 'r9', 2_000)] } }
  const labels = CompareView.runs(Shell.compareEvents(data)).map((r) => r.id)
  expect(labels).toEqual(['r1', 'r9'])
})

test('the graph still shows the first case only', () => {
  const data: ShellData = { ...base, other: { caseName: 'app2', events: [ev('app2', 'r9', 2_000)] } }
  expect(data.events.map((e) => e.case)).toEqual(['app'])
})
