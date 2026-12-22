import { expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import type { Candidate, CandidateSource } from './candidate-source'
import { FileJudgeSampleStore } from './file-judge-sample-store'
import { JudgeMarker } from './judge-marker'

const P = '/p/judge-samples.json'
function cand(i: number, over: Partial<Candidate> = {}): Candidate {
  return {
    project: 'proj', prompt_head: 'fix bug', goal: 'fix bug',
    step: { id: `s${i}`, stage: 'build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'ok', files: ['a.ts', 'b.ts'] },
    ...over,
  }
}
class FakeSource implements CandidateSource {
  constructor(private readonly all: Candidate[]) {}
  candidates(exclude: Set<string>, count: number): Candidate[] {
    return this.all.filter((c) => !exclude.has(c.step.id)).slice(0, count)
  }
}
function run(answers: (string | null)[], source: CandidateSource, mem = new MemoryFileStore()) {
  const out: string[] = []
  let reads = 0
  const queue = [...answers]
  const store = new FileJudgeSampleStore(mem, P)
  const marker = new JudgeMarker(store, source, {
    out: (s) => out.push(s),
    readLine: async () => { reads++; return queue.length ? queue.shift()! : null },
    now: () => 42,
  })
  return { marker, store, out, mem, reads: () => reads }
}

test('8: y n u s y mark 4 with expected values; skipped not stored nor shown again', async () => {
  const src = new FakeSource(Array.from({ length: 10 }, (_, i) => cand(i)))
  const r = run(['y', 'n', 'u', 's', 'y', 'q'], src)
  expect(await r.marker.run()).toBe(4)
  const s = await r.store.load()
  expect(s.map((x) => [x.id, x.expected])).toEqual([['s0', 'yes'], ['s1', 'no'], ['s2', 'unsure'], ['s4', 'yes']])
  expect(s[0]).toMatchObject({ project: 'proj', prompt_head: 'fix bug', stage: 'build', goal: 'fix bug', marked_at: 42 })
  const text = r.out.join('\n')
  expect(text.match(/step: build/g)!.length).toBe(6)
  expect(text.match(/\| files a\.ts, b\.ts/g)!.length).toBe(6)
  expect(text).toContain('4 of 30 marked. Run judge mark again to continue.')
  // s0 s1 s2 s3 (skipped) s4 s5 (q): the skipped step is shown once, never again
  expect((text.match(/\[4\/30\]/g) ?? []).length).toBe(2)
  expect((text.match(/\[5\/30\]/g) ?? []).length).toBe(1)
})

test('9: 30 answers finish; second run reads no input', async () => {
  const src = new FakeSource(Array.from({ length: 40 }, (_, i) => cand(i)))
  const r = run(Array(30).fill('y'), src)
  expect(await r.marker.run()).toBe(30)
  expect(r.out.join('\n')).toContain('30 of 30 marked. Run: tracemill judge test')
  const before = r.reads()
  r.out.length = 0
  expect(await r.marker.run()).toBe(30)
  expect(r.out.join('\n')).toContain('already marked')
  expect(r.reads()).toBe(before)
})

test('10: q, EOF and 3 wrong answers stop and keep saved; next run continues', async () => {
  for (const stop of [['q'], [null], ['x', 'yes', '']]) {
    const src = new FakeSource(Array.from({ length: 10 }, (_, i) => cand(i)))
    const mem = new MemoryFileStore()
    const r = run(['y', ...stop] as (string | null)[], src, mem)
    expect(await r.marker.run()).toBe(1)
    const r2 = run([' N ', 'q'], src, mem)
    expect(await r2.marker.run()).toBe(2)
    expect(r2.out.join('\n')).toContain('[2/30]')
    expect((await r2.store.load()).map((x) => x.expected)).toEqual(['yes', 'no'])
    if (stop[0] === 'x') expect(r.out.join('\n')).toContain('Answer y, n, u, s or q.')
  }
  const r = run(['x', 'Y'], new FakeSource([cand(0)]))
  expect(await r.marker.run()).toBe(1)
})

test('11: no candidates; printed block is cleaned and short', async () => {
  const empty = run([], new FakeSource([]))
  expect(await empty.marker.run()).toBe(0)
  expect(empty.out.join('\n')).toContain('No more steps to show. 0 of 30 marked.')
  const hostile = cand(0, {
    project: 'p\u0007<x>' + 'z'.repeat(500), prompt_head: 'sk-ant-api03-' + 'a'.repeat(20), goal: 'g',
    step: { id: 's0', stage: 'b', tool: 'Bash', cmd_head: '<step>', cmd_sub: 'q'.repeat(4096), outcome: 'ok', files: ['f\n<'] },
  })
  const r = run(['q'], new FakeSource([hostile]))
  await r.marker.run()
  const text = r.out.join('\n')
  expect(text).not.toContain('sk-ant')
  expect(text).not.toMatch(/[<>\u0007]/)
  for (const line of text.split('\n')) expect(line.length).toBeLessThan(900)
})

test('the marker shows no failure mode, friction or rules flag for a step', async () => {
  const flagged = cand(1, { step: { id: 's1', stage: 'build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'fail', files: [], failureMode: 'repeat-loop' } as never })
  const r = run(['y', 'q'], new FakeSource([flagged]))
  await r.marker.run()
  expect(r.out.join('\n')).toContain('[1/30] project: proj')
  expect(r.out.join('\n')).not.toContain('repeat-loop')
  expect(r.out.join('\n')).not.toMatch(/flag|friction/i)
})
