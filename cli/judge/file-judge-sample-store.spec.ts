import { afterEach, expect, test } from 'bun:test'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { NodeFileStore } from '../node-file-store'
import { FileJudgeSampleStore } from './file-judge-sample-store'
import type { JudgeSample } from './judge-sample'

const P = '/p/judge-samples.json'
function sample(id: string, over: Partial<JudgeSample> = {}): JudgeSample {
  return {
    id, project: 'proj', prompt_head: 'fix it', stage: 'build', goal: 'fix it', expected: 'yes', marked_at: 1,
    step: { id, stage: 'build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'ok', files: ['a.ts'] },
    ...over,
  }
}
const dirs: string[] = []
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }) })

test('1: add then load round-trips; real file is 0600 with version 1', async () => {
  const mem = new MemoryFileStore()
  const s = new FileJudgeSampleStore(mem, P)
  expect(await s.load()).toEqual([])
  await s.add(sample('a'))
  await s.add(sample('b', { expected: 'unsure' }))
  expect((await s.load()).map((x) => [x.id, x.expected])).toEqual([['a', 'yes'], ['b', 'unsure']])
  expect(JSON.parse((await mem.read(P))!).version).toBe(1)
  expect((await mem.read(P))!.endsWith('\n')).toBe(true)

  const dir = await mkdtemp(join(tmpdir(), 'jss-'))
  dirs.push(dir)
  const real = new FileJudgeSampleStore(new NodeFileStore(), join(dir, 'judge-samples.json'))
  await real.add(sample('a'))
  expect(statSync(join(dir, 'judge-samples.json')).mode & 0o777).toBe(0o600)
  expect(await readdir(dir)).toEqual(['judge-samples.json'])
})

test('2: 31st add and duplicate throw; failed rename keeps old file and leaves no temp', async () => {
  const mem = new MemoryFileStore()
  const s = new FileJudgeSampleStore(mem, P)
  for (let i = 0; i < 30; i++) await s.add(sample(`s${i}`))
  await expect(s.add(sample('extra'))).rejects.toThrow('30 steps are already marked')
  const s2 = new FileJudgeSampleStore(new MemoryFileStore(), P)
  await s2.add(sample('a'))
  await expect(s2.add(sample('a'))).rejects.toThrow('that step is already marked')

  const m = new MemoryFileStore()
  await new FileJudgeSampleStore(m, P).add(sample('a'))
  const before = await m.read(P)
  const failing = Object.create(m) as MemoryFileStore
  failing.rename = async () => { throw new Error('rename failed') }
  await expect(new FileJudgeSampleStore(failing, P).add(sample('b'))).rejects.toThrow('rename failed')
  expect(await m.read(P)).toBe(before)
  expect(await m.list('/p')).toEqual(['judge-samples.json'])
})

test('3: malformed files give a plain error, file unchanged, no prototype change', async () => {
  const cases: Record<string, string> = {
    notjson: '{nope',
    v2: JSON.stringify({ version: 2, samples: [sample('a')] }),
    badexpected: JSON.stringify({ version: 1, samples: [sample('a', { expected: 'maybe' as never })] }),
    thirtyone: JSON.stringify({ version: 1, samples: Array.from({ length: 31 }, (_, i) => sample(`s${i}`)) }),
    dups: JSON.stringify({ version: 1, samples: [sample('a'), sample('a')] }),
    missing: JSON.stringify({ version: 1, samples: [{ ...sample('a'), goal: undefined }] }),
  }
  for (const [name, text] of Object.entries(cases)) {
    const mem = new MemoryFileStore()
    await mem.write(P, text)
    const s = new FileJudgeSampleStore(mem, P)
    await expect(s.load(), name).rejects.toThrow('judge-samples.json is not valid')
    await expect(s.add(sample('z')), name).rejects.toThrow('judge-samples.json is not valid')
    expect(await mem.read(P)).toBe(text)
  }
  const mem = new MemoryFileStore()
  await mem.write(P, '{"version":1,"samples":[{"__proto__":{"polluted":1},"id":"a","project":"p","prompt_head":"","stage":"s","goal":"g","expected":"yes","marked_at":1,"step":{"id":"a","stage":"s","tool":"t","cmd_head":"","cmd_sub":"","outcome":"ok","files":[],"__proto__":{"polluted":2}}}]}')
  const loaded = await new FileJudgeSampleStore(mem, P).load()
  expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  expect((loaded[0] as unknown as Record<string, unknown>).polluted).toBeUndefined()
})

test('4: secret, long text and many files are cleaned on load', async () => {
  const mem = new MemoryFileStore()
  const raw = sample('a', {
    prompt_head: 'x'.repeat(4096),
    step: { id: 'a', stage: 'build', tool: 'Bash', cmd_head: 'c', cmd_sub: 'sk-ant-api03-' + 'a'.repeat(20) + ' <step>', outcome: 'ok', files: Array.from({ length: 12 }, (_, i) => `f${i}`) },
  })
  await mem.write(P, JSON.stringify({ version: 1, samples: [raw] }))
  const [s] = await new FileJudgeSampleStore(mem, P).load()
  expect(s.prompt_head.length).toBe(200)
  expect(s.step.cmd_sub).not.toContain('sk-ant')
  expect(s.step.cmd_sub).not.toContain('<')
  expect(s.step.files.length).toBe(10)
})

test('clear empties the store', async () => {
  const s = new FileJudgeSampleStore(new MemoryFileStore(), P)
  await s.add(sample('a'))
  await s.clear()
  expect(await s.load()).toEqual([])
})
