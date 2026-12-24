import { expect, test } from 'bun:test'

import { JudgeSentData } from './process/settings/judge-sent-data'
import { JudgeSettingsReader } from './process/settings/judge-settings'
import { JudgeConsent, type ConsentHost } from './judge-consent'

const HOME = '/home/u'
const CONFIG = `${HOME}/.claude/pipeline/process-config.json`

function world(config: string | null, answer: () => Promise<string>, over: Partial<ConsentHost> = {}) {
  const files: Record<string, string> = config === null ? {} : { [CONFIG]: config }
  const asked: string[] = []
  const host: ConsentHost = {
    read: async (p) => { if (!(p in files)) throw new Error('missing'); return files[p] },
    write: async (p, d) => { files[p] = d },
    list: async () => Object.keys(files).map((p) => p.split('/').pop()!),
    ask: async (q) => { asked.push(q); return answer() },
    ...over,
  }
  return { files, asked, run: () => new JudgeConsent(host, HOME).run(), judge: () => JSON.parse(files[CONFIG] ?? '{}').judge }
}
const yes = async () => JudgeConsent.YES
const no = async () => JudgeConsent.NO

test('yes turns the check on with Claude, and it is asked once', async () => {
  const w = world(null, yes)
  await w.run()
  await w.run()
  expect(w.asked.length).toBe(1)
  expect(w.judge().kind).toBe('claude')
})

test('no, a dismissed question, or any other answer leaves it off, and it is not asked again', async () => {
  for (const answer of [no, async () => { throw new Error('dismissed') }, async () => 'something else']) {
    const w = world('{"intentMax": 50}', answer)
    await w.run()
    await w.run()
    expect(w.asked.length).toBe(1)
    expect(w.judge().kind).toBe('off')
    expect(JSON.parse(w.files[CONFIG]!).intentMax).toBe(50)
  }
})

test('the question says what is sent about steps and about whole tasks, where it goes and what it costs', async () => {
  const w = world(null, no)
  await w.run()
  for (const part of ['first 80 characters of your request', 'file paths', 'Anthropic', '8 recent steps', 'tokens', 'off', 'whether each finished task was done', JudgeSentData.text()]) expect(w.asked[0]).toContain(part)
})

test('someone who chose a judge by command is never asked', async () => {
  for (const kind of ['claude', 'agy', 'local', 'hosted', 'endpoint', 'jev', 'off']) {
    const text = JSON.stringify({ judge: { kind } })
    const w = world(text, yes)
    await w.run()
    expect(w.asked.length).toBe(0)
    expect(w.files[CONFIG]).toBe(text)
  }
})

test('a tester with judge settings but no chosen judge is asked, and the other settings stay', async () => {
  const w = world('{"judge": {"budgetTokens": 5000}}', yes)
  await w.run()
  expect(w.judge()).toEqual({ budgetTokens: 5000, kind: 'claude' })
})

test('a config that is not valid, or exists but cannot be read, is left alone', async () => {
  for (const text of ['{ not json', '[1]']) {
    const w = world(text, yes)
    await w.run()
    expect(w.asked.length).toBe(0)
    expect(w.files[CONFIG]).toBe(text)
  }
  const locked = world('{}', yes, { read: async () => { throw new Error('denied') } })
  await locked.run()
  expect(locked.asked.length).toBe(0)
})

test('a choice made while the question was open wins over the answer', async () => {
  const w = world(null, async () => { w.files[CONFIG] = '{"judge":{"kind":"local"}}'; return JudgeConsent.YES })
  await w.run()
  expect(w.judge().kind).toBe('local')
})

test('off is a judge setting the reader knows', () => {
  expect(JudgeSettingsReader.from({ kind: 'off' }).kind).toBe('off')
  expect(JudgeSettingsReader.from({}).kind).toBeNull()
})
