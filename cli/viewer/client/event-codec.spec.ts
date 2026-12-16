import { describe, expect, test } from 'bun:test'

import { EventCodec } from './event-codec'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent, ReadEvent } from '../../../hooks/process/event'
import { TranscriptFixture } from '../../../hooks/process/fixtures/transcript-fixture'
import { PromptTagger } from '../../../hooks/process/prompt-tagger'
import { TranscriptReader } from '../../../hooks/process/transcript-reader'

const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
const usage = (input: number, output: number) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

function transcriptEvents(): ProcessEvent[] {
  const text = new TranscriptFixture()
    .prompt(at(0), 'please fix the tests Ünïcode ✓ 日本語 </script>')
    .assistant({ msgId: 'm1', ts: at(1), text: 'Running pytest.', usage: usage(120, 30), model: 'claude-x', tools: [{ id: 't1', name: 'Bash', input: { command: 'pytest -q' } }] })
    .toolResult({ id: 't1', ts: at(3), content: '1 failed', isError: true })
    .assistant({ msgId: 'm2', ts: at(4), tools: [{ id: 't2', name: 'Edit', input: { file_path: '/a/b.ts', old_string: 'a', new_string: 'b' } }] })
    .toolResult({ id: 't2', ts: at(5), content: 'ok' })
    .compact(at(6), 'auto')
    .toString()
  const reader = new TranscriptReader({
    sessionId: 's1',
    tagger: new PromptTagger(DEFAULT_CONFIG.tagger),
    actor: { kind: 'main' },
    intentMax: 200,
    emitStart: false,
  })
  const read: ReadEvent[] = [...reader.feed(text), ...reader.flush()]
  return read.map((e) => ({ v: 1, run_id: 'r1', task_id: 't1', case: 'demo', stage: 'Build', source: 'live', approximate: false, ...e }) as ProcessEvent)
}

function synthetic(n: number): ProcessEvent[] {
  const TOOLS = ['Read', 'Edit', 'Bash', 'Grep']
  return Array.from({ length: n }, (_, i) => {
    const e: ProcessEvent = {
      v: 1, id: `s:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: `r${i % 3}`, session_id: `sess${i % 2}`,
      task_id: `T-${Math.floor(i / 40)}`, case: 'c', stage: ['Specs', 'Build'][i % 2]!, event_type: 'tool_call',
      raw_tool: TOOLS[i % 4]!, command_head: i % 4 === 2 ? 'pytest' : '', command_sub: '',
      file_paths: i % 4 === 1 ? ['/a/b.ts'] : [],
      actor: i % 5 === 0 ? { kind: 'agent', agent_id: `a${i % 7}`, agent_type: 'Explorer', model: 'm' } : { kind: 'main' },
      intent: `step ${i}`,
      outcome: i % 13 === 0 ? { status: 'fail', tests_passed: 3, tests_failed: 1 } : { status: 'ok' },
      tokens: { input: i % 50, output: i % 9, cache_read: 0, cache_write: 0 },
      duration_ms: i % 3 === 0 ? 0 : 1000, commit_sha: '', source: 'live', approximate: false,
    }
    if (i % 100 === 0) e.intent = `Ünïcode ✓ 日本語 ${i}`
    if (i % 250 === 0) e.intent = '</script><script>window.x=1</script>'
    if (i % 300 === 0) { e.decision = { question: 'which?', options: ['a', 'b'], choice: '' }; e.friction_kind = 'tool_error' }
    if (i % 400 === 0) e.agent_id = ''
    if (i % 500 === 0) e.agent_task = 'a task'
    if (i === 7) e.intent = 'x'.repeat(5000)
    return e
  })
}

describe('event codec', () => {
  test('transcript fixture events round-trip to the same events', () => {
    const events = transcriptEvents()
    expect(events.length).toBeGreaterThan(2)
    expect(EventCodec.decode(EventCodec.encode(events))).toEqual(events)
  })

  test('1k synthetic events round-trip: unicode, empty fields, huge intent, script text, optional fields', () => {
    const events = synthetic(1000)
    expect(EventCodec.decode(EventCodec.encode(events))).toEqual(events)
  })

  test('packed form survives JSON text and an empty list round-trips', () => {
    const packed = EventCodec.encode(synthetic(200))
    expect(JSON.parse(JSON.stringify(packed))).toEqual(packed)
    expect(EventCodec.decode(EventCodec.encode([]))).toEqual([])
  })

  test('packed size is under 35% of the JSON size on the 1k synthetic set', () => {
    const events = synthetic(1000)
    const packed = JSON.stringify(EventCodec.encode(events)).length
    const json = JSON.stringify(events).length
    expect(packed).toBeLessThan(0.35 * json)
  })
})
