import { describe, expect, test } from 'bun:test'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'

import { JsonlWorkItemLog } from './jsonl-work-item-log'

const PATH = '/p/work-items.jsonl'
// built in pieces so no secret scanner mistakes this made-up value for a real one
const SECRET = ['sk', '-ant-', 'api03-ABCDEFGHIJKLMNOPQRST'].join('')

const setup = () => {
  let t = 1000
  const files = new MemoryFileStore()
  return { files, log: new JsonlWorkItemLog(files, PATH, () => ++t) }
}

describe('JsonlWorkItemLog', () => {
  test('open, list and close round-trip with unique ids', async () => {
    const { log } = setup()
    expect(await log.list()).toEqual([])
    const a = await log.open('no_evidence', 'Block A', 'no evidence')
    const b = await log.open('no_meaning', 'Block B', 'no one-line meaning')
    expect(a.id).not.toBe(b.id)
    expect(a.status).toBe('open')
    expect(a.kind).toBe('no_evidence')
    expect(a.detail).toBe('no evidence')
    const again = await log.open('no_evidence', 'Block A', 'no evidence')
    expect(again.id).toBe(a.id)
    await log.close(a.id)
    const items = await log.list()
    expect(items.map(i => [i.id, i.status])).toEqual([[a.id, 'done'], [b.id, 'open']])
    await expect(log.close('nope')).rejects.toThrow('no work item nope')
  })

  test('a reopen after close creates a new open item', async () => {
    const { log } = setup()
    const a = await log.open('no_evidence', 'Block A', 'no evidence')
    await log.close(a.id)
    const next = await log.open('no_evidence', 'Block A', 'no evidence')
    expect(next.id).not.toBe(a.id)
    expect(next.status).toBe('open')
  })

  test('malformed and blank lines are skipped', async () => {
    const { files, log } = setup()
    const a = await log.open('no_evidence', 'Block A', 'no evidence')
    await files.append(PATH, 'not json\n\n{"id":5}\n')
    expect((await log.list()).map(i => i.id)).toEqual([a.id])
  })

  test('a missing file reads as empty', async () => {
    const { log } = setup()
    expect(await log.list()).toEqual([])
  })

  test('a long block name is cut to 300 code points', async () => {
    const { log } = setup()
    const item = await log.open('no_evidence', 'x'.repeat(10_000), 'no evidence')
    expect([...item.block].length).toBe(300)
  })

  test('a seeded secret in block or detail is redacted before it is written', async () => {
    const { files, log } = setup()
    await log.open('no_evidence', `Block ${SECRET}`, `key ${SECRET}`)
    const raw = await files.read(PATH)
    expect(raw).not.toContain(SECRET)
    expect(raw).toContain('[redacted]')
  })
})
