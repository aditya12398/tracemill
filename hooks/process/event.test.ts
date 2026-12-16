import { expect, test } from 'claude-code/testing'

import { EventLine } from './event'
import type { ProcessEvent } from './event'

function event(over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1,
    id: 's1:tu-1',
    ts: 1000,
    run_id: 'r1',
    session_id: 's1',
    task_id: 't1',
    case: 'demo-app',
    stage: 'Backend',
    event_type: 'tool_call',
    raw_tool: 'Bash',
    command_head: 'pytest',
    command_sub: '',
    file_paths: ['src/a.py'],
    actor: { kind: 'main', model: 'opus' },
    intent: 'run tests',
    outcome: { status: 'ok', tests_passed: 3, tests_failed: 0 },
    tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 },
    duration_ms: 12,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...over,
  }
}

const bytes = (text: string) => {
  let n = 0
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4
  }
  return n
}

test('serialize then parse keeps every field', () => {
  const e = event({
    agent_id: 'a1',
    agent_task: 'build',
    parent_event_id: 's1:tu-0',
    agent_calls: 2,
    agent_span_ms: 40,
    decision: { question: 'Which?', options: ['a', 'b'], choice: 'a' },
    prompt_tag: 'approval',
    context_loss_kind: 'compaction',
    friction_kind: 'retry',
    unknown_extra: 'kept',
  } as Partial<ProcessEvent>)
  const back = EventLine.parse(EventLine.serialize(e))
  expect(JSON.stringify(back)).toBe(JSON.stringify(e))
})

test('intent is cut to intentMax code points', () => {
  const cases: [string, number][] = [
    ['x'.repeat(5), 5],
    ['x'.repeat(200), 200],
    ['x'.repeat(201), 200],
    ['x'.repeat(10000), 200],
    ['😀'.repeat(250), 200],
  ]
  for (const [intent, len] of cases) {
    const back = EventLine.parse(EventLine.serialize(event({ intent })))
    expect(Array.from(back?.intent ?? '').length).toBe(len)
  }
})

test('file_paths is limited to 10', () => {
  const paths = Array.from({ length: 40 }, (_, i) => `f${i}.ts`)
  const back = EventLine.parse(EventLine.serialize(event({ file_paths: paths })))
  expect(back?.file_paths.length).toBe(10)
})

test('a huge decision keeps the line under 4000 bytes', () => {
  const options = Array.from({ length: 500 }, (_, i) => 'option ' + 'y'.repeat(50) + i)
  const line = EventLine.serialize(
    event({ decision: { question: 'q', options, choice: 'option 0' } }),
  )
  expect(bytes(line) <= 4000).toBe(true)
})

test('serialized line never contains a newline', () => {
  const line = EventLine.serialize(event({ intent: 'a\nb', raw_tool: 'x\ny' }))
  expect(line.includes('\n')).toBe(false)
})

test('parse returns null for invalid input', () => {
  for (const text of ['not json', '[]', '{"id":"x"}']) {
    expect(EventLine.parse(text)).toBe(null)
  }
})

test('parse fills defaults for an older v0 line and keeps unknown fields', () => {
  const e = EventLine.parse('{"id":"s:1","ts":1,"event_type":"tool_call","session_id":"s"}')
  expect(e?.v).toBe(0)
  expect(e?.file_paths.length).toBe(0)
  expect(e?.tokens.input).toBe(0)
  expect(e?.tokens.cache_write).toBe(0)
  expect(e?.outcome.status).toBe('unknown')
  expect(e?.actor.kind).toBe('main')
  expect(e?.intent).toBe('')
  expect(e?.raw_tool).toBe('')
  expect(e?.command_head).toBe('')
  expect(e?.command_sub).toBe('')
  expect(e?.duration_ms).toBe(0)
  expect(e?.commit_sha).toBe('')
  expect(e?.source).toBe('live')
  expect(e?.approximate).toBe(false)
  expect(e?.stage).toBe('')
  expect(e?.run_id).toBe('')
  expect(e?.task_id).toBe('')
  expect(e?.case).toBe('')
  const kept = EventLine.parse('{"id":"s:1","ts":1,"event_type":"tool_call","session_id":"s","zzz":5}')
  expect((kept as ProcessEvent & { zzz: number }).zzz).toBe(5)
})

test('commandHead takes the program name', () => {
  const cases: [string, string][] = [
    ['pytest -q x', 'pytest'],
    ['cd /a && npm test', 'npm'],
    ['FOO=1 bun test', 'bun'],
    ['/usr/bin/python3 -m pytest', 'python3'],
    ['', ''],
    ['TOKEN=abc', ''],
    ['sudo git commit -m x', 'git'],
  ]
  for (const [command, head] of cases) expect(EventLine.commandHead(command)).toBe(head)
})

test('commandSub takes the subcommand or module', () => {
  const cases: [string, string][] = [
    ['python3 -m pytest -q', 'pytest'],
    ['npm test', 'test'],
    ['git commit -m "x"', 'commit'],
    ['curl -H "A: b" http://x', ''],
    ['ls', ''],
  ]
  for (const [command, sub] of cases) expect(EventLine.commandSub(command)).toBe(sub)
})

test('cut counts code points, not UTF-16 units', () => {
  expect(EventLine.cut('😀😀😀', 2)).toBe('😀😀')
  expect(EventLine.cut('abc', 10)).toBe('abc')
})
