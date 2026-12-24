import { expect, test } from 'bun:test'

import { ConfigKeys } from './config-keys'
import { JudgeSettingsReader } from './judge-settings'
import { LocalModelAllowlist } from './local-model-allowlist'

const URL1 = 'https://x.example/v1'
const plan = (name: string, args: string[], options = {}) => ConfigKeys.plan(name, args, options)

test('names are the 16 table keys, sorted; unknown keys are refused', () => {
  expect(ConfigKeys.names()).toEqual([
    'judge', 'judge.allow', 'judge.budgetTokens', 'judge.keyEnv', 'judge.model', 'judge.url',
    'thresholds.awayMs', 'thresholds.costMs', 'thresholds.costTokens', 'thresholds.idleMs', 'thresholds.loopCount',
    'thresholds.loopFailures', 'thresholds.stallCalls', 'thresholds.too_few', 'viewer.autoBuild', 'viewer.openOnStart',
  ])
  expect(ConfigKeys.find('mapping')).toBeNull()
  expect(() => plan('mapping', ['x'])).toThrow(`unknown setting mapping. Settings: ${ConfigKeys.names().join(', ')}`)
  expect(() => plan('__proto__', ['x'])).toThrow('unknown setting')
})

test('whole numbers and booleans', () => {
  expect(plan('thresholds.loopCount', ['4'])).toMatchObject({ sets: [{ path: ['thresholds', 'loopCount'], value: 4 }], send: null, summary: 'thresholds.loopCount = 4' })
  expect(plan('thresholds.too_few', ['8']).sets[0].path).toEqual(['thresholds', 'too_few'])
  expect(plan('thresholds.loopFailures', ['0']).sets[0].value).toBe(0)
  for (const bad of ['abc', '-1', '1.5', '1e3', '0x10', '99999', '', ' 4', '1234567890123', '+4']) {
    expect(() => plan('thresholds.loopCount', [bad]), bad).toThrow('thresholds.loopCount must be a whole number from 1 to 1000')
  }
  expect(() => plan('thresholds.loopCount', [])).toThrow('thresholds.loopCount takes one value')
  expect(() => plan('thresholds.loopCount', ['1', '2'])).toThrow('takes one value')
  expect(() => plan('thresholds.idleMs', ['999'])).toThrow('from 1000 to 864000000')
  expect(plan('judge.budgetTokens', ['0']).sets[0].value).toBe(0)
  expect(plan('viewer.autoBuild', ['false']).sets[0]).toEqual({ path: ['viewer', 'autoBuild'], value: false })
  for (const bad of ['yes', 'True', '1', '']) expect(() => plan('viewer.autoBuild', [bad])).toThrow('viewer.autoBuild must be true or false')
})

test('judge plans and what leaves the machine', () => {
  for (const [args, opts] of [[['off'], {}], [['claude'], {}], [['local'], {}], [['local'], { model: 'Selene-1-Mini-Llama-3.1-8B' }]] as const) {
    expect(plan('judge', [...args], opts).send).toBeNull()
  }
  // agy sends steps to Google, so it needs --confirm-send-data
  for (const opts of [{}, { model: 'gemini-4-hydrogen-low' }]) expect(plan('judge', ['agy'], opts).send).toEqual({ what: expect.stringContaining('steps'), where: expect.stringContaining('Google') })
  expect(plan('judge', ['agy']).summary).toBe('judge = agy (gemini-4-hydrogen-low)')
  const gemini = plan('judge', ['gemini'])
  expect(gemini.sets).toEqual([
    { path: ['judge', 'kind'], value: 'hosted' },
    { path: ['judge', 'url'], value: 'https://generativelanguage.googleapis.com/v1beta/openai' },
    // the yes is saved with the address it was given for (privacy gate)
    { path: ['judge', 'sendConsent'], value: 'hosted' },
    { path: ['judge', 'sendConsentUrl'], value: 'https://generativelanguage.googleapis.com/v1beta/openai' },
    { path: ['judge', 'keyEnv'], value: 'GEMINI_API_KEY' },
    { path: ['judge', 'model'], value: 'gemini-2.5-flash' },
  ])
  expect(gemini.send).not.toBeNull()
  const deepseek = plan('judge', ['deepseek'], { model: 'deepseek-flash' })
  expect(deepseek.sets).toEqual([
    { path: ['judge', 'kind'], value: 'hosted' },
    { path: ['judge', 'url'], value: 'https://api.deepseek.com/v1' },
    { path: ['judge', 'sendConsent'], value: 'hosted' },
    { path: ['judge', 'sendConsentUrl'], value: 'https://api.deepseek.com/v1' },
    { path: ['judge', 'keyEnv'], value: 'DEEPSEEK_API_KEY' },
    { path: ['judge', 'model'], value: 'deepseek-flash' },
  ])
  expect(deepseek.send).not.toBeNull()
  expect(plan('judge', ['local'], { model: 'Selene-1-Mini-Llama-3.1-8B' }).sets.map((s) => s.path.join('.'))).toEqual(['judge.kind', 'judge.model'])
  const hosted = plan('judge', ['hosted', URL1], { keyEnv: 'X_KEY' })
  expect(hosted.send!.where).toContain('https://x.example/v1')
  expect(hosted.send!.where).toContain('X_KEY')
  expect(hosted.send!.what).toContain('200 characters')
  expect(hosted.sets.map((s) => s.path.join('.'))).toEqual(['judge.kind', 'judge.url', 'judge.sendConsent', 'judge.sendConsentUrl', 'judge.keyEnv'])
  expect(plan('judge', ['endpoint', URL1]).send).not.toBeNull()
  expect(plan('judge', ['endpoint', 'http://localhost:1/v1']).send).not.toBeNull()
  expect(() => plan('judge', ['hosted', 'http://x.example'], { keyEnv: 'K' })).toThrow()
  expect(() => plan('judge', ['hosted', URL1])).toThrow('judge hosted needs --key-env NAME: the environment variable that holds your key')
  expect(() => plan('judge', ['claude'], { model: 'x' })).toThrow('judge claude takes no options')
  expect(() => plan('judge', ['local'], { model: 'llama3' })).toThrow('llama3 is not on the list of Apache-2.0 judge models (Selene Mini 8B, Flow Judge 3.8B)')
  expect(() => plan('judge', [])).toThrow('judge needs one of: off, claude, agy, gemini, deepseek, jev, local, hosted, endpoint')
  expect(() => plan('judge', ['bogus'])).toThrow('judge needs one of')
  expect(plan('judge.url', ['http://localhost:1/v1']).send).toBeNull()
  expect(plan('judge.url', ['https://x.example/v1']).send).not.toBeNull()
  expect(() => plan('judge.url', ['http://x.example'])).toThrow()
  expect(plan('judge.model', ['my-model:1b']).sets[0].value).toBe('my-model:1b')
  expect(() => plan('judge.model', ['a b'])).toThrow()
})

test('no key, address or model of one judge is carried to the next', () => {
  const saved = (...plans: ReturnType<typeof plan>[]) => {
    const judge: Record<string, unknown> = {}
    for (const p of plans) for (const s of p.sets) judge[s.path[1]!] = s.value
    return JudgeSettingsReader.from(judge)
  }
  const deepseek = plan('judge', ['deepseek'])
  // a new address, on or off this machine, gets no key until one is named for it
  for (const url of [URL1, 'http://localhost:1/v1']) expect(saved(deepseek, plan('judge.url', [url]))).toMatchObject({ url, keyEnv: null })
  expect(saved(deepseek, plan('judge.url', [URL1]), plan('judge.keyEnv', ['X_KEY'])).keyEnv).toBe('X_KEY')
  expect(saved(deepseek, plan('judge', ['agy'])).model).toBeNull()
  expect(saved(deepseek, plan('judge', ['local'])).model).toBeNull()
})

test('key variable names: a name only, never a key', () => {
  expect(plan('judge.keyEnv', ['MY_KEY']).sets[0].value).toBe('MY_KEY')
  const secret = 'sk-ant-api03-xxxxxxxxxxxxxxxxxxxx'
  for (const bad of ['lowercase', secret, 'A;B', 'A B', '']) {
    expect(() => plan('judge.keyEnv', [bad]), bad).toThrow('is not an environment variable name. Put the key in an environment variable (for example TRACEMILL_JUDGE_KEY) and give its name here. The key itself is never stored.')
  }
  try { plan('judge.keyEnv', [secret]) } catch (e) { expect((e as Error).message).not.toContain('xxxxxxxx') }
  expect(() => plan('judge', ['endpoint', URL1], { keyEnv: secret })).toThrow('never stored')
})

test('JudgeSettingsReader falls back on garbage and round-trips a valid block', () => {
  const dflt = { kind: null, url: null, keyEnv: null, model: null, agyConsent: false, sendConsent: null, sendConsentUrl: null, budgetTokens: 100000 }
  for (const g of [null, [], { kind: 7 }, { url: 'file:///x' }, { keyEnv: 'sk-ant-1234567890123456' }, { budgetTokens: -5 }, 'x', { budgetTokens: 1.5 }]) {
    expect(JudgeSettingsReader.from(g)).toEqual(dflt)
  }
  const ok = { kind: 'hosted', url: 'https://x.example/v1', keyEnv: 'X_KEY', model: 'm', budgetTokens: 5000 }
  expect(JudgeSettingsReader.from(ok)).toEqual({ ...ok, agyConsent: false, sendConsent: null, sendConsentUrl: null })
  const yes = { ...ok, sendConsent: 'hosted', sendConsentUrl: 'https://x.example/v1' }
  expect(JudgeSettingsReader.from(yes)).toEqual({ ...yes, agyConsent: false })
  expect(JudgeSettingsReader.DEFAULT_LOCAL_URL).toBe('http://127.0.0.1:11434/v1')
})

test('allowlist', () => {
  expect(LocalModelAllowlist.match('hf.co/AtlaAI/Selene-1-Mini-Llama-3.1-8B')).toBe('Selene Mini 8B')
  expect(LocalModelAllowlist.match('flowaicom/Flow-Judge-v0.1')).toBe('Flow Judge 3.8B')
  expect(LocalModelAllowlist.match('llama3:8b')).toBeNull()
})
