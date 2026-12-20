import { afterEach, expect, test } from 'bun:test'

import { JudgeUnavailable } from './judge-unavailable'
import { OpenAiCaller, type FetchFn } from './openai-caller'

const CANARY = 'sk-ant-api03-canary-canary-1234'
const servers: { stop(close?: boolean): void }[] = []
afterEach(() => { for (const s of servers.splice(0)) s.stop(true) })

function serve(fetch: (req: Request) => Response | Promise<Response>): string {
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch })
  servers.push(s)
  return `http://127.0.0.1:${s.port}/v1`
}
const reply = (content: unknown, extra: object = {}) => new Response(JSON.stringify({ choices: [{ message: { content } }], ...extra }))
const opts = { model: 'haiku' as const, maxTokens: 100 }

test('14: request shape with and without key', async () => {
  const seen: { url: string; init: RequestInit }[] = []
  const f: FetchFn = async (url, init) => { seen.push({ url, init }); return reply('yes', { usage: { total_tokens: 33 } }) }
  const c = new OpenAiCaller({ baseUrl: 'http://127.0.0.1:1/v1/', model: 'm1', keyEnv: 'K', env: { K: CANARY }, fetch: f })
  const r = await c.complete('PROMPT', opts)
  expect(r).toEqual({ text: 'yes', tokens: 33 })
  expect(seen[0].url).toBe('http://127.0.0.1:1/v1/chat/completions')
  expect(seen[0].init.method).toBe('POST')
  expect(seen[0].init.redirect).toBe('error')
  const h = seen[0].init.headers as Record<string, string>
  expect(h.authorization).toBe(`Bearer ${CANARY}`)
  expect(h['content-type']).toBe('application/json')
  const body = JSON.parse(seen[0].init.body as string)
  expect(body).toMatchObject({ model: 'm1', temperature: 0, max_tokens: 100 })
  expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user'])
  expect(body.messages[1].content).toBe('PROMPT')
  await new OpenAiCaller({ baseUrl: 'http://127.0.0.1:1/v1', model: 'm1', keyEnv: null, env: { K: CANARY }, fetch: f }).complete('p', opts)
  expect((seen[1].init.headers as Record<string, string>).authorization).toBeUndefined()
})
test('15: reply parsing against a real server', async () => {
  const mk = (url: string) => new OpenAiCaller({ baseUrl: url, model: 'm', keyEnv: null, env: {} })
  expect(await mk(serve(() => reply('no\nwhy'))).complete('abcd', opts)).toEqual({ text: 'no\nwhy', tokens: Math.ceil((4 + 6) / 4) })
  await expect(mk(serve(() => new Response('{"x":1}'))).complete('p', opts)).rejects.toThrow('unexpected reply from the judge service')
  await expect(mk(serve(() => reply(5))).complete('p', opts)).rejects.toThrow('unexpected reply')
  await expect(mk(serve(() => new Response('x'.repeat(1_000_001)))).complete('p', opts)).rejects.toThrow()
  for (const status of [401, 500]) {
    const err = await mk(serve(() => new Response('SECRET-BODY', { status }))).complete('p', opts).catch((e) => e)
    expect(err).toBeInstanceOf(JudgeUnavailable)
    expect(err.message).toBe(`the judge service answered ${status}`)
    expect(err.message).not.toContain('SECRET-BODY')
  }
  const dead = serve(() => reply('x'))
  servers.pop()!.stop(true)
  await expect(mk(dead).complete('p', opts)).rejects.toBeInstanceOf(JudgeUnavailable)
})
test('15: a redirect is an error and is not followed', async () => {
  let hits = 0
  let other = 0
  const target = serve(() => { other++; return reply('yes') })
  const url = serve(() => { hits++; return Response.redirect(`${target}/chat/completions`, 307) })
  const err = await new OpenAiCaller({ baseUrl: url, model: 'm', keyEnv: 'K', env: { K: CANARY } }).complete('p', opts).catch((e) => e)
  expect(err).toBeInstanceOf(JudgeUnavailable)
  expect(hits).toBe(1)
  expect(other).toBe(0)
  expect(err.message).not.toContain(CANARY)
})
test('16: missing key variable is named, key value never in a message', async () => {
  const c = new OpenAiCaller({ baseUrl: 'http://127.0.0.1:1/v1', model: 'm', keyEnv: 'MY_KEY', env: {} })
  await expect(c.complete('p', opts)).rejects.toThrow('the environment variable MY_KEY is not set')
  await expect(new OpenAiCaller({ baseUrl: 'http://127.0.0.1:1/v1', model: 'm', keyEnv: 'MY_KEY', env: { MY_KEY: '' } }).complete('p', opts)).rejects.toBeInstanceOf(JudgeUnavailable)
  const f: FetchFn = async () => { throw new Error(`boom ${CANARY}`) }
  const err = await new OpenAiCaller({ baseUrl: 'http://127.0.0.1:1/v1', model: 'm', keyEnv: 'K', env: { K: CANARY }, fetch: f }).complete('p', opts).catch((e) => e)
  expect(err).toBeInstanceOf(JudgeUnavailable)
  expect(err.message).toBe('could not reach 127.0.0.1:1')
})
