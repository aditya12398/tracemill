import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { JsonlExperimentLog } from './jsonl-experiment-log'

const fake = (...parts: string[]): string => parts.join('')
const SECRET = fake('sk', '-ant-', 'Ab3'.repeat(12))
const PATH = '/p/experiments.jsonl'

const base = {
  claim: 'loop: precision >= 90% and Wilson lower >= 80% on 30',
  hypothesis: 'the rule finds loops',
  status: 'open' as const,
  failure_reason: '',
  next_approach: '',
}

const make = (files: MemoryFileStore, now = () => 1000) => new JsonlExperimentLog(files, PATH, now)

describe('JsonlExperimentLog', () => {
  test('record returns a row with id and ts; list shows it', async () => {
    const files = new MemoryFileStore()
    const log = make(files)
    const row = await log.record(base)
    expect(row.id.length).toBeGreaterThan(0)
    expect(row.ts).toBe(1000)
    expect(row.claim).toBe(base.claim)
    expect(await log.list()).toEqual([row])
  })

  test('unmet or failed_capture without reason or next approach throws; open with both empty is allowed', async () => {
    const log = make(new MemoryFileStore())
    const msg = 'an unmet claim needs a failure reason and a next approach'
    await expect(log.record({ ...base, status: 'unmet' })).rejects.toThrow(msg)
    await expect(log.record({ ...base, status: 'failed_capture', failure_reason: 'x' })).rejects.toThrow(msg)
    await expect(log.record({ ...base, status: 'unmet', failure_reason: 'x', next_approach: '' })).rejects.toThrow(msg)
    await expect(log.record({ ...base, status: 'bad' as any })).rejects.toThrow('bad status')
    await expect(log.record({ ...base, claim: '   ' })).rejects.toThrow('claim is empty')
    expect(await log.record(base)).toBeDefined()
  })

  test('update appends a line; list shows one resolved row; file has two lines', async () => {
    const files = new MemoryFileStore()
    const log = make(files)
    const row = await log.record({ ...base, status: 'unmet', failure_reason: '25 of 30 right', next_approach: 'tighten' })
    const updated = await log.update(row.id, { status: 'resolved', next_approach: '' })
    expect(updated.id).toBe(row.id)
    expect(updated.failure_reason).toBe('25 of 30 right')
    const listed = await log.list()
    expect(listed.length).toBe(1)
    expect(listed[0].status).toBe('resolved')
    expect((await files.read(PATH))!.split('\n').filter((l) => l.trim() !== '').length).toBe(2)
    await expect(log.update('nope', { status: 'open' })).rejects.toThrow('no experiment nope')
  })

  test('100 KB claim is cut to 500 code points; secrets redacted in every field; one line per record', async () => {
    const files = new MemoryFileStore()
    const log = make(files)
    const row = await log.record({
      claim: 'c'.repeat(100 * 1024),
      hypothesis: `key ${SECRET}`,
      status: 'unmet',
      failure_reason: `failed with ${SECRET}\nnewline`,
      next_approach: `try ${SECRET}`,
    })
    expect(Array.from(row.claim).length).toBe(500)
    const text = (await files.read(PATH))!
    expect(text).not.toContain(SECRET)
    expect(text.split('\n').filter((l) => l.trim() !== '').length).toBe(1)
    await log.record({ ...base })
    expect((await files.read(PATH))!.split('\n').filter((l) => l.trim() !== '').length).toBe(2)
  })
})
