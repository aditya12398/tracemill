import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { EventExport } from './event-export'

const ev = (over: Partial<ProcessEvent>): ProcessEvent => ({
  id: 'e', ts: Date.UTC(2026, 11, 2, 10), session_id: 's', task_id: 'T', stage: 'Build', event_type: 'tool_call', raw_tool: 'Read',
  command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: 'secret words', outcome: { status: 'ok' }, ...over,
}) as ProcessEvent

describe('CSV', () => {
  test('one row per event, in time order, with the task as the case', () => {
    const [head, first, second] = EventExport.csv([ev({ ts: Date.UTC(2026, 11, 3) }), ev({ actor: { kind: 'agent', agent_type: 'verifier' } })], DEFAULT_CONFIG).split('\n')
    expect(head).toBe('case,activity,timestamp,actor,stage,outcome,task_ending')
    expect(first).toBe('s/T,Read code/Read,2026-12-02T10:00:00.000Z,verifier,Build,ok,none')
    expect(second).toContain('2026-12-03')
  })

  test('leaves what was said out unless asked for it', () => {
    expect(EventExport.csv([ev({})], DEFAULT_CONFIG)).not.toContain('secret words')
    const withText = EventExport.csv([ev({})], DEFAULT_CONFIG, true)
    expect(withText.split('\n')[0].endsWith(',text')).toBe(true)
    expect(withText).toContain('secret words')
  })

  test('quotes what needs quoting, and keeps a spreadsheet from running it', () => {
    const csv = EventExport.csv([ev({ intent: '=HYPERLINK("x"),\nmore', stage: '+1' })], DEFAULT_CONFIG, true)
    expect(csv).toContain(`"'=HYPERLINK(""x""),\nmore"`)
    expect(csv).toContain(",'+1,")
  })
})

describe('XES', () => {
  test('one trace per task, one event per step', () => {
    const xes = EventExport.xes([ev({}), ev({ task_id: 'U' }), ev({})], DEFAULT_CONFIG)
    expect(xes.startsWith('<?xml')).toBe(true)
    expect(xes.match(/<trace>/g)!.length).toBe(2)
    expect(xes.match(/<event>/g)!.length).toBe(3)
    expect(xes).toContain('<string key="concept:name" value="Read code/Read"/>')
    expect(xes).toContain('<date key="time:timestamp" value="2026-12-02T10:00:00.000Z"/>')
    expect(xes).not.toContain('secret words')
  })

  test('escapes what would break the file', () => {
    const xes = EventExport.xes([ev({ intent: 'a <b> & "c" \u0001' })], DEFAULT_CONFIG, true)
    expect(xes).toContain('value="a &lt;b&gt; &amp; &quot;c&quot; "')
  })
})
