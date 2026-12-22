import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { RunLedger } from './run-ledger'
import type { RunRecord } from './run-record'

const PATH = '/harness/runs.jsonl'

function run(over: Partial<RunRecord> = {}): RunRecord {
  return {
    v: 1, id: 'r1', at: 100, harnessId: 'h1', model: 'm1', taskId: 't1', set: 'learn', repeat: 0,
    passed: true, tokens: 50, durationMs: 1200, mistakes: ['missing-import'], codeSteps: 3, modelSteps: 7,
    ...over,
  }
}

async function lines(files: MemoryFileStore): Promise<string[]> {
  return ((await files.read(PATH)) ?? '').split('\n').filter((l) => l.trim() !== '')
}

describe('RunLedger', () => {
  test('appended runs are read back in order, and each append adds one line', async () => {
    const files = new MemoryFileStore()
    const ledger = new RunLedger(files, PATH)
    await ledger.append(run({ id: 'r1' }))
    await ledger.append(run({ id: 'r2', passed: false, set: 'check' }))
    const { runs, skipped } = await ledger.read()
    expect(runs.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(runs[1].passed).toBe(false)
    expect(skipped).toBe(0)
    expect(await lines(files)).toHaveLength(2)
  })

  test('a run whose tokens were not measured keeps null', async () => {
    const ledger = new RunLedger(new MemoryFileStore(), '/runs.jsonl')
    await ledger.append(run({ tokens: null }))
    expect((await ledger.read()).runs[0].tokens).toBeNull()
  })

  test('a run with an empty id, a negative number, a non-finite number or an unknown set is refused and nothing is written', async () => {
    const files = new MemoryFileStore()
    const ledger = new RunLedger(files, PATH)
    await expect(ledger.append(run({ id: '' }))).rejects.toThrow()
    await expect(ledger.append(run({ tokens: -1 }))).rejects.toThrow()
    await expect(ledger.append(run({ tokens: undefined as unknown as null }))).rejects.toThrow()
    await expect(ledger.append(run({ durationMs: Number.POSITIVE_INFINITY }))).rejects.toThrow()
    await expect(ledger.append(run({ set: 'train' as 'learn' }))).rejects.toThrow()
    expect(await files.read(PATH)).toBeNull()
  })

  test('read skips damaged lines and counts them', async () => {
    const files = new MemoryFileStore()
    const ledger = new RunLedger(files, PATH)
    await ledger.append(run({ id: 'r1' }))
    await files.append(PATH, '{"v":1,"id":\n')
    await files.append(PATH, '{"not":"a run"}\n')
    await ledger.append(run({ id: 'r2' }))
    const { runs, skipped } = await ledger.read()
    expect(runs.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(skipped).toBe(2)
  })

  test('the same id twice keeps the first', async () => {
    const files = new MemoryFileStore()
    const ledger = new RunLedger(files, PATH)
    await ledger.append(run({ id: 'dup', tokens: 10 }))
    await ledger.append(run({ id: 'dup', tokens: 99 }))
    const { runs } = await ledger.read()
    expect(runs).toHaveLength(1)
    expect(runs[0].tokens).toBe(10)
  })

  test('a half-written last line does not swallow the next run', async () => {
    const files = new MemoryFileStore()
    const ledger = new RunLedger(files, PATH)
    await files.append(PATH, '{"v":1,"id":"half')
    await ledger.append(run({ id: 'r9' }))
    const { runs, skipped } = await ledger.read()
    expect(runs.map((r) => r.id)).toEqual(['r9'])
    expect(skipped).toBe(1)
  })
})
