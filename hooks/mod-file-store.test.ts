import { expect, test } from 'claude-code/testing'

import { ModFileStore, type FsLike } from './mod-file-store'

function disk(files: Record<string, string>, writes: string[]): FsLike {
  return {
    async read(path, o) {
      const t = files[path]
      if (t === undefined) throw new Error('missing')
      return o?.offset ? t.slice(o.offset) : t
    },
    async write(path, data) {
      files[path] = data
      writes.push(path)
    },
    async stat(path) {
      const t = files[path]
      if (t === undefined) throw new Error('missing')
      return { size: t.length }
    },
    async list() {
      return Object.keys(files).map((name) => ({ name }))
    },
  }
}

test('append is held until flush, which writes the whole text once', async () => {
  const files: Record<string, string> = {}
  const writes: string[] = []
  const store = new ModFileStore(disk(files, writes))
  await store.append('/l/a.jsonl', 'one\n')
  await store.append('/l/a.jsonl', 'two\n')
  expect(store.dirty()).toBe(true)
  expect(writes.length).toBe(0)
  await store.flush()
  expect(files['/l/a.jsonl']).toBe('one\ntwo\n')
  expect(writes.length).toBe(1)
  expect(store.dirty()).toBe(false)
  await store.flush()
  expect(writes.length).toBe(1)
})

test('append after an existing file keeps its text', async () => {
  const files: Record<string, string> = { '/l/a.jsonl': 'old\n' }
  const store = new ModFileStore(disk(files, []))
  await store.append('/l/a.jsonl', 'new\n')
  await store.flush()
  expect(files['/l/a.jsonl']).toBe('old\nnew\n')
})

test('missing files read as null, size 0; rotation calls are refused', async () => {
  const store = new ModFileStore(disk({}, []))
  expect(await store.read('/x')).toBe(null)
  expect(await store.size('/x')).toBe(0)
  expect(await store.readFrom('/x', 0)).toBe(null)
  await expect(store.gzip()).rejects.toThrow()
})

test('appends and flushes that overlap lose nothing', async () => {
  const files: Record<string, string> = { '/l/a.jsonl': 'old\n' }
  const store = new ModFileStore(disk(files, []))
  await Promise.all(['1', '2', '3'].map(async (n) => {
    await store.append('/l/a.jsonl', `${n}\n`)
    await store.flush()
  }))
  await store.flush()
  expect(files['/l/a.jsonl']!.split('\n').filter(Boolean).sort()).toEqual(['1', '2', '3', 'old'])
})

test('a write that fails is tried again at the next flush', async () => {
  const files: Record<string, string> = {}
  const fs = disk(files, [])
  let full = true
  const store = new ModFileStore({ ...fs, write: async (p, d) => { if (full) throw new Error('disk full'); return fs.write(p, d) } })
  await store.append('/l/a.jsonl', 'one\n')
  await expect(store.flush()).rejects.toThrow('disk full')
  full = false
  await store.flush()
  expect(files['/l/a.jsonl']).toBe('one\n')
})

test('a slow older write never lands on a newer one', async () => {
  const files: Record<string, string> = {}
  const gates: (() => void)[] = []
  let n = 0
  const store = new ModFileStore({
    async read() { throw new Error('missing') },
    async write(path: string, data: string) {
      if (n++ === 0) await new Promise<void>((r) => gates.push(r))
      files[path] = data
    },
    async stat() { throw new Error('missing') },
    async list() { return [] },
  } as any)
  await store.append('/l/a.jsonl', 'one\n')
  const first = store.flush()
  await store.append('/l/a.jsonl', 'two\n')
  const second = store.flush()
  for (let i = 0; i < 20; i++) await Promise.resolve()
  gates[0]!()
  await Promise.all([first, second])
  await store.flush()
  expect(files['/l/a.jsonl']).toBe('one\ntwo\n')
})

test('a log that is there but cannot be read is never written over, and its lines wait', async () => {
  const files: Record<string, string> = { '/l/a.jsonl': 'old\n' }
  const fs = disk(files, [])
  let refused = true
  const store = new ModFileStore({ ...fs, read: async (p, o) => { if (refused) throw new Error('over 4 MiB'); return fs.read(p, o) } })
  await store.append('/l/a.jsonl', 'one\n')
  await store.append('/l/a.jsonl', 'two\n')
  expect(await store.size('/l/a.jsonl')).toBe('old\none\ntwo\n'.length)
  await store.append('/l/b.jsonl', 'other\n')
  await expect(store.flush()).rejects.toThrow('cannot be read')
  expect(files).toEqual({ '/l/a.jsonl': 'old\n', '/l/b.jsonl': 'other\n' })
  expect(store.dirty()).toBe(true)
  refused = false
  await store.flush()
  expect(files['/l/a.jsonl']).toBe('old\none\ntwo\n')
})

test('a write that hangs does not keep other files from being written', async () => {
  const files: Record<string, string> = {}
  const fs = disk(files, [])
  const store = new ModFileStore({ ...fs, write: (p, d) => (p === '/l/hang' ? new Promise(() => undefined) : fs.write(p, d)) })
  await store.append('/l/hang', 'x')
  void store.flush()
  await store.append('/l/a.jsonl', 'one\n')
  void store.flush()
  for (let i = 0; i < 50; i++) await Promise.resolve()
  expect(files['/l/a.jsonl']).toBe('one\n')
})

test('a log line that was cut short by a crash is not glued to the next', async () => {
  const files: Record<string, string> = { '/l/a.jsonl': '{"a":1}\n{"b":' }
  const store = new ModFileStore(disk(files, []))
  await store.append('/l/a.jsonl', '{"c":3}\n')
  await store.flush()
  expect(files['/l/a.jsonl']).toBe('{"a":1}\n{"b":\n{"c":3}\n')
})
