import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { HandCheckRunner } from './hand-check-runner'
import { JsonlExperimentLog } from './jsonl-experiment-log'
import { JsonlHandCheckLog } from './jsonl-hand-check-log'
import { SampleSetFile } from './sample-set-file'
import type { SampleSet } from './hand-check-types'

const DIR = '/p'
const OUT = '/p/handcheck/loop.json'
const HC = '/p/handchecks.jsonl'
const EXP = '/p/experiments.jsonl'

const outputs = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: `c${String(i).padStart(3, '0')}`, text: `text ${i}`, predicted: 'yes' })))

const runner = (files: MemoryFileStore) => new HandCheckRunner({ files, pipelineDir: DIR, now: () => 5000 })

/** write a set with `right` of 30 items expected to match predicted */
const markSet = async (files: MemoryFileStore, detector: string, right: number, path = OUT) => {
  const set = SampleSetFile.parse((await files.read(path))!)
  const items = set.items.map((item, i) => ({ ...item, expected: i < right ? item.predicted : 'none' }))
  await files.write(path, SampleSetFile.serialize({ ...set, detector, items } as SampleSet))
}

describe('HandCheckRunner', () => {
  test('draw, mark all right, run: pass, one line in handchecks.jsonl, no experiment', async () => {
    const files = new MemoryFileStore()
    await files.write('/o.json', outputs(100))
    const r = runner(files)
    const drawn = await r.draw('loop', '/o.json', null)
    expect(drawn).toEqual({ path: OUT, count: 30 })
    await markSet(files, 'loop', 30)
    const result = await r.run('loop', null, null)
    expect(result.verdict).toBe('pass')
    expect((await files.read(HC))!.split('\n').filter((l) => l !== '').length).toBe(1)
    expect(await files.read(EXP)).toBeNull()
    expect(await new JsonlHandCheckLog(files, HC).passes('loop')).toBe(true)
  })

  test('forced failure: 25 of 30 right records one unmet experiment with the reasons', async () => {
    const files = new MemoryFileStore()
    await files.write('/o.json', outputs(100))
    const r = runner(files)
    await r.draw('loop', '/o.json', null)
    await markSet(files, 'loop', 25)
    const result = await r.run('loop', null, null)
    expect(result.verdict).toBe('low_confidence')
    const rows = await new JsonlExperimentLog(files, EXP, () => 1).list()
    expect(rows.length).toBe(1)
    expect(rows[0].status).toBe('unmet')
    expect(rows[0].failure_reason).toContain('25 of 30 right')
    expect(rows[0].failure_reason).toContain('29 of 30')
    expect(rows[0].next_approach.length).toBeGreaterThan(0)
  })

  test('rerun after fixing the set to 30 right resolves the earlier row', async () => {
    const files = new MemoryFileStore()
    await files.write('/o.json', outputs(100))
    const r = runner(files)
    await r.draw('loop', '/o.json', null)
    await markSet(files, 'loop', 25)
    await r.run('loop', null, null)
    await markSet(files, 'loop', 30)
    expect((await r.run('loop', null, null)).verdict).toBe('pass')
    const rows = await new JsonlExperimentLog(files, EXP, () => 1).list()
    expect(rows.length).toBe(1)
    expect(rows[0].status).toBe('resolved')
    expect(rows[0].next_approach).toBe('')
    expect(rows[0].failure_reason).toContain('25 of 30 right')
  })

  test('a set for detector a run as detector b throws the mismatch error', async () => {
    const files = new MemoryFileStore()
    await files.write('/o.json', outputs(100))
    const r = runner(files)
    await r.draw('a', '/o.json', null)
    await expect(r.run('b', '/p/handcheck/a.json', null)).rejects.toThrow('sample set is for a, not b')
  })

  test('draw with missing outputs or run with no set throws the exact errors', async () => {
    const files = new MemoryFileStore()
    const r = runner(files)
    await expect(r.draw('loop', '/missing.json', null)).rejects.toThrow('outputs file not found: /missing.json')
    await expect(r.run('loop', null, null)).rejects.toThrow('no sample set: run draw first')
    await files.write('/bad.json', '{}')
    await expect(r.draw('loop', '/bad.json', null)).rejects.toThrow('outputs file must be a JSON array of {id, text, predicted}')
  })
})
