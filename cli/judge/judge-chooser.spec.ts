import { afterEach, expect, test } from 'bun:test'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeSettingsReader, type JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { BudgetedJudgeRunner } from './budgeted-judge-runner'
import type { SpawnFn } from './claude-caller'
import { ClaudeJudge } from './claude-judge'
import { JudgeChooser } from './judge-chooser'
import { LocalModelFinder, type FoundModel } from './local-model-finder'
import type { FetchFn } from './openai-caller'
import { SqliteJudgeStore } from './sqlite-judge-store'
import { taskInput } from './task-judge.fixture'

const SELENE: FoundModel = { url: 'http://127.0.0.1:11434/v1', model: 'Selene-1-Mini-Llama-3.1-8B', display: 'Selene Mini 8B' }
const settings = (over: Record<string, unknown> = {}): JudgeSettings => JudgeSettingsReader.from(over)
class FakeFinder extends LocalModelFinder {
  calls = 0
  constructor(private found: FoundModel | null) { super() }
  override async find(): Promise<FoundModel | null> { this.calls++; return this.found }
}
const yes = () => true
const no = () => false

test('28: J-01 nothing is judged by default; configured claude is', async () => {
  const d = await new JudgeChooser({ claudeAvailable: async () => yes() }).choose(settings())
  expect(d.judge).toBeNull()
  expect(d.reason).toContain('nobody has turned it on')
  const c = await new JudgeChooser({ claudeAvailable: async () => yes() }).choose(settings({ kind: 'claude' }))
  expect(c.reason.startsWith('configured')).toBe(true)
})
test('29: J-08 no claude means no judge, no fall-back even with a local model', async () => {
  const finder = new FakeFinder(SELENE)
  const d = await new JudgeChooser({ claudeAvailable: async () => no(), finder }).choose(settings({ kind: 'claude' }))
  expect(d.judge).toBeNull()
  expect(d.reason).toContain('claude command')
  expect(finder.calls).toBe(0)
})
test('30: J-02 offer is separate from the judge', async () => {
  const finder = new FakeFinder(SELENE)
  const ch = new JudgeChooser({ claudeAvailable: async () => yes(), finder })
  const r = await ch.choose(settings({ kind: 'claude' }), { offer: true })
  expect(r.judge).toBeInstanceOf(ClaudeJudge)
  expect(r.offer).toEqual(SELENE)
  expect((await new JudgeChooser({ claudeAvailable: async () => yes(), finder: new FakeFinder(null) }).choose(settings(), { offer: true })).offer).toBeNull()
  const f2 = new FakeFinder(SELENE)
  await new JudgeChooser({ claudeAvailable: async () => yes(), finder: f2 }).choose(settings())
  expect(f2.calls).toBe(0)
  // the finder only ever returns allowlisted models; a finder fed a non-allowlisted one offers nothing
  const raw: FetchFn = async () => new Response(JSON.stringify({ data: [{ id: 'llama3' }] }))
  expect((await new JudgeChooser({ claudeAvailable: async () => yes(), finder: new LocalModelFinder(raw) }).choose(settings(), { offer: true })).offer).toBeNull()
})
test('31: local, hosted and endpoint', async () => {
  const finder = new FakeFinder(SELENE)
  const l = await new JudgeChooser({ finder }).choose(settings({ kind: 'local' }))
  expect(l.judge?.id).toBe(`local:${SELENE.model}`)
  expect(finder.calls).toBe(1)
  expect((await new JudgeChooser({ finder: new FakeFinder(null) }).choose(settings({ kind: 'local' }))).reason).toContain('no Apache-2.0 judge model')
  const named = await new JudgeChooser({ finder: new FakeFinder(null) }).choose(settings({ kind: 'local', model: 'flow-judge' }))
  expect(named.judge?.kind).toBe('local')
  expect((await new JudgeChooser({ finder }).choose(settings({ kind: 'local', model: 'llama3' }))).judge).toBeNull()
  const h = await new JudgeChooser({ env: {} }).choose(settings({ kind: 'hosted', url: 'https://x.example/v1', model: 'm', keyEnv: 'MY_KEY' }))
  expect(h.judge).toBeNull()
  expect(h.reason).toContain('MY_KEY')
  const ok = await new JudgeChooser({ env: { MY_KEY: 'v' } }).choose(settings({ kind: 'hosted', url: 'https://x.example/v1', model: 'm', keyEnv: 'MY_KEY' }))
  expect(ok.judge?.kind).toBe('hosted')
  const e = await new JudgeChooser({ env: {} }).choose(settings({ kind: 'endpoint', url: 'http://127.0.0.1:8080/v1' }))
  expect(e.judge).toBeNull()
  expect(e.reason).toContain('config judge.model')
  expect((await new JudgeChooser({ env: {} }).choose(settings({ kind: 'endpoint', model: 'm' }))).reason).toContain('config judge.url')
})
test('32: X-08 the claude judge spawns only claude and fetches nothing', async () => {
  const fetches: string[] = []
  const f: FetchFn = async (u) => { fetches.push(u); return new Response('{}') }
  const spawned: string[] = []
  const spawn = ((argv: string[]) => {
    spawned.push(argv[0])
    return { stdout: new Response(JSON.stringify({ result: 'yes', usage: {} })).body, stderr: new Response('').body, exited: Promise.resolve(0), kill() {} }
  }) as unknown as SpawnFn
  const ch = await new JudgeChooser({ fetch: f, spawn }).choose(settings({ kind: 'claude' }))
  expect(ch.judge).not.toBeNull()
  const out = await ch.judge!.judge({ id: 's', stage: 'b', tool: 'Bash', cmd_head: 'x', cmd_sub: '', outcome: 'ok', files: [] }, 'g')
  expect(out.verdict).toBe('yes')
  expect(fetches).toEqual([])
  expect(new Set(spawned)).toEqual(new Set(['claude']))
  // local judge: every fetch goes to 127.0.0.1
  const local = await new JudgeChooser({ fetch: async (u) => { fetches.push(u); return new Response(JSON.stringify({ choices: [{ message: { content: 'no' } }] })) }, finder: new FakeFinder(SELENE) }).choose(settings({ kind: 'local' }))
  await local.judge!.judge({ id: 's', stage: 'b', tool: 'Bash', cmd_head: 'x', cmd_sub: '', outcome: 'ok', files: [] }, 'g')
  expect(fetches.length).toBe(1)
  expect(fetches.every((u) => u.startsWith('http://127.0.0.1'))).toBe(true)
})

const servers: { stop(close?: boolean): void }[] = []
let dir = ''
afterEach(async () => {
  for (const s of servers.splice(0)) s.stop(true)
  if (dir) await rm(dir, { recursive: true, force: true })
})
test('33: C-04 / X-07 canary key reaches only the server', async () => {
  const CANARY = 'sk-ant-api03-canary-canary-1234'
  const auths: (string | null)[] = []
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auths.push(req.headers.get('authorization')); return new Response(JSON.stringify({ choices: [{ message: { content: `yes\nreason ${CANARY}` } }], usage: { total_tokens: 7 } })) } })
  servers.push(s)
  dir = await mkdtemp(join(tmpdir(), 'tmc-'))
  const p = join(dir, 't.db')
  const t = new SqliteTrajectoryStore()
  t.open(p)
  t.close()
  const store = new SqliteJudgeStore()
  store.open(p)
  const ch = await new JudgeChooser({ env: { K_CANARY: CANARY } }).choose(settings({ kind: 'endpoint', url: `http://127.0.0.1:${s.port}/v1`, model: 'm', keyEnv: 'K_CANARY' }))
  expect(ch.judge).not.toBeNull()
  const jobs = [0, 1, 2].map((i) => ({ step: { id: `s${i}`, stage: 'b', tool: 'Bash', cmd_head: 'x', cmd_sub: CANARY, outcome: 'ok' as const, files: [CANARY] }, goal: `g ${CANARY}` }))
  const report = await new BudgetedJudgeRunner(ch.judge!, store, 1000).run(jobs)
  store.close()
  expect(auths).toEqual(Array(3).fill(`Bearer ${CANARY}`))
  expect(report.judged).toBe(3)
  expect(String(report.notice) + ch.reason).not.toContain(CANARY)
  for (const r of report.results.values()) expect(r.reason).not.toContain(CANARY)
  for (const f of await readdir(dir)) expect(await readFile(join(dir, f), 'latin1')).not.toContain(CANARY)
  // a failing run keeps the key out of the notice too
  const dead = await new JudgeChooser({ env: { K_CANARY: CANARY } }).choose(settings({ kind: 'endpoint', url: 'http://127.0.0.1:1/v1', model: 'm', keyEnv: 'K_CANARY' }))
  await expect(dead.judge!.judge(jobs[0].step, 'g')).rejects.toThrow()
  const err = await dead.judge!.judge(jobs[0].step, 'g').catch((e: Error) => e.message)
  expect(String(err)).not.toContain(CANARY)
})

test('local: an address off this machine, left by another judge, is not used; one on this machine is', async () => {
  const at = async (url: string) => {
    const asked: string[] = []
    const fetch = async (u: string) => { asked.push(u); return new Response(JSON.stringify({ choices: [{ message: { content: 'no' } }] })) }
    const c = await new JudgeChooser({ fetch, finder: new FakeFinder(SELENE) }).choose(settings({ kind: 'local', url }))
    await c.judge!.judgeTask(taskInput()).catch(() => null)
    return asked[0]!
  }
  expect(await at('https://api.deepseek.com/v1')).toStartWith(SELENE.url)
  expect(await at('http://localhost:9999/v1')).toStartWith('http://localhost:9999/v1')
})
