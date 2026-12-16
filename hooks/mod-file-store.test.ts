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
