import { afterEach, beforeEach, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ConfigLoader } from '../../hooks/process/config'
import type { FileStore } from '../../hooks/process/file-store'
import { NodeFileStore } from '../node-file-store'
import { JudgeSentData } from '../../hooks/process/settings/judge-sent-data'
import { AtomicConfigWriter } from './atomic-config-writer'
import type { ConfigRequest } from './config-writer'

const CLI = 'bun /abs/cli/main.ts'
let dir: string
let path: string
let writer: AtomicConfigWriter

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tm-'))
  path = join(dir, 'pipeline', 'process-config.json')
  writer = new AtomicConfigWriter(new NodeFileStore(), path, CLI)
})
afterEach(() => {
  chmodSync(dir, 0o700)
  rmSync(dir, { recursive: true, force: true })
})

const req = (key: string, args: string[], extra: Partial<ConfigRequest> = {}): ConfigRequest => ({ key, args, options: {}, confirmSendData: false, via: 'terminal', ...extra })
const folder = () => join(dir, 'pipeline')
const files = () => readdirSync(folder()).sort()
const mode = (p: string) => statSync(p).mode & 0o777

test('C-01: creates the file 0600, then keeps a .bak', async () => {
  const r = await writer.apply(req('judge', ['claude']))
  expect(r).toMatchObject({ ok: true, changed: true })
  expect(r.message).toContain('Set judge = claude.')
  expect(r.message).toContain('Takes effect at the next build; no restart needed.')
  expect(mode(path)).toBe(0o600)
  expect(readFileSync(path, 'utf8')).toBe('{\n  "judge": {\n    "kind": "claude"\n  }\n}\n')
  expect(existsSync(`${path}.bak`)).toBe(false)
  const first = readFileSync(path, 'utf8')
  await writer.apply(req('thresholds.loopCount', ['4']))
  expect(readFileSync(`${path}.bak`, 'utf8')).toBe(first)
  expect(mode(`${path}.bak`)).toBe(0o600)
  expect(files()).toEqual(['process-config.json', 'process-config.json.bak'])
})

test('same value twice: changed false', async () => {
  await writer.apply(req('viewer.autoBuild', ['false']))
  const r = await writer.apply(req('viewer.autoBuild', ['false']))
  expect(r).toMatchObject({ ok: true, changed: false, message: 'viewer.autoBuild = false was already set.' })
  expect(existsSync(`${path}.bak`)).toBe(false)
})

test('other keys survive and the loader sees the change', async () => {
  mkdirSync(folder(), { recursive: true })
  const original = { mapping: [{ tool: 'Bash', group: 'g', step: 's' }], stages: { detect: 'done' }, mystery: { a: [1, 2] }, thresholds: { idleMs: 5000 } }
  writeFileSync(path, JSON.stringify(original))
  await writer.apply(req('thresholds.loopCount', ['4']))
  const after = JSON.parse(readFileSync(path, 'utf8'))
  expect(after).toEqual({ ...original, thresholds: { idleMs: 5000, loopCount: 4 } })
  expect(ConfigLoader.merge(after).thresholds.loopCount).toBe(4)
  await writer.apply(req('thresholds.too_few', ['8']))
  expect(ConfigLoader.merge(JSON.parse(readFileSync(path, 'utf8'))).thresholds.tooFew).toBe(8)
})

test('refusals leave the file alone and no temp or .bak', async () => {
  mkdirSync(folder(), { recursive: true })
  for (const body of [null, '{not json', '[1,2]', '"x"', 'null']) {
    if (body !== null) writeFileSync(path, body)
    for (const r of [await writer.apply(req('nope', ['1'])), await writer.apply(req('thresholds.loopCount', ['abc'])), await writer.apply(req('thresholds.loopCount', ['4']))]) {
      if (body === null || r.message.includes('unknown') || r.message.includes('whole number')) continue
      expect(r.ok).toBe(false)
      expect(r.message).toBe(`${path} is not valid JSON, so nothing was changed. Fix it or delete it first.`)
    }
    if (body !== null) expect(readFileSync(path, 'utf8')).toBe(body)
    expect(files().filter((f) => f !== 'process-config.json')).toEqual([])
    rmSync(path, { force: true })
  }
  const r = await writer.apply(req('nope', ['1']))
  expect(r).toMatchObject({ ok: false, changed: false })
})

test('read-only folder: Could not write, old file intact, no temp', async () => {
  if (process.getuid?.() === 0) return
  mkdirSync(folder(), { recursive: true })
  writeFileSync(path, '{"viewer":{"autoBuild":true}}')
  chmodSync(folder(), 0o500)
  const r = await writer.apply(req('viewer.autoBuild', ['false']))
  chmodSync(folder(), 0o700)
  expect(r.ok).toBe(false)
  expect(r.message).toStartWith('Could not write')
  expect(r.message).toEndWith('Nothing was changed.')
  expect(readFileSync(path, 'utf8')).toBe('{"viewer":{"autoBuild":true}}')
  expect(files()).toEqual(['process-config.json'])
})

test('a failing rename leaves the original and removes the temp', async () => {
  mkdirSync(folder(), { recursive: true })
  writeFileSync(path, '{"viewer":{"autoBuild":true}}')
  const real = new NodeFileStore()
  const broken: FileStore = new Proxy(real, { get: (t, k) => (k === 'rename' ? async () => { throw new Error('disk gone') } : (t as any)[k].bind(t)) })
  const r = await new AtomicConfigWriter(broken, path, CLI).apply(req('viewer.autoBuild', ['false']))
  expect(r.ok).toBe(false)
  expect(r.message).toContain('Could not write')
  expect(r.message).toContain('disk gone')
  expect(readFileSync(path, 'utf8')).toBe('{"viewer":{"autoBuild":true}}')
  expect(files().filter((f) => f.includes('.tmp-'))).toEqual([])
})

test('C-03: off-machine settings need the terminal and the flag', async () => {
  const cases: [string, string[], string][] = [
    ['judge', ['hosted', 'https://x.example/v1'], '--key-env K'],
    ['judge', ['endpoint', 'https://x.example/v1'], ''],
    ['judge', ['endpoint', 'http://localhost:9/v1'], ''],
    ['judge.url', ['https://x.example'], ''],
  ]
  for (const [key, args, flags] of cases) {
    const options = flags ? { keyEnv: 'K' } : {}
    const no = await writer.apply(req(key, args, { options }))
    expect(no.ok).toBe(false)
    expect(no.message).toStartWith('This setting sends data off this machine.')
    expect(no.message).toContain('What is sent:')
    expect(no.message).toContain('Where:')
    expect(no.message).toContain('sends data off this machine')
    expect(no.message).toContain(args[args.length - 1].replace(/^https?:\/\//, ''))
    expect(no.message).toEndWith('Nothing was changed. Add --confirm-send-data to apply it.')
    expect(existsSync(path)).toBe(false)
    const slash = await writer.apply(req(key, args, { options, via: 'slash', confirmSendData: true }))
    expect(slash.ok).toBe(false)
    expect(slash.message).toContain(`Run it in a terminal instead: ${CLI} config ${key} ${args.join(' ')}${flags ? ` ${flags}` : ''} --confirm-send-data`)
    expect(existsSync(path)).toBe(false)
  }
  const yes = await writer.apply(req('judge', ['hosted', 'https://x.example/v1'], { options: { keyEnv: 'K' }, confirmSendData: true }))
  expect(yes).toMatchObject({ ok: true, changed: true })
  expect(yes.message).toContain('What is sent:')
  expect(yes.message).toContain('Where: https://x.example/v1')
  // the yes is saved with the address it was given for (privacy gate)
  expect(JSON.parse(readFileSync(path, 'utf8')).judge).toEqual({ kind: 'hosted', url: 'https://x.example/v1', sendConsent: 'hosted', sendConsentUrl: 'https://x.example/v1', keyEnv: 'K' })
})

test('slash refusal shows no command for unsafe characters', async () => {
  const r = await writer.apply(req('judge', ['endpoint', 'https://x.example/~u'], { via: 'slash' }))
  expect(r.ok).toBe(false)
  expect(r.message).toContain('Not applied: the setting holds characters a terminal command cannot show safely.')
  expect(r.message).not.toContain('Run it in a terminal')
})

test('C-04: a key in the environment reaches no file, message or output', async () => {
  const canary = 'sk-ant-api03-canary-canary-1234'
  process.env.K_CANARY = canary
  try {
    const out: string[] = []
    out.push((await writer.apply(req('judge', ['endpoint', 'https://x.example/v1'], { options: { keyEnv: 'K_CANARY' }, confirmSendData: true }))).message)
    out.push(...(await writer.show(null)))
    out.push((await writer.apply(req('judge.keyEnv', [canary]))).message)
    expect(out.join('\n')).not.toContain(canary)
    for (const f of files()) expect(readFileSync(join(folder(), f), 'utf8')).not.toContain(canary)
    expect(JSON.parse(readFileSync(path, 'utf8')).judge.keyEnv).toBe('K_CANARY')
  } finally {
    delete process.env.K_CANARY
  }
})

test('show lists defaults, set values and unset judge keys', async () => {
  const before = await writer.show(null)
  expect(before).toContain('thresholds.loopCount 3 (default)')
  expect(before).toContain('viewer.autoBuild true (default)')
  expect(before).toContain('thresholds.too_few 5 (default)')
  expect(before).toContain('judge (not set)')
  expect(before).toContain('judge.url (not set)')
  expect(before).toContain('judge.budgetTokens 100000 (default)')
  expect(before).toContain('judge.allow none (default)')
  expect(before.length).toBe(16)
  await writer.apply(req('thresholds.loopCount', ['4']))
  await writer.apply(req('judge', ['claude']))
  expect(await writer.show('thresholds.loopCount')).toEqual(['thresholds.loopCount 4 (set)'])
  const judge = await writer.show('judge')
  expect([judge.length, judge[0]]).toEqual([2, 'judge claude (set)'])
  // what a judge that is on reads, about steps and about whole tasks
  expect(judge[1]).toContain(JudgeSentData.text())
  expect(judge[1]).toContain('config judge off')
  await writer.apply(req('judge', ['off']))
  expect(await writer.show('judge')).toEqual(['judge off (set)'])
  expect((await writer.show('mapping'))[0]).toContain('unknown setting mapping')
  writeFileSync(path, '{bad')
  const bad = await writer.show(null)
  expect(bad[0]).toBe('config file is not valid JSON; showing defaults')
  expect(bad).toContain('thresholds.loopCount 3 (default)')
})
