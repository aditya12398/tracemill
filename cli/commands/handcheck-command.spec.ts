import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { JsonlHandCheckLog } from '../handcheck/jsonl-hand-check-log'
import { SampleSetFile } from '../handcheck/sample-set-file'
import type { CliEnv } from './cli-env'
import { HandCheckCommand } from './handcheck-command'

const USAGE = 'usage: handcheck draw|run|status|experiments ...'
const SET = '/p/handcheck/loop.json'

const setup = () => {
  const files = new MemoryFileStore()
  const out: string[] = []
  const err: string[] = []
  const env: CliEnv = { pipelineDir: '/p', eventsRoot: '/e', out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => 5000 }
  return { files, out, err, env }
}

const outputs = (n: number, detector = 'loop') => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: `c${String(i).padStart(3, '0')}`, text: `text ${i}`, predicted: 'yes' })))

/** a drawn set where the first `right` items are marked right; the rest are marked wrong */
const mark = async (files: MemoryFileStore, path: string, right: number) => {
  const set = SampleSetFile.parse((await files.read(path))!)
  const items = set.items.map((item, i) => ({ ...item, expected: i < right ? item.predicted : 'none' }))
  await files.write(path, SampleSetFile.serialize({ ...set, items }))
}

describe('HandCheckCommand', () => {
  test('draw, run pass and run low confidence print the exact lines', async () => {
    const { files, out, err, env } = setup()
    await files.write('/o.json', outputs(100))
    expect(await HandCheckCommand.run(['draw', 'loop', '--outputs', '/o.json'], env)).toBe(0)
    expect(out.pop()).toBe(`drew 30 samples: ${SET}; mark each "expected" then run: tracemill handcheck run loop`)

    await mark(files, SET, 29)
    expect(await HandCheckCommand.run(['run', 'loop'], env)).toBe(0)
    expect(out.pop()).toBe('handcheck loop: 29 of 30 right, precision 96.7%, Wilson lower 83.3% -> pass')

    await mark(files, SET, 28)
    expect(await HandCheckCommand.run(['run', 'loop'], env)).toBe(0)
    expect(out.pop()).toBe(
      'handcheck loop: 28 of 30 right, precision 93.3%, Wilson lower 78.7% -> low confidence (needs precision >= 90% and Wilson lower >= 80%, that is 29 of 30)',
    )
    expect(err).toEqual([])
  })

  test('status and experiments print one line per row; empty messages', async () => {
    const { files, out, env } = setup()
    expect(await HandCheckCommand.run(['status'], env)).toBe(0)
    expect(out.pop()).toBe('no hand-checks recorded')
    expect(await HandCheckCommand.run(['experiments'], env)).toBe(0)
    expect(out.pop()).toBe('no experiments recorded')

    await files.write('/o.json', outputs(100))
    await HandCheckCommand.run(['draw', 'loop', '--outputs', '/o.json'], env)
    await mark(files, SET, 25)
    await HandCheckCommand.run(['run', 'loop'], env)
    out.length = 0
    expect(await HandCheckCommand.run(['status'], env)).toBe(0)
    expect(out).toEqual([`loop | 25/30 | 83.3% | 66.4% | low confidence | ${new Date(5000).toISOString()}`])
    out.length = 0
    expect(await HandCheckCommand.run(['experiments'], env)).toBe(0)
    expect(out.length).toBe(1)
    expect(out[0].split(' | ')[1]).toBe('unmet')
    expect(out[0]).toContain('25 of 30 right')
  })

  test('missing arguments and unknown subcommand return 2 with the usage line', async () => {
    const { err, env } = setup()
    expect(await HandCheckCommand.run([], env)).toBe(2)
    expect(await HandCheckCommand.run(['nope'], env)).toBe(2)
    expect(await HandCheckCommand.run(['draw', 'loop'], env)).toBe(2)
    expect(await HandCheckCommand.run(['run'], env)).toBe(2)
    expect(err.every((line) => line === USAGE)).toBe(true)
    expect(err.length).toBe(4)
  })

  test('an Error from the runner returns 2 and prints its message', async () => {
    const { err, env } = setup()
    expect(await HandCheckCommand.run(['run', 'loop'], env)).toBe(2)
    expect(err.pop()).toBe('no sample set: run draw first')
  })

  test('H-10 shape: loop passes, correction fails', async () => {
    const { files, env } = setup()
    await files.write('/o.json', outputs(100))
    for (const detector of ['correction', 'rework', 'loop']) {
      const path = `/p/handcheck/${detector}.json`
      await HandCheckCommand.run(['draw', detector, '--outputs', '/o.json'], env)
      await mark(files, path, detector === 'loop' ? 30 : 20)
      await HandCheckCommand.run(['run', detector], env)
    }
    const log = new JsonlHandCheckLog(files, '/p/handchecks.jsonl')
    expect(await log.passes('loop')).toBe(true)
    expect(await log.passes('correction')).toBe(false)
  })
})
