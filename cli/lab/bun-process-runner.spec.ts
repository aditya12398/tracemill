import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BunProcessRunner } from './bun-process-runner'
import type { ProcessOptions } from './process-runner'

const BUN = process.execPath
let dir = ''

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'lab-proc-'))
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

const opts = (timeoutMs = 20000, env: Record<string, string> = { PATH: process.env.PATH ?? '' }): ProcessOptions => ({ cwd: dir, env, timeoutMs })

describe('BunProcessRunner', () => {
  test('returns the exit code and the standard output', async () => {
    const r = await new BunProcessRunner().run([BUN, '-e', 'console.log("hi"); process.exit(3)'], opts())
    expect(r.code).toBe(3)
    expect(r.stdout).toBe('hi\n')
    expect(r.timedOut).toBe(false)
  })

  test('standard input is closed: a reader sees end at once', async () => {
    const script = 'process.stdin.resume(); process.stdin.on("end", () => console.log("eof"))'
    const r = await new BunProcessRunner().run([BUN, '-e', script], opts())
    expect(r.stdout).toBe('eof\n')
    expect(r.code).toBe(0)
  })

  test('a child that ignores SIGTERM is killed within 5 s of the timeout', async () => {
    const script = 'process.on("SIGTERM", () => {}); setInterval(() => {}, 100)'
    const started = Date.now()
    const r = await new BunProcessRunner().run([BUN, '-e', script], opts(300))
    expect(r.timedOut).toBe(true)
    expect(Date.now() - started).toBeLessThan(5000)
  })

  test('a helper the command leaves running is stopped, and does not hold up the result', async () => {
    const helper = 'setInterval(() => {}, 100)'
    const script = `const c = require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(helper)}], { stdio: "inherit" }); console.log(c.pid); process.exit(0)`
    const r = await new BunProcessRunner().run([BUN, '-e', script], opts(15000))
    expect(r.code).toBe(0)
    expect(r.timedOut).toBe(false)
    const pid = Number(r.stdout.trim())
    expect(pid).toBeGreaterThan(0)
    let alive = true
    for (let i = 0; i < 20 && alive; i++) {
      try { process.kill(pid, 0); await Bun.sleep(50) } catch { alive = false }
    }
    expect(alive).toBe(false)
  })

  test('a child in its own session cannot hold up the result past the timeout', async () => {
    const started = Date.now()
    const r = await new BunProcessRunner().run(['sh', '-c', 'setsid sleep 9 & sleep 60'], opts(500))
    expect(r.timedOut).toBe(true)
    expect(Date.now() - started).toBeLessThan(6000)
  })

  test('a timeout signals only the group the runner started, never an unrelated process', async () => {
    const sibling: ChildProcess = spawn(BUN, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    try {
      await new Promise((resolve) => setTimeout(resolve, 300))
      const r = await new BunProcessRunner().run([BUN, '-e', 'setInterval(() => {}, 1000)'], opts(200))
      expect(r.timedOut).toBe(true)
      expect(sibling.exitCode).toBeNull()
      expect(sibling.signalCode).toBeNull()
    } finally {
      sibling.kill('SIGKILL')
    }
  })

  test('only the env given is visible to the child', async () => {
    process.env.TM_LAB_TEST_SECRET = 'leak'
    try {
      const r = await new BunProcessRunner().run([BUN, '-e', 'console.log(process.env.TM_LAB_TEST_SECRET ?? "none")'], opts())
      expect(r.stdout).toBe('none\n')
    } finally {
      delete process.env.TM_LAB_TEST_SECRET
    }
  })

  test('output under 2 MB is not marked as cut', async () => {
    expect((await new BunProcessRunner().run([BUN, '-e', 'console.log(1)'], opts())).cut).toBe(false)
  })

  test('output over 2 MB is cut and the end is kept', async () => {
    const script = 'process.stdout.write("x".repeat(3 * 1024 * 1024) + "END")'
    const r = await new BunProcessRunner().run([BUN, '-e', script], opts())
    expect(r.stdout.length).toBeLessThanOrEqual(2 * 1024 * 1024)
    expect(r.stdout.endsWith('END')).toBe(true)
  })

  test('a command that does not exist rejects', async () => {
    await expect(new BunProcessRunner().run([join(dir, 'no-such-agent-binary')], opts())).rejects.toThrow()
  })
})
