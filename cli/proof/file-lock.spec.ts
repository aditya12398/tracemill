import { afterAll, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FileLock } from './file-lock'

const dir = mkdtempSync(join(tmpdir(), 'tm-filelock-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test('two at once: the second starts after the first is done', async () => {
  const seen: string[] = []
  const job = (n: string) => FileLock.hold(join(dir, 'a.lock'), async () => {
    seen.push(`${n} in`)
    await new Promise((r) => setTimeout(r, 30))
    seen.push(`${n} out`)
  })
  await Promise.all([job('1'), job('2')])
  expect(seen.map((x) => x.slice(2))).toEqual(['in', 'out', 'in', 'out'])
  expect(existsSync(join(dir, 'a.lock'))).toBe(false)
})

test('freed when the work fails; one left by a dead process is taken over; a live one is waited for, then said', async () => {
  const p = join(dir, 'b.lock')
  await expect(FileLock.hold(p, async () => { throw new Error('no') })).rejects.toThrow('no')
  writeFileSync(p, '999999999')
  expect(await FileLock.hold(p, async () => 1)).toBe(1)
  writeFileSync(p, String(process.pid))
  await expect(FileLock.hold(p, async () => 1, 60)).rejects.toThrow('another Tracemill command')
  expect(existsSync(p)).toBe(true)
})

test('two processes that decide at once spend two rounds, one after the other', async () => {
  const code = `
    const { ProofBook } = await import(${JSON.stringify(join(import.meta.dir, 'proof-book.ts'))})
    const { FileLock } = await import(${JSON.stringify(join(import.meta.dir, 'file-lock.ts'))})
    const { NodeFileStore } = await import(${JSON.stringify(join(import.meta.dir, '../node-file-store.ts'))})
    const rule = { v: 1, id: process.argv.at(-1), title: 't', on: { tools: ['Edit'] }, action: 'deny', message: 'm', fromMistakes: [], condition: { kind: 'repeat', times: 2 } }
    await new ProofBook(new NodeFileStore(), ${JSON.stringify(dir)}, 'demo', Date.now, FileLock.hold).settle(rule, 9, 0)`
  const file = join(dir, 'one.ts')
  writeFileSync(file, code)
  const procs = ['r1', 'r2', 'r2'].map((id) => Bun.spawn(['bun', file, id], { stderr: 'pipe' }))
  expect(await Promise.all(procs.map((p) => p.exited))).toEqual([0, 0, 0])
  const verdicts = readFileSync(join(dir, 'proofs', 'demo.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((t) => t.gate !== undefined)
  expect(verdicts.map((t) => t.round)).toEqual([1, 2])
  expect(verdicts[1].gate.threshold).not.toBe(verdicts[0].gate.threshold)
})

test('an empty lock left by a command that died while making it is taken over once it is old', async () => {
  const p = join(dir, 'empty.lock')
  writeFileSync(p, '')
  await expect(FileLock.hold(p, async () => 1, 100)).rejects.toThrow('another Tracemill command')
  const old = new Date(Date.now() - 60_000)
  utimesSync(p, old, old)
  expect(await FileLock.hold(p, async () => 1, 1000)).toBe(1)
})
