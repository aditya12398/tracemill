import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { NodeFileStore } from '../node-file-store'
import type { CliEnv } from './cli-env'
import { LabCommand } from './lab-command'

const USAGE = 'usage: lab run <plan.json> [--max-runs N] [--minutes N] [--sealed] | lab report <plan.json> [--open-sealed]'
let dir = ''
let plan = ''

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'lab-command-'))
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

beforeEach(() => {
  rmSync(join(dir, 'src'), { recursive: true, force: true })
  rmSync(join(dir, 'demo.runs.jsonl'), { force: true })
  rmSync(join(dir, 'demo.work'), { recursive: true, force: true })
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'test.ts'), 'x')
  plan = join(dir, 'demo.json')
  writeFileSync(plan, JSON.stringify({
    v: 1, name: 'demo', seed: 1, repeats: 1, timeoutMs: 60000, checkTimeoutMs: 30000,
    tasks: [{ id: 't1', set: 'learn', dir: 'src', prompt: 'fix', check: ['bun', '-e', 'process.exit(0)'], protect: [] }],
    harnesses: [{ id: 'h', model: 'm1', command: ['no-such-agent-for-lab-test'], env: {} }],
  }))
})

const setup = () => {
  const out: string[] = []
  const err: string[] = []
  const env: CliEnv = { pipelineDir: dir, eventsRoot: dir, out: (s) => out.push(s), err: (s) => err.push(s), files: new NodeFileStore(), now: () => 5000 }
  return { out, err, env }
}

describe('LabCommand', () => {
  test('no arguments prints the usage and returns 2', async () => {
    const { err, env } = setup()
    expect(await LabCommand.run([], env)).toBe(2)
    expect(err).toEqual([USAGE])
  })

  test('run with a plan that cannot be read says so and returns 2', async () => {
    const { err, env } = setup()
    expect(await LabCommand.run(['run', join(dir, 'missing.json')], env)).toBe(2)
    expect(err[0]).toMatch(/cannot read plan/)
  })

  test('a plan that is not valid is refused with the reader message', async () => {
    const { err, env } = setup()
    writeFileSync(join(dir, 'bad.json'), '{')
    expect(await LabCommand.run(['run', join(dir, 'bad.json')], env)).toBe(2)
    expect(err[0]).toMatch(/not valid JSON/)
  })

  test('--max-runs and --minutes must be positive numbers', async () => {
    const { err, env } = setup()
    expect(await LabCommand.run(['run', plan, '--max-runs', '0'], env)).toBe(2)
    expect(err.pop()).toBe('--max-runs must be a whole number of at least 1')
    expect(await LabCommand.run(['run', plan, '--minutes', 'x'], env)).toBe(2)
    expect(err.pop()).toBe('--minutes must be a number above 0')
  })

  test('run writes the ledger next to the plan and prints the counts', async () => {
    const { out, env } = setup()
    expect(await LabCommand.run(['run', plan], env)).toBe(0)
    expect(out.at(-1)).toBe('done 0, skipped 0, broken 1, left 1')
    expect(existsSync(join(dir, 'demo.runs.jsonl'))).toBe(true)
  })

  test('report with no runs says no numbers yet', async () => {
    const { out, env } = setup()
    expect(await LabCommand.run(['report', plan], env)).toBe(0)
    expect(out.join('\n')).toContain('no numbers yet')
    expect(out.join('\n')).toContain('Runs: 0 of 1.')
  })
})
