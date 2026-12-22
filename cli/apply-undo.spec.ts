import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine } from '../hooks/process/event'
import { call } from './mining/mining-test-data'

const MAIN = join(import.meta.dir, 'main.ts')
let home = ''
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'apply-')) })
afterEach(() => rmSync(home, { recursive: true, force: true }))

/** the program itself, with an answer typed in */
async function run(args: string[], answer = ''): Promise<{ code: number; out: string }> {
  const p = Bun.spawn([process.execPath, MAIN, ...args], { env: { ...process.env, HOME: home }, stdin: new Blob([answer]), stdout: 'pipe', stderr: 'pipe' })
  const out = await new Response(p.stdout).text()
  return { code: await p.exited, out }
}

test('apply takes the typed answer and writes the rule; undo gives the file back', async () => {
  const claude = join(home, '.claude', 'CLAUDE.md')
  const events = join(home, '.claude', 'pipeline', 'events', 'demo')
  mkdirSync(events, { recursive: true })
  writeFileSync(claude, '# Mine\nrule')
  for (let i = 0; i < 12; i++) {
    const lines = Array.from({ length: 4 }, (_, k) => EventLine.serialize({ ...call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error' }), id: `s${i}:${k}`, session_id: `s${i}`, task_id: 't', case: 'demo', ts: 1_766_000_000_000 + i * 1e6 + k * 1000 }))
    writeFileSync(join(events, `s${i}.jsonl`), `${lines.join('\n')}\n`)
  }
  const id = (await run(['proposals', 'demo'])).out.split(' ')[0]!
  const apply = ['apply', id, '--case', 'demo', '--text', 'Read a file before editing it.']
  expect((await run(apply, 'no\n')).code).toBe(1)
  expect((await run(apply)).code).toBe(1)
  expect(readFileSync(claude, 'utf8')).toBe('# Mine\nrule')
  expect((await run(apply, `APPLY ${id}\n`)).code).toBe(0)
  expect(readFileSync(claude, 'utf8')).toContain('- Read a file before editing it.\n')
  expect((await run(['undo', id])).code).toBe(0)
  expect(readFileSync(claude, 'utf8')).toBe('# Mine\nrule')
}, 30_000)
