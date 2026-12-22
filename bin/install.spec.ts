import { afterAll, beforeAll, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const REPO = resolve(import.meta.dir, '..')
const root = mkdtempSync(join(tmpdir(), 'tm-installed-'))
const home = join(root, 'home')
const plugin = join(home, '.claude', 'pipeline-plugin')
const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_BIN: '', CLAUDE_PROCESS_VIEW_HOME: plugin, TRACEMILL_JUDGE: 'off', PATH: `${join(root, 'bin')}:${process.env.PATH ?? ''}` }
const run = (cmd: string, args: string[]) => spawnSync(cmd, args, { encoding: 'utf8', env, cwd: root, input: '', timeout: 60_000 })
const cli = (...args: string[]) => run(process.execPath, [join(plugin, 'cli', 'main.ts'), ...args])

beforeAll(() => {
  mkdirSync(join(root, 'bin'), { recursive: true })
  mkdirSync(home)
  writeFileSync(join(root, 'bin', 'claude'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(root, 'bin', 'claude'), 0o755)
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

for (const step of ['install', 'update']) {
  test(`after ${step} the commands run from the installed folder alone`, () => {
    const done = run('node', [join(REPO, 'bin', 'install.mjs'), step])
    expect(done.stderr).toBe('')
    expect(done.status).toBe(0)
    const report = cli('report', '--demo', '--out', join(root, `${step}.html`))
    expect(report.stderr).toBe('')
    expect(report.status).toBe(0)
    expect(existsSync(join(root, `${step}.html`))).toBe(true)
    const doctor = cli('doctor')
    expect(`${doctor.stdout}${doctor.stderr}`).not.toContain('Cannot find module')
    expect(doctor.stdout).toMatch(/ok.*version: \d/)
  }, 60_000)
}
