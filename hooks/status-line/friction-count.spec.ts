import { expect, test } from 'bun:test'

import { FrictionCount } from './friction-count'
import { FakeStatusHost } from './status-line-fake'

const LOG = '/home/u/.claude/pipeline/events/app/sess1'
const friction = (n: number): string => Array.from({ length: n }, (_, i) => `${JSON.stringify({
  v: 1, id: `s:${i}`, ts: 1, session_id: 's', event_type: 'friction', friction_kind: 'tool_error', raw_tool: 'Bash', command_head: '', command_sub: '', file_paths: [],
  actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '',
})}\n`).join('')

test('counts over all parts, a part that appears later, and an earlier part that still grows', async () => {
  const host = new FakeStatusHost()
  const count = new FrictionCount(host, () => LOG)
  host.files.set(`${LOG}.jsonl`, friction(3))
  expect(await count.count()).toBe(3)
  host.files.set(`${LOG}.part2.jsonl`, friction(2))
  host.files.set(`${LOG}.part3.jsonl`, friction(1))
  expect(await count.count()).toBe(6)
  host.files.set(`${LOG}.jsonl`, friction(4))
  expect(await count.count()).toBe(7)
})

test('another session starts again, and an unknown one is not counted', async () => {
  const host = new FakeStatusHost()
  let log = LOG
  const count = new FrictionCount(host, () => log)
  host.files.set(`${LOG}.jsonl`, friction(3))
  host.files.set(`${LOG}.part2.jsonl`, friction(2))
  host.files.set('/other.jsonl', friction(1))
  expect(await count.count()).toBe(5)
  log = '/other'
  expect(await count.count()).toBe(1)
  log = ''
  expect(await count.count()).toBeNull()
})

test('two counts at once give the same right number, and so does the next', async () => {
  const host = new FakeStatusHost()
  const stat = host.fs.stat
  host.fs.stat = async (p) => { await new Promise((r) => setTimeout(r, 2)); return stat(p) }
  for (const [name, n] of [['', 3], ['.part2', 2], ['.part3', 1], ['.part4', 5]] as const) host.files.set(`${LOG}${name}.jsonl`, friction(n))
  const count = new FrictionCount(host, () => LOG)
  expect(await Promise.all([count.count(), count.count()])).toEqual([11, 11])
  host.files.set(`${LOG}.part4.jsonl`, friction(6))
  expect(await count.count()).toBe(12)
})
