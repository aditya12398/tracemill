import { expect, test } from 'bun:test'

import { FakeStatusHost } from './status-line-fake'
import { FrictionTail } from './friction-tail'

const LOG = '/home/u/.claude/pipeline/events/app/sess1.jsonl'
const line = (type: string, i = 0) => JSON.stringify({
  v: 1, id: `s:${i}:${type}`, ts: 1, session_id: 's', event_type: type, raw_tool: 'Bash', command_head: '', command_sub: '', file_paths: [],
  actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '',
  ...(type === 'friction' ? { friction_kind: 'tool_error' } : {}),
}) + '\n'
const make = (text?: string) => {
  const host = new FakeStatusHost()
  if (text !== undefined) host.files.set(LOG, text)
  return { host, tail: new FrictionTail(host, () => LOG) }
}

test('counts 3 friction lines among 10', async () => {
  let t = ''
  for (let i = 0; i < 10; i++) t += line(i % 3 === 0 && i < 9 ? 'friction' : 'tool_call', i)
  expect(await make(t).tail.count()).toBe(3)
})
test('appended lines add; a partial last line waits', async () => {
  const { host, tail } = make(line('friction', 1))
  expect(await tail.count()).toBe(1)
  const next = line('friction', 2)
  host.files.set(LOG, line('friction', 1) + next.slice(0, 20))
  expect(await tail.count()).toBe(1)
  host.files.set(LOG, line('friction', 1) + next)
  expect(await tail.count()).toBe(2)
})
test('rotation (size below offset) restarts the count', async () => {
  const { host, tail } = make(line('friction', 1) + line('friction', 2))
  expect(await tail.count()).toBe(2)
  host.files.set(LOG, line('friction', 3))
  expect(await tail.count()).toBe(1)
})
test('malformed lines are skipped', async () => {
  expect(await make('garbage\n{"a":\n' + line('friction') + '\n').tail.count()).toBe(1)
})
test('a read error returns the last count, or null when none', async () => {
  const { host, tail } = make(line('friction', 1))
  expect(await tail.count()).toBe(1)
  host.files.set(LOG, line('friction', 1) + line('friction', 2))
  host.readThrows = true
  expect(await tail.count()).toBe(1)
  const fresh = make(line('friction', 1))
  fresh.host.readThrows = true
  expect(await fresh.tail.count()).toBeNull()
})
test('a missing log with the recorder on is 0; with it off, null', async () => {
  expect(await make().tail.count()).toBe(0)
  const off = make()
  off.host.recording = false
  expect(await off.tail.count()).toBeNull()
})
test('at most 8 MiB per call; the rest is counted on the next call', async () => {
  const one = line('friction')
  const per = Buffer.byteLength(one)
  const total = Math.ceil((8 * 1048576) / per) + 5000
  const { tail } = make(one.repeat(total))
  const first = (await tail.count())!
  expect(first).toBeLessThan(total)
  expect(first).toBeGreaterThan(0)
  expect(await tail.count()).toBe(total)
})
