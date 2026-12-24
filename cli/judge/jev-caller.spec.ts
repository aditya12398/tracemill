import { afterEach, expect, test } from 'bun:test'

import { JevCaller, type JevQuestion } from './jev-caller'
import { JudgeUnavailable } from './judge-unavailable'
import type { FetchFn } from './openai-caller'

const CANARY = 'ts-canary-canary-canary-1234567890'
const ADDRESS = 'https://api.typesafe.ai/v1/systemone'
const Q: Record<string, JevQuestion> = { verdict: { type: 'choice', instructions: 'Was it?', criteria: { yes: 'it was', no: 'it was not', unsure: 'cannot tell' } } }
const good = (over: object = {}, usage: unknown = { input_tokens: 90, output_tokens: 10 }) =>
  new Response(JSON.stringify({ model: 'jev-1.14.0', answers: { verdict: { type: 'choice', choice: 'yes', confidence: 0.9, probabilities: { yes: 0.9, no: 0.1 }, ...over } }, usage }))

const servers: { stop(close?: boolean): void }[] = []
afterEach(() => { for (const s of servers.splice(0)) s.stop(true) })

function make(fetch: FetchFn, over: { env?: Record<string, string>; timeoutMs?: number } = {}) {
  const waits: number[] = []
  const caller = new JevCaller({ model: 'jev-1.14.0', keyEnv: 'TYPESAFE_API_KEY', env: over.env ?? { TYPESAFE_API_KEY: CANARY }, fetch, timeoutMs: over.timeoutMs, wait: async (ms) => { waits.push(ms) } })
  return { caller, waits }
}

test('the request goes to the fixed https address with the key in the header only', async () => {
  const seen: { url: string; init: RequestInit }[] = []
  const { caller } = make(async (url, init) => { seen.push({ url, init }); return good() })
  const r = await caller.ask({ goal: 'g' }, Q)
  expect(r).toEqual({ answers: { verdict: { choice: 'yes', confidence: 0.9 } }, tokens: 100 })
  expect(seen.length).toBe(1)
  expect(seen[0]!.url).toBe(ADDRESS)
  expect(seen[0]!.init).toMatchObject({ method: 'POST', redirect: 'error' })
  expect(seen[0]!.init.signal).toBeInstanceOf(AbortSignal)
  expect(seen[0]!.init.headers).toEqual({ 'content-type': 'application/json', authorization: `Bearer ${CANARY}` })
  expect(JSON.parse(seen[0]!.init.body as string)).toEqual({ model: 'jev-1.14.0', state: { goal: 'g' }, questions: Q })
  expect(seen[0]!.init.body as string).not.toContain(CANARY)
})

test('a missing key variable is named and nothing is sent', async () => {
  let calls = 0
  for (const env of [{}, { TYPESAFE_API_KEY: '' }]) {
    const { caller } = make(async () => { calls++; return good() }, { env: env as Record<string, string> })
    const e = await caller.ask({}, Q).catch((x) => x)
    expect(e).toBeInstanceOf(JudgeUnavailable)
    expect(e.message).toBe('the environment variable TYPESAFE_API_KEY is not set')
  }
  expect(calls).toBe(0)
})

test('401 names the key variable, never the key or the reply', async () => {
  let calls = 0
  const { caller, waits } = make(async () => { calls++; return new Response(`bad ${CANARY}`, { status: 401 }) })
  const e = await caller.ask({}, Q).catch((x) => x)
  expect(e).toBeInstanceOf(JudgeUnavailable)
  expect(e.message).toContain('TYPESAFE_API_KEY')
  expect(e.message).not.toContain(CANARY)
  expect([calls, waits.length]).toEqual([1, 0])
})

test('429 and 529 wait and try again at most twice, then the judge is unavailable', async () => {
  for (const status of [429, 529]) {
    let calls = 0
    const { caller, waits } = make(async () => { calls++; return new Response('', { status }) })
    const e = await caller.ask({}, Q).catch((x) => x)
    expect(e).toBeInstanceOf(JudgeUnavailable)
    expect(e.message).toContain(String(status))
    expect(calls).toBe(3)
    expect(waits.length).toBe(2)
    expect(waits[1]!).toBeGreaterThan(waits[0]!)
  }
  let n = 0
  const { caller } = make(async () => (n++ === 0 ? new Response('', { status: 429 }) : good()))
  expect((await caller.ask({}, Q)).answers.verdict?.choice).toBe('yes')
  expect(n).toBe(2)
})

test('retry-after is kept to; a long one is not waited for', async () => {
  let n = 0
  const short = make(async () => (n++ === 0 ? new Response('', { status: 429, headers: { 'retry-after': '3' } }) : good()))
  await short.caller.ask({}, Q)
  expect(short.waits).toEqual([3000])
  let calls = 0
  const long = make(async () => { calls++; return new Response('', { status: 429, headers: { 'retry-after': '3600' } }) })
  expect(await long.caller.ask({}, Q).catch((x) => x)).toBeInstanceOf(JudgeUnavailable)
  expect([calls, long.waits.length]).toEqual([1, 0])
})

test('a refused question is an error for that question only; other statuses stop the judge', async () => {
  for (const status of [400, 413, 415, 422]) {
    const e = await make(async () => new Response('SECRET-BODY', { status })).caller.ask({}, Q).catch((x) => x)
    expect(e).toBeInstanceOf(Error)
    expect(e).not.toBeInstanceOf(JudgeUnavailable)
    expect(e.message).toContain(String(status))
    expect(e.message).not.toContain('SECRET-BODY')
  }
  for (const status of [403, 500]) expect(await make(async () => new Response('', { status })).caller.ask({}, Q).catch((x) => x)).toBeInstanceOf(JudgeUnavailable)
})

test('malformed replies: not JSON, no answers, too large', async () => {
  for (const body of ['nope', 'null', '[]', '{}', '{"answers":[]}', '{"answers":"yes"}']) {
    await expect(make(async () => new Response(body)).caller.ask({}, Q), body).rejects.toThrow('unexpected reply from the judge service')
  }
  await expect(make(async () => new Response('x'.repeat(1_000_001))).caller.ask({}, Q)).rejects.toThrow('too large')
})

test('an answer that is not a well-formed choice comes back as null', async () => {
  for (const over of [{ type: 'text' }, { choice: 5 }, { confidence: 'high' }, { confidence: undefined }, { confidence: 1.2 }, { confidence: -1 }]) {
    expect((await make(async () => good(over)).caller.ask({}, Q)).answers.verdict, JSON.stringify(over)).toBeNull()
  }
  // a choice outside the criteria that were sent, inherited names included
  for (const choice of ['maybe', 'toString', '__proto__', 'YES']) {
    expect((await make(async () => good({ choice })).caller.ask({}, Q)).answers.verdict, choice).toBeNull()
  }
})

test('tokens are never below what was sent when usage is missing or wrong', async () => {
  for (const usage of [undefined, null, {}, { input_tokens: -5, output_tokens: 1 }, { input_tokens: 'x' }]) {
    expect((await make(async () => good({}, usage)).caller.ask({ goal: 'g' }, Q)).tokens).toBeGreaterThan(20)
  }
})

test('network failures say only that it could not be reached', async () => {
  const e = await make(async () => { throw new Error(`boom ${CANARY}`) }).caller.ask({}, Q).catch((x) => x)
  expect(e).toBeInstanceOf(JudgeUnavailable)
  expect(e.message).toBe('could not reach api.typesafe.ai')
})

/** the real fetch, pointed at a server on this machine */
function local(handler: (req: Request) => Response | Promise<Response>): FetchFn {
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: handler })
  servers.push(s)
  return (_url, init) => fetch(`http://127.0.0.1:${s.port}/v1/systemone`, init)
}

test('a redirect is not followed and a slow answer is given up on', async () => {
  let other = 0
  const target = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => { other++; return good() } })
  servers.push(target)
  const moved = make(local(() => Response.redirect(`http://127.0.0.1:${target.port}/`, 307)))
  expect(await moved.caller.ask({}, Q).catch((x) => x)).toBeInstanceOf(JudgeUnavailable)
  expect(other).toBe(0)
  const slow = make(local(async () => { await Bun.sleep(1000); return good() }), { timeoutMs: 30 })
  expect(await slow.caller.ask({}, Q).catch((x) => x)).toBeInstanceOf(JudgeUnavailable)
})
