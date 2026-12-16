import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const MAIN = join(import.meta.dir, 'main.ts')

let root = ''

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'main-cli-'))
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

test('main: unknown command prints usage and exits 2', async () => {
  const proc = Bun.spawn(['bun', MAIN, 'nope'], { stdout: 'pipe', stderr: 'pipe' })
  const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()])
  expect(code).toBe(2)
  expect(err).toContain('usage')
})

test('main: totals on an empty case prints zeros and exits 0', async () => {
  const proc = Bun.spawn(['bun', MAIN, 'totals', '--root', join(root, 'events'), '--case', 'none'], { stdout: 'pipe', stderr: 'pipe' })
  const [code, out] = await Promise.all([proc.exited, new Response(proc.stdout).text()])
  expect(code).toBe(0)
  expect(JSON.parse(out)).toEqual({
    events: 0,
    model_calls: 0,
    output_tokens: 0,
    agent_output_tokens: 0,
    agent_runs: 0,
    decisions: 0,
    compactions: 0,
    commits: 0,
    friction: 0,
  })
})

test('main: backfill with a bad --until exits 2', async () => {
  const proc = Bun.spawn(['bun', MAIN, 'backfill', root, '--until', 'yesterday'], { stdout: 'pipe', stderr: 'pipe' })
  const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()])
  expect(code).toBe(2)
  expect(err).toContain('--until')
})
