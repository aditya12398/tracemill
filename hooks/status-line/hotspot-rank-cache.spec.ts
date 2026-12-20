import { expect, test } from 'bun:test'

import { FakeStatusHost } from './status-line-fake'
import { HotspotRankCache } from './hotspot-rank-cache'

const P = '/home/u/.claude/pipeline/hotspot-ranks/app.json'
const json = (o: unknown) => JSON.stringify(o)
const good = { v: 1, case_name: 'app', built: 1, ranked: 12, files: { '/w/a.ts': { rank: 3, low: false }, '/w/b.ts': { rank: null, low: true } } }
const make = (text?: string) => {
  const host = new FakeStatusHost()
  if (text !== undefined) host.files.set(P, text)
  return { host, cache: new HotspotRankCache(host, P) }
}

test('ok: entry and ranked count', async () => {
  const { cache } = make(json(good))
  expect(await cache.lookup('/w/a.ts')).toEqual({ kind: 'ok', ranked: 12, entry: { rank: 3, low: false } })
  expect(await cache.lookup('/w/b.ts')).toEqual({ kind: 'ok', ranked: 12, entry: { rank: null, low: true } })
})
test('exact path only; prototype names are not entries', async () => {
  const { cache } = make(json(good))
  expect(await cache.lookup('/other/w/a.ts')).toEqual({ kind: 'ok', ranked: 12, entry: null })
  expect(await cache.lookup('constructor')).toEqual({ kind: 'ok', ranked: 12, entry: null })
  expect((await cache.lookup(null)).kind).toBe('ok')
})
test('missing and zero bytes', async () => {
  expect(await make().cache.lookup('/w/a.ts')).toEqual({ kind: 'missing' })
  expect(await make('').cache.lookup('/w/a.ts')).toEqual({ kind: 'missing' })
})
test('corrupt, wrong version, files as array: unreadable', async () => {
  for (const text of ['{nope', json({ ...good, v: 2 }), json({ ...good, files: [] }), 'null', json({ ...good, ranked: 'x' })]) {
    expect(await make(text).cache.lookup('/w/a.ts')).toEqual({ kind: 'unreadable' })
  }
})
test('size limit: 2 097 152 ok, 2 097 153 unreadable', async () => {
  const pad = (n: number) => { const base = json({ ...good, files: {} }); return base.slice(0, -1) + ' '.repeat(n - base.length) + '}' }
  expect((await make(pad(2_097_152)).cache.lookup('/w/a.ts')).kind).toBe('ok')
  expect((await make(pad(2_097_153)).cache.lookup('/w/a.ts')).kind).toBe('unreadable')
})
test('re-read only after 5 000 ms', async () => {
  const { host, cache } = make(json(good))
  await cache.lookup('/w/a.ts')
  host.files.set(P, json({ ...good, ranked: 20 }))
  host.time += 4_999
  expect(await cache.lookup('/w/a.ts')).toMatchObject({ ranked: 12 })
  host.time += 1
  expect(await cache.lookup('/w/a.ts')).toMatchObject({ ranked: 20 })
})
test('a cache that appears later is picked up after 5 s', async () => {
  const { host, cache } = make()
  expect((await cache.lookup('/w/a.ts')).kind).toBe('missing')
  host.files.set(P, json(good))
  host.time += 5_000
  expect((await cache.lookup('/w/a.ts')).kind).toBe('ok')
})
