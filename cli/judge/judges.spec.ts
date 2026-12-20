import { expect, test } from 'bun:test'

import { ClaudeJudge } from './claude-judge'
import { EndpointJudge } from './endpoint-judge'
import { HostedJudge } from './hosted-judge'
import { JudgeUnavailable } from './judge-unavailable'
import { LocalModelFinder } from './local-model-finder'
import { LocalOpenAiJudge } from './local-openai-judge'
import type { FetchFn } from './openai-caller'
import type { SpawnFn } from './claude-caller'

const step = { id: 's', stage: 'build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'ok' as const, files: [] }

test('17: ClaudeJudge identity and model', async () => {
  const argvs: string[][] = []
  const spawn = ((argv: string[]) => {
    argvs.push(argv)
    return { stdout: new Response(JSON.stringify({ result: 'yes', usage: { input_tokens: 1 } })).body, stderr: new Response('').body, exited: Promise.resolve(0), kill() {} }
  }) as unknown as SpawnFn
  const j = new ClaudeJudge({ spawn })
  expect([j.id, j.kind, j.name, j.licence, j.runsWhere]).toEqual(['claude-haiku', 'claude', 'Claude Haiku (your Claude)', 'Anthropic terms (your plan)', 'your Claude'])
  expect((await j.judge(step, 'g')).verdict).toBe('yes')
  expect(argvs[0][argvs[0].indexOf('--model') + 1]).toBe('haiku')
})
test('18: LocalOpenAiJudge refuses off-machine and non-allowlisted', () => {
  const m = 'Selene-1-Mini-Llama-3.1-8B'
  expect(() => new LocalOpenAiJudge({ url: 'https://example.com/v1', model: m })).toThrow('only talks to this machine')
  expect(() => new LocalOpenAiJudge({ url: 'http://localhost.evil.com/v1', model: m })).toThrow('only talks to this machine')
  expect(() => new LocalOpenAiJudge({ url: 'http://127.0.0.1:11434/v1', model: 'llama3:8b' })).toThrow('is not on the list of Apache-2.0 judge models')
  const j = new LocalOpenAiJudge({ url: 'http://127.0.0.1:11434/v1', model: m })
  expect([j.id, j.kind, j.name, j.licence, j.runsWhere]).toEqual([`local:${m}`, 'local', 'Selene Mini 8B (this machine)', 'Apache-2.0', 'this machine'])
})
test('18: LocalOpenAiJudge only fetches the loopback address', async () => {
  const urls: string[] = []
  const f: FetchFn = async (u) => { urls.push(u); return new Response(JSON.stringify({ choices: [{ message: { content: 'no' } }] })) }
  const j = new LocalOpenAiJudge({ url: 'http://127.0.0.1:11434/v1', model: 'flow-judge', fetch: f })
  expect((await j.judge(step, 'g')).verdict).toBe('no')
  expect(urls).toEqual(['http://127.0.0.1:11434/v1/chat/completions'])
})
test('19: HostedJudge', () => {
  const base = { url: 'https://api.x.example/v1', model: 'm1', keyEnv: 'K', env: { K: 'v' } }
  expect(() => new HostedJudge({ ...base, url: 'http://x.example' })).toThrow()
  expect(() => new HostedJudge({ ...base, model: '' })).toThrow(JudgeUnavailable)
  expect(() => new HostedJudge({ ...base, keyEnv: '' })).toThrow('keyEnv')
  expect(() => new HostedJudge({ ...base, env: {} })).toThrow('K')
  const j = new HostedJudge(base)
  expect([j.id, j.kind, j.name, j.licence, j.runsWhere]).toEqual(['hosted:api.x.example:m1', 'hosted', 'm1 at api.x.example', 'service terms (not checked)', 'off this machine'])
})
test('19: EndpointJudge', () => {
  const a = new EndpointJudge({ url: 'http://localhost:8080/v1', model: 'm', keyEnv: null, env: {} })
  expect([a.id, a.kind, a.licence, a.runsWhere]).toEqual(['endpoint:localhost:m', 'endpoint', 'unknown (your endpoint)', 'this machine'])
  expect(new EndpointJudge({ url: 'https://x.example/v1', model: 'm', keyEnv: 'K', env: { K: 'v' } }).runsWhere).toBe('off this machine')
  expect(() => new EndpointJudge({ url: 'http://x.example/v1', model: 'm', keyEnv: null, env: {} })).toThrow()
  expect(() => new EndpointJudge({ url: 'https://x.example/v1', model: 'm', keyEnv: 'K', env: {} })).toThrow('K')
  expect(() => new EndpointJudge({ url: 'https://x.example/v1', model: '', keyEnv: null, env: {} })).toThrow('model')
})
test('20: LocalModelFinder (J-02): found, non-allowlisted, nothing', async () => {
  const mkFetch = (table: Record<string, string[] | 'refuse'>): FetchFn => async (url) => {
    const ids = table[url.replace(/\/models$/, '')]
    if (ids === undefined || ids === 'refuse') throw new Error('refused')
    return new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }))
  }
  const a = 'http://127.0.0.1:11434/v1'
  const b = 'http://127.0.0.1:1234/v1'
  expect(await new LocalModelFinder(mkFetch({ [a]: ['llama3', 'Selene-1-Mini-Llama-3.1-8B'] })).find()).toEqual({ url: a, model: 'Selene-1-Mini-Llama-3.1-8B', display: 'Selene Mini 8B' })
  expect(await new LocalModelFinder(mkFetch({ [a]: ['llama3'], [b]: ['flow-judge-v0.1'] })).find()).toMatchObject({ url: b, display: 'Flow Judge 3.8B' })
  expect(await new LocalModelFinder(mkFetch({ [a]: ['llama3'] })).find()).toBeNull()
  expect(await new LocalModelFinder(async () => new Response('not json')).find()).toBeNull()
  expect(await new LocalModelFinder(async () => { throw new Error('x') }).find()).toBeNull()
})
