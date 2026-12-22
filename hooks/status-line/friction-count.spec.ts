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
