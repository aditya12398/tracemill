import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { FixLedger } from './fix-ledger'

const PATH = '/harness/fixes.jsonl'

async function lines(files: MemoryFileStore): Promise<string[]> {
  return ((await files.read(PATH)) ?? '').split('\n').filter((l) => l.trim() !== '')
}

describe('FixLedger', () => {
  test('moves are recorded with the previous status, and status and history follow them', async () => {
    const files = new MemoryFileStore()
    const ledger = new FixLedger(files, PATH)
    expect(await ledger.status('fx1')).toBeNull()
    const first = await ledger.move({ fixId: 'fx1', at: 1, to: 'proposed', round: 0, note: 'seen twice' })
    expect(first).toMatchObject({ v: 1, from: null, to: 'proposed' })
    await ledger.move({ fixId: 'fx1', at: 2, to: 'trial', round: 1, note: 'trying' })
    expect(await ledger.status('fx1')).toBe('trial')
    const history = await ledger.history('fx1')
    expect(history.map((h) => [h.from, h.to])).toEqual([
      [null, 'proposed'],
      ['proposed', 'trial'],
    ])
    expect(await ledger.history('other')).toEqual([])
  })

  test('an illegal move throws with the reason and writes nothing', async () => {
    const files = new MemoryFileStore()
    const ledger = new FixLedger(files, PATH)
    await ledger.move({ fixId: 'fx1', at: 1, to: 'proposed', round: 0, note: '' })
    await expect(ledger.move({ fixId: 'fx1', at: 2, to: 'enforced', round: 1, note: '' })).rejects.toThrow()
    expect(await lines(files)).toHaveLength(1)
  })

  test('trial to proven needs a gate that accepted', async () => {
    const files = new MemoryFileStore()
    const ledger = new FixLedger(files, PATH)
    await ledger.move({ fixId: 'fx1', at: 1, to: 'proposed', round: 0, note: '' })
    await ledger.move({ fixId: 'fx1', at: 2, to: 'trial', round: 0, note: '' })
    await expect(ledger.move({ fixId: 'fx1', at: 3, to: 'proven', round: 1, note: '' })).rejects.toThrow()
    const ok = await ledger.move({
      fixId: 'fx1', at: 4, to: 'proven', round: 1, note: 'gate', gate: { accepted: true, p: 0.001, threshold: 0.002 },
    })
    expect(ok.gate).toEqual({ accepted: true, p: 0.001, threshold: 0.002 })
    expect(await ledger.status('fx1')).toBe('proven')
  })

  test('the ledger file only grows: earlier text is kept as a prefix', async () => {
    const files = new MemoryFileStore()
    const ledger = new FixLedger(files, PATH)
    await ledger.move({ fixId: 'fx1', at: 1, to: 'proposed', round: 0, note: '' })
    const before = (await files.read(PATH)) ?? ''
    await ledger.move({ fixId: 'fx1', at: 2, to: 'rejected', round: 0, note: 'no' })
    const after = (await files.read(PATH)) ?? ''
    expect(after.startsWith(before)).toBe(true)
    expect(await lines(files)).toHaveLength(2)
  })
})
