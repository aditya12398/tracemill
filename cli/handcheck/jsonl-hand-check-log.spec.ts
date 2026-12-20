import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import type { HandCheckResult } from './hand-check-types'
import { JsonlHandCheckLog } from './jsonl-hand-check-log'

const result = (detector: string, verdict: HandCheckResult['verdict'], at: number, correct = 29): HandCheckResult => ({
  detector,
  at,
  n: 30,
  correct,
  precision: correct / 30,
  wilson_lower: 0.8,
  z: 1.96,
  verdict,
})

const PATH = '/p/handchecks.jsonl'

describe('JsonlHandCheckLog', () => {
  test('latest is the newest result; passes is false for a low confidence newest; all sorted by detector', async () => {
    const files = new MemoryFileStore()
    const log = new JsonlHandCheckLog(files, PATH)
    await log.record(result('loop', 'pass', 1))
    await log.record(result('loop', 'low_confidence', 2, 25))
    await log.record(result('correction', 'pass', 3))
    expect((await log.latest('loop'))?.at).toBe(2)
    expect(await log.passes('loop')).toBe(false)
    expect(await log.passes('never')).toBe(false)
    expect(await log.latest('never')).toBeNull()
    expect((await log.all()).map((r) => r.detector)).toEqual(['correction', 'loop'])
    expect(await log.passes('correction')).toBe(true)
  })

  test('blank and garbage lines are skipped; a missing file reads as empty', async () => {
    const files = new MemoryFileStore()
    const log = new JsonlHandCheckLog(files, PATH)
    expect(await log.all()).toEqual([])
    await files.append(PATH, '\n' + 'garbage {\n' + JSON.stringify(result('loop', 'pass', 7)) + '\n{"detector":"x"}\n')
    expect((await log.latest('loop'))?.at).toBe(7)
    expect((await log.all()).length).toBe(1)
  })
})
