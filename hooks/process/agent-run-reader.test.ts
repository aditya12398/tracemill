import { expect, test } from 'claude-code/testing'

import { AgentLinker } from './agent-linker'
import { AgentRunReader } from './agent-run-reader'
import { DEFAULT_CONFIG } from './config'
import type { ReadEvent } from './event'
import { PromptTagger } from './prompt-tagger'
import { TranscriptFixture } from './fixtures/transcript-fixture'

const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
const usage = (input: number, output: number, cacheRead: number, cacheWrite: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: cacheWrite,
})
const meta = { agentType: 'Explore', description: 'Find the config loader', model: 'claude-haiku-5-5' }

const reader = () =>
  new AgentRunReader({
    sessionId: 's1',
    agentId: 'a1',
    meta,
    spawnEventId: 's1:spawn',
    tagger: new PromptTagger(DEFAULT_CONFIG.tagger),
    intentMax: 200,
  })

const run = (text: string): ReadEvent[] => {
  const r = reader()
  return [...r.feed(text), ...r.finish()]
}

test('agent run: inner events carry agent actor and parent; return event sums calls, span and tokens', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), text: 'Searching', tools: [{ id: 't1', name: 'Bash', input: { command: 'grep -r loader .' } }], usage: usage(10, 5, 100, 20), model: 'claude-haiku-5-5' })
    .toolResult({ id: 't1', ts: at(5), content: 'hooks/config.ts' })
    .assistant({ msgId: 'm2', ts: at(10), text: 'Checking the match', usage: usage(1, 2, 0, 0), model: 'claude-haiku-5-5' })
    .assistant({ msgId: 'm3', ts: at(20), text: 'The loader is in config.ts', usage: usage(3, 7, 50, 4), model: 'claude-haiku-5-5' })
    .toString()
  const events = run(text)
  const inner = events.filter((e) => e.event_type !== 'agent_return')
  const ret = events.filter((e) => e.event_type === 'agent_return')

  expect(inner.length).toBe(3)
  for (const e of inner) {
    expect(e.actor.kind).toBe('agent')
    expect(e.actor.agent_id).toBe('a1')
    expect(e.parent_event_id).toBe('s1:spawn')
  }
  expect(events.some((e) => e.event_type === 'session_start')).toBe(false)

  expect(ret.length).toBe(1)
  const r = ret[0]
  expect(r.id).toBe('s1:a1:return')
  expect(r.agent_id).toBe('a1')
  expect(r.agent_task).toBe('Find the config loader')
  expect(r.actor).toEqual({ kind: 'agent', agent_id: 'a1', agent_type: 'Explore', model: 'claude-haiku-5-5' })
  expect(r.agent_calls).toBe(3)
  expect(r.agent_span_ms).toBe(20000)
  expect(r.outcome.status).toBe('ok')
  expect(r.parent_event_id).toBe('s1:spawn')
  expect(r.tokens).toEqual({ input: 0, output: 0, cache_read: 0, cache_write: 0 })
  const sum = events.filter((e) => e.event_type !== 'agent_return').reduce((a, e) => ({ input: a.input + e.tokens.input, output: a.output + e.tokens.output, cache_read: a.cache_read + e.tokens.cache_read, cache_write: a.cache_write + e.tokens.cache_write }), { input: 0, output: 0, cache_read: 0, cache_write: 0 })
  expect(sum).toEqual({ input: 14, output: 14, cache_read: 150, cache_write: 24 })
  expect(r.ts).toBe(Date.parse(at(20)))
})

test('agent run: empty input yields only the return event with zero calls and span', () => {
  const events = run('')
  expect(events.length).toBe(1)
  expect(events[0].event_type).toBe('agent_return')
  expect(events[0].agent_calls).toBe(0)
  expect(events[0].agent_span_ms).toBe(0)
})

test('parseMeta: valid JSON yields meta, missing agentType or null yields null', () => {
  expect(AgentRunReader.parseMeta(JSON.stringify(meta))).toEqual(meta)
  expect(AgentRunReader.parseMeta('{"x":1}')).toBe(null)
  expect(AgentRunReader.parseMeta(null)).toBe(null)
})

test('AgentLinker: links, orphans and missing agent ids', () => {
  const spawn = (id: string, agentId: string): ReadEvent => ({
    id,
    ts: 0,
    session_id: 's1',
    event_type: 'agent_spawn',
    raw_tool: 'Agent',
    command_head: '',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: '',
    agent_id: agentId,
  })
  const result = AgentLinker.link([spawn('s1:sp1', 'a1'), spawn('s1:sp2', 'a2'), spawn('s1:sp3', '')], ['a1', 'a3'])
  expect(result.linked.get('a1')).toBe('s1:sp1')
  expect(result.linked.size).toBe(1)
  expect(result.orphans).toEqual(['a3'])
  expect(result.missing).toEqual(['a2'])
})
