import { afterEach, beforeEach, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FailureReporter } from '../monitoring/failure-reporter'
import { NodeFileStore } from '../node-file-store'
import type { CliEnv } from './cli-env'
import { ConfigCommand } from './config-command'

let dir: string
let out: string[]
let err: string[]
const file = () => join(dir, 'process-config.json')
const env = (): CliEnv => ({ pipelineDir: dir, eventsRoot: join(dir, 'events'), out: (s) => out.push(s), err: (s) => err.push(s), files: new NodeFileStore(), now: () => 0 })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tm-'))
  out = []
  err = []
})
afterEach(() => {
  chmodSync(dir, 0o700)
  rmSync(dir, { recursive: true, force: true })
})

test('sets, shows one, lists all', async () => {
  expect(await ConfigCommand.run(['judge', 'claude'], env())).toBe(0)
  expect(out.join('\n')).toContain('Set judge = claude')
  out = []
  expect(await ConfigCommand.run(['judge'], env())).toBe(0)
  expect(out[0]).toBe('judge claude (set)')
  expect(out[1]).toContain('for each finished task as a whole')
  expect(out.length).toBe(2)
  out = []
  expect(await ConfigCommand.run([], env())).toBe(0)
  expect(out.length).toBe(16) // judge.allow added by the privacy gate
})

test('off-machine setting needs the flag, in any position', async () => {
  const a = ['judge', 'hosted', 'https://x.example/v1', '--key-env', 'K']
  expect(await ConfigCommand.run(a, env())).toBe(2)
  expect(existsSync(file())).toBe(false)
  expect(err.join('\n')).toContain('Add --confirm-send-data')
  expect(err.join('\n')).not.toContain('Run it in a terminal instead')
  expect(await ConfigCommand.run([...a, '--confirm-send-data'], env())).toBe(0)
  expect(JSON.parse(readFileSync(file(), 'utf8')).judge.keyEnv).toBe('K')
  rmSync(file())
  expect(await ConfigCommand.run(['--confirm-send-data', ...a], env())).toBe(0)
  expect(JSON.parse(readFileSync(file(), 'utf8')).judge.url).toBe('https://x.example/v1')
  expect(await ConfigCommand.run(['judge', 'hosted', 'file:///etc/passwd', '--key-env', 'K', '--confirm-send-data'], env())).toBe(2)
})

test('usage errors exit 2; unwritable folder exits 1', async () => {
  expect(await ConfigCommand.run(['judge', 'claude', '--bogus'], env())).toBe(2)
  expect(err.join('\n')).toContain('usage: config [<key> [<value>] [--key-env NAME] [--model NAME] [--confirm-send-data]]')
  err = []
  expect(await ConfigCommand.run(['nope', '1'], env())).toBe(2)
  expect(await ConfigCommand.run(['nope'], env())).toBe(2)
  expect(await ConfigCommand.run(['judge', 'local', '--model'], env())).toBe(2)
  expect(await ConfigCommand.run(['thresholds.loopCount', 'x'], env())).toBe(2)
  if (process.getuid?.() === 0) return
  mkdirSync(join(dir, 'ro'))
  chmodSync(join(dir, 'ro'), 0o500)
  const e = { ...env(), pipelineDir: join(dir, 'ro') }
  err = []
  expect(await ConfigCommand.run(['judge', 'claude'], e)).toBe(1)
  expect(err.join('\n')).toContain('Could not write')
  chmodSync(join(dir, 'ro'), 0o700)
})

test('choosing a judge, or none, clears the notice of the old one and keeps an import notice', async () => {
  const reporter = new FailureReporter(dir, () => 1)
  await reporter.report('judge', new Error('x'))
  await reporter.report('ingest', new Error('y'))
  expect(await ConfigCommand.run(['judge', 'nonsense'], env())).toBe(2)
  expect((await FailureReporter.read(dir)).length).toBe(2)
  expect(await ConfigCommand.run(['judge', 'off'], env())).toBe(0)
  expect((await FailureReporter.read(dir)).map((n) => n.source)).toEqual(['ingest'])
})
