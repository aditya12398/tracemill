import { expect, test } from 'claude-code/testing'

import { DEFAULT_CONFIG } from './config'
import { EventLine, type ProcessEvent, type ReadEvent } from './event'
import { TranscriptFixture } from './fixtures/transcript-fixture'
import { PromptTagger } from './prompt-tagger'
import { CallNotes } from './signals/call-notes'
import { SignalSettings } from './signals/signal-settings'
import type { SignalSetting } from './signals/signal-setting'
import { ThinkingProbe } from './signals/thinking-probe'
import { TranscriptReader } from './transcript-reader'

const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
const usage = (o: Partial<Record<'input_tokens' | 'output_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens', number>> = {}) => ({
  input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...o,
})

const run = (text: string, over: { signals?: Partial<SignalSetting>; notes?: CallNotes; probe?: ThinkingProbe; plain?: boolean; emitStart?: boolean } = {}): ReadEvent[] => {
  const signals = { ...SignalSettings.DEFAULTS, ...over.signals }
  const r = new TranscriptReader({
    sessionId: 's1', tagger: new PromptTagger(DEFAULT_CONFIG.tagger), actor: { kind: 'main' }, intentMax: 200, emitStart: over.emitStart ?? false,
    ...(over.plain ? {} : { signals, notes: over.notes ?? new CallNotes(signals, 200), probe: over.probe }),
  })
  return [...r.feed(text), ...r.flush()]
}
const thinking = (msgId: string, ts: string, text: unknown, extra: object[] = []) => ({
  type: 'assistant', uuid: `th-${msgId}`, timestamp: ts, message: { id: msgId, role: 'assistant', content: [{ type: 'thinking', ...(text === undefined ? {} : { thinking: text }) }, ...extra] },
})

test('with no options the events equal today (a fixture both ways)', () => {
  const text = new TranscriptFixture()
    .prompt(at(0), 'hello')
    .assistant({ msgId: 'm1', ts: at(1), text: 'ok', tools: [{ id: 't1', name: 'Bash', input: { command: 'bun test' } }], usage: usage() })
    .toolResult({ id: 't1', ts: at(3), content: ' 4 pass\n 0 fail\n' })
    .toString()
  const plain = run(text, { plain: true })
  const keys = (e: ReadEvent) => Object.keys(e).sort().join()
  for (const e of plain) expect(keys(e)).not.toMatch(/mcp_server|cache_hit|test_report|response_delay|thinking|permission/)
  const rich = run(text)
  expect(rich.length).toBe(plain.length)
  expect(rich.find((e) => e.event_type === 'tool_call')).toMatchObject({ test_report: { framework: 'bun', passed: 4, failed: 0, skipped: 0 } })
  expect(rich.map((e) => e.id)).toEqual(plain.map((e) => e.id))
})

test('an mcp call gives mcp_server', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'mcp__ouroboros__x', input: {} }, { id: 't2', name: 'Read', input: {} }] })
    .toolResult({ id: 't1', ts: at(1), content: 'ok' })
    .toolResult({ id: 't2', ts: at(1), content: 'ok' })
    .toString()
  const calls = run(text)
  expect(calls.find((e) => e.raw_tool === 'mcp__ouroboros__x')?.mcp_server).toBe('ouroboros')
  expect(calls.find((e) => e.raw_tool === 'Read')?.mcp_server).toBeUndefined()
  expect(run(text, { signals: { mcp: false } }).find((e) => e.raw_tool === 'mcp__ouroboros__x')?.mcp_server).toBeUndefined()
})

test('cache_hit sits on the event that holds the tokens', () => {
  const hit = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Read', input: {} }], usage: usage({ cache_read_input_tokens: 500 }) })
    .toolResult({ id: 't1', ts: at(1), content: 'ok' })
    .assistant({ msgId: 'm2', ts: at(2), text: 'done', usage: usage() })
    .toString()
  const events = run(hit)
  expect(events.find((e) => e.id === 's1:t1')?.cache_hit).toBe(true)
  expect(events.find((e) => e.event_type === 'model_turn')?.cache_hit).toBe(false)
  expect(run(hit, { signals: { cache: false } }).some((e) => e.cache_hit !== undefined)).toBe(false)
  const none = new TranscriptFixture().assistant({ msgId: 'm3', ts: at(0), text: 'x' }).toString()
  expect(run(none).find((e) => e.event_type === 'model_turn')?.cache_hit).toBeUndefined()
})

test('a test summary in a Bash result gives test_report; tests off or other tools do not', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Bash', input: { command: 'bun test' } }] })
    .toolResult({ id: 't1', ts: at(1), content: 'bun test v1\n 621 pass\n 0 fail\n' })
    .toString()
  expect(run(text)[0]!.test_report).toEqual({ framework: 'bun', passed: 621, failed: 0, skipped: 0 })
  expect(run(text, { signals: { tests: false } })[0]!.test_report).toBeUndefined()
})

test('response delay: 90 s after the last assistant line; none for the first prompt', () => {
  const text = new TranscriptFixture()
    .prompt(at(0), 'first')
    .assistant({ msgId: 'm1', ts: at(10), text: 'answer', usage: usage() })
    .prompt(at(100), 'second')
    .toString()
  const prompts = run(text).filter((e) => e.event_type === 'user_prompt')
  expect(prompts[0]!.response_delay_ms).toBeUndefined()
  expect(prompts[1]!.response_delay_ms).toBe(90000)
  expect(run(text, { signals: { timing: false } }).some((e) => e.response_delay_ms !== undefined)).toBe(false)
})

test('delay counts from the last tool result too', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Read', input: {} }] })
    .toolResult({ id: 't1', ts: at(5), content: 'ok' })
    .prompt(at(35), 'next')
    .toString()
  expect(run(text).find((e) => e.event_type === 'user_prompt')?.response_delay_ms).toBe(30000)
})

test('an interruption then a prompt marks that prompt only', () => {
  const text = new TranscriptFixture()
    .prompt(at(0), 'go')
    .assistant({ msgId: 'm1', ts: at(1), text: 'working', usage: usage() })
    .prompt(at(2), '[Request interrupted by user]')
    .prompt(at(10), 'stop, do this instead')
    .prompt(at(20), 'and then this')
    .toString()
  const prompts = run(text).filter((e) => e.event_type === 'user_prompt')
  expect(prompts.map((p) => p.interrupted)).toEqual([undefined, true, undefined])
})

test('a refusal for tool use is not an interruption', () => {
  const text = new TranscriptFixture()
    .prompt(at(0), 'go')
    .prompt(at(2), '[Request interrupted by user for tool use]')
    .prompt(at(10), 'next')
    .toString()
  expect(run(text).some((e) => e.interrupted)).toBe(false)
})

test('thinking with text: chars set, text only when opted in, probe says works', () => {
  const t = new TranscriptFixture().raw(thinking('m1', at(0), 'I should check the file first')).assistant({ msgId: 'm1', ts: at(0), text: 'hi', usage: usage() }).toString()
  const probe = new ThinkingProbe()
  const off = run(t, { probe }).find((e) => e.event_type === 'model_turn')!
  expect(off.thinking_chars).toBe('I should check the file first'.length)
  expect(off.thinking).toBeUndefined()
  expect(probe.outcome()).toBe('works')
  expect(JSON.parse(probe.json(1)).thinking).toMatchObject({ seen: 1, available: 1, captured: 0 })
  const probeOn = new ThinkingProbe()
  const on = run(t, { signals: { thinking: true }, probe: probeOn }).find((e) => e.event_type === 'model_turn')!
  expect(on.thinking).toBe('I should check the file first')
  expect(JSON.parse(probeOn.json(1)).thinking.captured).toBe(1)
})

test('thinking with empty text or no text: no fields, probe says empty', () => {
  for (const text of ['', undefined]) {
    const t = new TranscriptFixture().raw(thinking('m1', at(0), text)).assistant({ msgId: 'm1', ts: at(0), text: 'hi', usage: usage() }).toString()
    const probe = new ThinkingProbe()
    const e = run(t, { probe, signals: { thinking: true } }).find((x) => x.event_type === 'model_turn')!
    expect(e.thinking_chars).toBeUndefined()
    expect(e.thinking).toBeUndefined()
    expect(probe.outcome()).toBe('empty')
  }
})

test('no thinking blocks: nothing and probe says none', () => {
  const probe = new ThinkingProbe()
  const t = new TranscriptFixture().assistant({ msgId: 'm1', ts: at(0), text: 'hi', usage: usage() }).toString()
  const e = run(t, { probe }).find((x) => x.event_type === 'model_turn')!
  expect(e.thinking_chars).toBeUndefined()
  expect(probe.outcome()).toBe('none')
})

test('a huge thinking text is cut and a secret in it redacted', () => {
  const t = new TranscriptFixture().raw(thinking('m1', at(0), `key sk-abcdefghijklmnopqrstuvwxyz123456 ${'x'.repeat(1_000_000)}`)).assistant({ msgId: 'm1', ts: at(0), text: 'hi', usage: usage() }).toString()
  const e = run(t, { signals: { thinking: true } }).find((x) => x.event_type === 'model_turn')!
  expect(Array.from(e.thinking!).length).toBeLessThanOrEqual(200)
  expect(e.thinking).not.toContain('abcdefghijklmnopqrstuvwxyz123456')
})

test('notes add permission to a call; the session start takes the branch', () => {
  const notes = new CallNotes(SignalSettings.DEFAULTS, 200)
  notes.setSession({ git_branch: 'main' })
  notes.checked(Date.parse(at(0)), 't1', { decision: 'ask' })
  notes.ran(Date.parse(at(4)), 't1')
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Bash', input: { command: 'ls' } }] })
    .toolResult({ id: 't1', ts: at(5), content: 'ok' })
    .toString()
  const events = run(text, { notes, emitStart: true })
  expect(events.find((e) => e.event_type === 'session_start')?.git_branch).toBe('main')
  expect(events.find((e) => e.id === 's1:t1')?.permission).toEqual({ by: 'mode', answer: 'allow', delay_ms: 4000 })
})

test('error kind: a failed Edit gives file_not_read, a success gives none, and the error text never reaches the line', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Edit', input: { file_path: '/home/u/a.ts' } }, { id: 't2', name: 'Edit', input: { file_path: '/home/u/b.ts' } }] })
    .toolResult({ id: 't1', ts: at(1), content: 'File has not been read yet. PLANTED-ZX9 sk-abcdefghijklmnopqrstuvwxyz123456 /home/u/secretvault', isError: true })
    .toolResult({ id: 't2', ts: at(1), content: 'ok' })
    .toString()
  const events = run(text)
  const failed = events.find((e) => e.id === 's1:t1')!
  expect(failed.error_kind).toBe('file_not_read')
  expect(events.find((e) => e.id === 's1:t2')?.error_kind).toBeUndefined()
  const line = EventLine.serialize({ ...failed, v: 1, run_id: 'r', task_id: '', case: '', stage: '', source: 'live', approximate: false } as ProcessEvent)
  expect(line).not.toContain('PLANTED-ZX9')
  expect(line).not.toContain('secretvault')
  expect(line).not.toContain('abcdefghijklmnopqrstuvwxyz123456')
})
