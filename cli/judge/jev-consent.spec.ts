import { expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader, type JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { TracemillCommand } from '../../hooks/tracemill-command'
import { AtomicConfigWriter } from '../config/atomic-config-writer'
import { NodeFileStore } from '../node-file-store'
import { JudgeChooser } from './judge-chooser'
import { JudgeGate } from './judge-gate'
import { SendPolicy } from './send-policy'

const HARNESSES = ['claude-code', 'agy', 'codex', 'opencode', '']

/** a real settings file in a test folder, changed through the real config writer */
async function world(work: (w: { set: (args: string[], options?: { keyEnv?: string; model?: string }, confirm?: boolean) => Promise<{ ok: boolean; message: string }>; settings: () => JudgeSettings; file: () => string; show: () => Promise<string[]> }) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'tm-jev-'))
  const path = join(dir, 'process-config.json')
  const writer = new AtomicConfigWriter(new NodeFileStore(), path, 'cli')
  try {
    await work({
      set: ([key, ...args], options = {}, confirm = false) => writer.apply({ key: key!, args, options, confirmSendData: confirm, via: 'terminal' }),
      settings: () => JudgeSettingsReader.from(readdirSync(dir).includes('process-config.json') ? JSON.parse(readFileSync(path, 'utf8')).judge : undefined),
      file: () => readFileSync(path, 'utf8'),
      show: () => writer.show(null),
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const env = { TYPESAFE_API_KEY: 'v', OTHER_KEY: 'w' }
const sends = (s: JudgeSettings) => HARNESSES.filter((h) => SendPolicy.decide(h, s).send)

test('jev needs the flag in a terminal; the notice says what goes where', async () => {
  await world(async (w) => {
    const no = await w.set(['judge', 'jev'])
    expect(no.ok).toBe(false)
    expect(no.message).toContain('sends data off this machine')
    expect(no.message).toContain('https://api.typesafe.ai')
    expect(no.message).toContain('TYPESAFE_API_KEY')
    expect(w.settings().kind).toBeNull()
    expect((await w.set(['judge', 'jev'], {}, true)).ok).toBe(true)
    expect(w.settings()).toMatchObject({ kind: 'jev', sendConsent: 'jev' })
    expect(sends(w.settings())).toEqual(HARNESSES)
    const c = await new JudgeChooser({ env }).choose(w.settings())
    expect(c.judge?.id).toBe('jev:jev-1.14.0')
    expect(await w.show()).toContain('judge.model (not set)')
  })
})

test('refused in chat', async () => {
  const ran: string[][] = []
  const cmd = new TracemillCommand({ run: async (argv) => (ran.push(argv), { exitCode: 0, stdout: '', stderr: '' }) }, '/p/cli/main.ts')
  expect(await cmd.handle('judge jev')).toContain('Run it in a terminal instead: bun /p/cli/main.ts config judge jev --confirm-send-data')
  expect(await cmd.handle('judge jev --confirm-send-data')).toContain('never sends data off this machine')
  expect(await cmd.handle('')).toContain('judge jev')
  expect(ran).toEqual([])
})

test('a settings file that names jev without a yes sends nothing, whichever other yes it holds', async () => {
  for (const extra of [{}, { sendConsent: 'claude' }, { sendConsent: 'agy' }, { sendConsent: 'hosted', sendConsentUrl: 'https://api.typesafe.ai/v1/systemone' }]) {
    const s = JudgeSettingsReader.from({ kind: 'jev', ...extra })
    expect(sends(s)).toEqual([])
    const c = await new JudgeChooser({ env }).choose(s)
    expect(c.judge).toBeNull()
    expect(c.reason).toContain('config judge jev --confirm-send-data')
  }
  expect(JudgeGate.allowCommand(JudgeSettingsReader.from({ kind: 'jev' }))).toBe('config judge jev --confirm-send-data')
})

test('the yes for jev never covers another judge, and another yes never covers jev', async () => {
  await world(async (w) => {
    await w.set(['judge', 'jev'], {}, true)
    await w.set(['judge', 'claude'])
    expect(sends(w.settings())).toEqual(['claude-code'])
    for (const kind of ['agy', 'hosted', 'endpoint'] as const) {
      const s = { ...w.settings(), kind, url: 'https://x.example/v1' }
      expect(SendPolicy.consented(s)).toBe(false)
    }
    // back to jev: asked again
    expect((await w.set(['judge', 'jev'])).ok).toBe(false)
    await w.set(['judge', 'jev'], {}, true)
    await w.set(['judge.allow', 'none'])
    expect(sends(w.settings())).toEqual([])
    expect((await new JudgeChooser({ env }).choose(w.settings())).judge).toBeNull()
  })
})

test('no key variable or model crosses between jev and another address', async () => {
  await world(async (w) => {
    await w.set(['judge', 'hosted', 'https://x.example/v1'], { keyEnv: 'OTHER_KEY', model: 'gpt' }, true)
    await w.set(['judge', 'jev'], {}, true)
    expect(w.settings()).toMatchObject({ keyEnv: null, model: null })
    expect((await new JudgeChooser({ env: { OTHER_KEY: 'w' } }).choose(w.settings())).reason).toContain('TYPESAFE_API_KEY')
    await w.set(['judge', 'jev'], { keyEnv: 'MY_JEV_KEY', model: 'jev-1.15.0' }, true)
    expect(w.settings()).toMatchObject({ keyEnv: 'MY_JEV_KEY', model: 'jev-1.15.0' })
    // an endpoint given without a key gets none
    await w.set(['judge', 'endpoint', 'https://y.example/v1'], {}, true)
    expect(w.settings().keyEnv).toBeNull()
  })
})

test('jev takes no address, and a key in place of a name is refused without being shown', async () => {
  await world(async (w) => {
    expect((await w.set(['judge', 'jev', 'https://x.example'], {}, true)).message).toContain('judge jev takes no address')
    const secret = 'ts-live-abcdefghijklmnopqrstuvwxyz0123456789'
    const r = await w.set(['judge', 'jev'], { keyEnv: secret }, true)
    expect(r.ok).toBe(false)
    expect(r.message).not.toContain(secret)
  })
})
