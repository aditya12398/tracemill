import { describe, expect, test } from 'bun:test'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'

import type { EvidenceBlock } from './evidence-block'
import { EvidenceAuditor } from './evidence-auditor'
import { JsonlWorkItemLog } from './jsonl-work-item-log'
import type { WorkItemLog } from './work-item-log'

const PATH = '/p/work-items.jsonl'
const refs = [
  { src_file: '/p/case/S.jsonl', src_offset: 0, step_id: 'a' },
  { src_file: '/p/case/S.jsonl', src_offset: 120 },
  { src_file: '/p/case/S.jsonl', src_offset: 240 },
]
const good = (name = 'Overview / Needs attention'): EvidenceBlock => ({
  name,
  evidence: { what: 'needs attention list', how: 'top 5 by score, threshold 0.7', refs },
})
const meaning = (tells_you: string | null | undefined): EvidenceBlock => ({ ...good(), needs_meaning: true, tells_you })

const setup = () => {
  let t = 1000
  const files = new MemoryFileStore()
  const log = new JsonlWorkItemLog(files, PATH, () => ++t)
  return { files, log, auditor: new EvidenceAuditor(log) }
}

describe('EvidenceAuditor.check', () => {
  test('a good block has no problems', () => {
    expect(EvidenceAuditor.check(good())).toEqual([])
  })

  test('each bad field gives its exact problem text', () => {
    expect(EvidenceAuditor.check({ name: 'x', evidence: null })).toEqual(['no evidence'])
    expect(EvidenceAuditor.check({ name: 'x', evidence: { what: '  ', how: 'h', refs } })).toEqual(['what is empty'])
    expect(EvidenceAuditor.check({ name: 'x', evidence: { what: 'w', how: '', refs } })).toEqual(['how is empty'])
    expect(EvidenceAuditor.check({ name: 'x', evidence: { what: 'w', how: 'h', refs: [] } })).toEqual(['no linked events'])
    const neg = { name: 'x', evidence: { what: 'w', how: 'h', refs: [{ src_file: '/a', src_offset: -1 }] } }
    expect(EvidenceAuditor.check(neg)).toEqual(['event link 0 is malformed'])
    const frac = { name: 'x', evidence: { what: 'w', how: 'h', refs: [{ src_file: '/a', src_offset: 1.5 }] } }
    expect(EvidenceAuditor.check(frac)).toEqual(['event link 0 is malformed'])
    const empty = { name: 'x', evidence: { what: 'w', how: 'h', refs: [{ src_file: '', src_offset: 0 }] } }
    expect(EvidenceAuditor.check(empty)).toEqual(['event link 0 is malformed'])
  })
})

describe('EvidenceAuditor.audit', () => {
  test('E-01: four blocks come back in order with the expected statuses', async () => {
    const { auditor } = setup()
    const blocks: EvidenceBlock[] = [
      good('A'),
      { name: 'B', evidence: null },
      { name: 'C', evidence: { what: 'w', how: '', refs } },
      { name: 'D', evidence: { what: 'w', how: 'h', refs: [{ src_file: '/a', src_offset: -1 }] } },
    ]
    const entries = await auditor.audit(blocks)
    expect(entries.map(e => e.name)).toEqual(['A', 'B', 'C', 'D'])
    expect(entries.map(e => e.status)).toEqual(['ok', 'no evidence yet', 'no evidence yet', 'no evidence yet'])
  })

  test('E-02: failing blocks are hidden and each gets one open no_evidence item', async () => {
    const { auditor, log } = setup()
    const entries = await auditor.audit([good('A'), { name: 'B', evidence: null }, { name: 'C', evidence: { what: '', how: 'h', refs } }])
    expect(entries.map(e => e.visible)).toEqual([true, false, false])
    expect(entries[1].problems).toEqual(['no evidence'])
    const items = await log.list()
    expect(items.map(i => [i.kind, i.block, i.status])).toEqual([
      ['no_evidence', 'B', 'open'],
      ['no_evidence', 'C', 'open'],
    ])
    expect(items.some(i => i.block === 'A')).toBe(false)
  })

  test('auditing twice does not duplicate open items; after close a new one appears', async () => {
    const { auditor, log } = setup()
    const blocks = [{ name: 'B', evidence: null }]
    await auditor.audit(blocks)
    await auditor.audit(blocks)
    const [first] = await log.list()
    expect((await log.list()).length).toBe(1)
    await log.close(first.id)
    await auditor.audit(blocks)
    const open = (await log.list()).filter(i => i.status === 'open')
    expect(open.length).toBe(1)
    expect(open[0].id).not.toBe(first.id)
  })

  test('N3-02: a missing, blank, 141-character or multi-line meaning fails; 140 characters passes', async () => {
    const { auditor, log } = setup()
    const entries = await auditor.audit([
      meaning(undefined),
      meaning(null),
      meaning('   '),
      meaning('x'.repeat(141)),
      meaning('line one\nline two'),
      meaning('y'.repeat(140)),
    ])
    expect(entries.map(e => e.status)).toEqual([
      'no meaning line', 'no meaning line', 'no meaning line', 'no meaning line', 'no meaning line', 'ok',
    ])
    expect(entries.slice(0, 5).every(e => e.visible === false)).toBe(true)
    expect(entries[5].visible).toBe(true)
    const items = await log.list()
    expect(items.length).toBe(1)
    expect(items[0].kind).toBe('no_meaning')
    expect(items[0].detail).toBe('no one-line meaning')
  })

  test('N3-02: needs_meaning unset never checks the meaning line', async () => {
    const { auditor } = setup()
    const [entry] = await auditor.audit([{ ...good(), tells_you: null }])
    expect(entry.status).toBe('ok')
  })

  test('N3-02: an evidence failure takes priority over a missing meaning', async () => {
    const { auditor, log } = setup()
    const [entry] = await auditor.audit([{ name: 'F', evidence: null, needs_meaning: true, tells_you: null }])
    expect(entry.status).toBe('no evidence yet')
    expect(entry.problems).toEqual(['no evidence'])
    const items = await log.list()
    expect(items.map(i => i.kind)).toEqual(['no_evidence'])
  })

  test('Huge: 10,000 failing blocks audit in under 2000 ms; a second audit adds nothing', async () => {
    const { auditor, log } = setup()
    const blocks: EvidenceBlock[] = Array.from({ length: 10_000 }, (_, i) => ({ name: `B${i}`, evidence: null }))
    const started = Date.now()
    await auditor.audit(blocks)
    expect(Date.now() - started).toBeLessThan(2000)
    expect((await log.list()).filter(i => i.status === 'open').length).toBe(10_000)
    await auditor.audit(blocks)
    expect((await log.list()).length).toBe(10_000)
  }, 120_000)

  test('a work-item log that throws makes audit reject, never a fine entry', async () => {
    const broken: WorkItemLog = {
      open: async () => { throw new Error('disk full') },
      openMany: async () => { throw new Error('disk full') },
      close: async () => {},
      list: async () => [],
    }
    const auditor = new EvidenceAuditor(broken)
    await expect(auditor.audit([{ name: 'B', evidence: null }])).rejects.toThrow('disk full')
  })
})
