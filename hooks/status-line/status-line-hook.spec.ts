import { expect, test } from 'bun:test'

import { FakeStatusHost } from './status-line-fake'
import { StatusLineHook } from './status-line-hook'

const LOG = '/home/u/.claude/pipeline/events/app/sess1.jsonl'
const CACHE = '/home/u/.claude/pipeline/hotspot-ranks/app.json'
const friction = JSON.stringify({ v: 1, id: 'a', ts: 1, session_id: 's', event_type: 'friction', friction_kind: 'tool_error', raw_tool: 'Bash', file_paths: [], actor: { kind: 'main' } }) + '\n'
const make = () => {
  const host = new FakeStatusHost()
  host.files.set(LOG, friction)
  host.files.set(CACHE, JSON.stringify({ v: 1, case_name: 'app', built: 1, ranked: 12, files: { '/w/a.ts': { rank: 3, low: false } } }))
  const hook = new StatusLineHook(host)
  hook.onFile('/w/a.ts')
  return { host, hook }
}
const TEXT = 'friction 1 · a.ts hotspot #3 of 12'

test('no existing text: the view only', async () => {
  expect(await make().hook.compose(null, 3)).toBe(TEXT)
  expect(await make().hook.compose('', 3)).toBe(TEXT)
})
test('two rows, or one row joined with a dot', async () => {
  expect(await make().hook.compose('ctx 1%', 3)).toBe(`ctx 1%\n${TEXT}`)
  expect(await make().hook.compose('ctx 1%', 2)).toBe(`ctx 1%\n${TEXT}`)
  expect(await make().hook.compose('ctx 1%', 1)).toBe(`ctx 1% · ${TEXT}`)
})
test('maxRows 0 returns the input', async () => {
  const { hook, host } = make()
  expect(await hook.compose('ctx 1%', 0)).toBe('ctx 1%')
  expect(await hook.compose(null, 0)).toBeNull()
  expect(host.readCalls).toBe(0)
})
test('recorder off shows the off text', async () => {
  const { hook, host } = make()
  host.recording = false
  expect(await hook.compose(null, 1)).toBe('Tracemill: recorder off')
})
test('a failed import or judge run is added to the line, cleaned and cut', async () => {
  const { hook, host } = make()
  const cache = (notice: unknown) => host.files.set(CACHE, JSON.stringify({ v: 1, case_name: 'app', built: 1, ranked: 12, files: { '/w/a.ts': { rank: 3, low: false } }, notice }))
  cache(' · import failed, see errors.log')
  expect(await hook.compose(null, 1)).toBe(`${TEXT} · import failed, see errors.log`)
  for (const [notice, shown] of [[5, ''], [' · a\u001b[2Jb', ' · a[2Jb'], ['x'.repeat(500), 'x'.repeat(100)]] as const) {
    const fresh = make()
    fresh.host.files.set(CACHE, JSON.stringify({ v: 1, case_name: 'app', built: 1, ranked: 12, files: { '/w/a.ts': { rank: 3, low: false } }, notice }))
    expect(await fresh.hook.compose(null, 1)).toBe(TEXT + shown)
  }
})
test('a host whose read throws still answers', async () => {
  const { hook, host } = make()
  host.readThrows = true
  expect(await hook.compose('ctx 1%', 3)).toBe('ctx 1%\nfriction ? · no hotspot history yet')
})
test('a host that throws outright returns the existing text', async () => {
  const { hook, host } = make()
  host.now = async () => { throw new Error('boom') }
  expect(await hook.compose('ctx 1%', 3)).toBe('ctx 1%')
})
test('a slow host returns the existing text within about 60 ms', async () => {
  const { hook, host } = make()
  host.readDelayMs = 200
  const t = performance.now()
  expect(await hook.compose('ctx 1%', 3)).toBe('ctx 1%')
  expect(performance.now() - t).toBeLessThan(90)
})
test('onFile with an empty or non-string path is ignored', async () => {
  const { hook } = make()
  hook.onFile('')
  hook.onFile(5 as unknown as string)
  expect(await hook.compose(null, 1)).toBe(TEXT)
  const none = new StatusLineHook(new FakeStatusHost())
  none.onFile('')
  expect(await none.compose(null, 1)).toContain('no file yet')
})
test('the host has only the declared members: no network, no model', () => {
  expect(Object.keys(new FakeStatusHost()).filter((k) => typeof (new FakeStatusHost() as any)[k] === 'function')).toEqual([])
  const proto = Object.getOwnPropertyNames(FakeStatusHost.prototype).filter((n) => n !== 'constructor').sort()
  expect(proto).toEqual(['caseFolder', 'home', 'isRecording', 'now', 'sessionId'])
  expect(Object.keys(new FakeStatusHost().fs).sort()).toEqual(['read', 'stat'])
})
