import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { LabPlanReader } from './lab-plan-reader'

let base = ''
let outside = ''

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'lab-plan-base-'))
  outside = mkdtempSync(join(tmpdir(), 'lab-plan-outside-'))
  mkdirSync(join(base, 't1'))
})

afterAll(() => {
  rmSync(base, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

const plan = (over: Record<string, unknown> = {}): string => JSON.stringify({
  v: 1, name: 'demo', seed: 7, repeats: 2, timeoutMs: 60000, checkTimeoutMs: 30000,
  tasks: [{ id: 't1', set: 'learn', dir: 't1', prompt: 'fix it', check: ['bun', 'test'], protect: ['test.ts'] }],
  harnesses: [
    { id: 'bare', model: 'm1', command: ['agent', '{prompt}'], env: {} },
    { id: 'h', model: 'm1', command: ['agent', '{prompt}'], env: { K: 'v' } },
  ],
  ...over,
})

const read = (text: string): ReturnType<typeof LabPlanReader.read> => LabPlanReader.read(text, base)

describe('LabPlanReader', () => {
  test('reads a valid plan and resolves each task dir inside the plan folder', () => {
    const p = read(plan())
    expect(p.name).toBe('demo')
    expect(p.tasks[0].dir).toBe(join(base, 't1'))
    expect(p.harnesses.map((h) => h.id)).toEqual(['bare', 'h'])
  })

  test('bad JSON is refused in one plain sentence', () => {
    expect(() => read('{')).toThrow(/not valid JSON/)
  })

  test('duplicate task or harness ids are refused', () => {
    const task = { id: 't1', set: 'learn', dir: 't1', prompt: 'p', check: ['bun'], protect: [] }
    expect(() => read(plan({ tasks: [task, task] }))).toThrow(/duplicate/)
    const harness = { id: 'bare', model: 'm1', command: ['agent'], env: {} }
    expect(() => read(plan({ harnesses: [harness, harness] }))).toThrow(/duplicate/)
  })

  test('empty task or harness lists are refused', () => {
    expect(() => read(plan({ tasks: [] }))).toThrow(/tasks/)
    expect(() => read(plan({ harnesses: [] }))).toThrow(/harnesses/)
  })

  test('an absolute dir is refused', () => {
    expect(() => read(plan({ tasks: [{ id: 't1', set: 'learn', dir: outside, prompt: 'p', check: ['bun'], protect: [] }] }))).toThrow(/dir/)
  })

  test('a dir that leaves the plan folder with .. is refused', () => {
    expect(() => read(plan({ tasks: [{ id: 't1', set: 'learn', dir: '../x', prompt: 'p', check: ['bun'], protect: [] }] }))).toThrow(/dir/)
  })

  test('a dir that leaves the plan folder through a symlink is refused', () => {
    symlinkSync(outside, join(base, 'escape-link'))
    expect(() => read(plan({ tasks: [{ id: 't1', set: 'learn', dir: 'escape-link', prompt: 'p', check: ['bun'], protect: [] }] }))).toThrow(/dir/)
  })

  test('repeats outside 1 to 50 are refused', () => {
    expect(() => read(plan({ repeats: 0 }))).toThrow(/repeats/)
    expect(() => read(plan({ repeats: 51 }))).toThrow(/repeats/)
  })

  test('timeouts outside 1 s to 2 h are refused', () => {
    expect(() => read(plan({ timeoutMs: 500 }))).toThrow(/timeoutMs/)
    expect(() => read(plan({ timeoutMs: 7200001 }))).toThrow(/timeoutMs/)
    expect(() => read(plan({ checkTimeoutMs: 999 }))).toThrow(/checkTimeoutMs/)
  })

  test('more than one model across harnesses is refused', () => {
    const harnesses = [
      { id: 'bare', model: 'm1', command: ['agent'], env: {} },
      { id: 'h', model: 'm2', command: ['agent'], env: {} },
    ]
    expect(() => read(plan({ harnesses }))).toThrow(/same model/)
  })

  test('a protect entry that leaves the copy is refused', () => {
    expect(() => read(plan({ tasks: [{ id: 't1', set: 'learn', dir: 't1', prompt: 'p', check: ['bun'], protect: ['../x'] }] }))).toThrow(/protect/)
  })

  test('an unknown set is refused', () => {
    expect(() => read(plan({ tasks: [{ id: 't1', set: 'train', dir: 't1', prompt: 'p', check: ['bun'], protect: [] }] }))).toThrow(/set/)
  })
})
