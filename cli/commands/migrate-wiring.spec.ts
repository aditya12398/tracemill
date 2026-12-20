import { expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MigrateFixture } from '../trajectory/migrate-fixture'

const MAIN = join(import.meta.dir, '..', 'main.ts')

async function run(args: string[], home: string): Promise<{ code: number; out: string; err: string }> {
  const proc = Bun.spawn(['bun', MAIN, ...args], { stdout: 'pipe', stderr: 'pipe', env: { ...process.env, HOME: home } })
  const [code, out, err] = await Promise.all([proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text()])
  return { code, out, err }
}

test('main: migrate and restore run through the CLI with a temp HOME', async () => {
  const fx = await MigrateFixture.create()
  const home = await mkdtemp(join(tmpdir(), 'tm-home-'))
  const m = await run(['migrate', '--root', fx.eventsRoot], home)
  expect(m.code).toBe(0)
  expect(m.out).toContain('counts: source 200 events')
  const r = await run(['restore', '--root', fx.eventsRoot], home)
  expect(r.code).toBe(0)
  expect(r.out).toContain('database 200 steps')
})

test('main: usage mentions migrate and restore', async () => {
  const home = await mkdtemp(join(tmpdir(), 'tm-home-'))
  const u = await run(['nope'], home)
  expect(u.err).toContain('migrate')
  expect(u.err).toContain('restore')
})
