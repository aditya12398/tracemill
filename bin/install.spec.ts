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

const npx = (...args: string[]) => run('node', [join(REPO, 'bin', 'install.mjs'), ...args])

beforeAll(() => {
  mkdirSync(join(root, 'bin'), { recursive: true })
  mkdirSync(home)
  writeFileSync(join(root, 'bin', 'claude'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(root, 'bin', 'claude'), 0o755)
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('demo works before anything is installed, so a person can look first', () => {
  const out = join(root, 'first.html')
  const done = npx('demo', '--out', out)
  expect(done.stderr).toBe('')
  expect(done.status).toBe(0)
  expect(existsSync(out)).toBe(true)
  expect(existsSync(plugin)).toBe(false)
  const other = npx('score')
  expect([other.status, other.stderr]).toEqual([1, 'tracemill: score needs the installed program. Run first: npx tracemill@beta install\n'])
}, 60_000)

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

const claude = (body: string): void => {
  writeFileSync(join(root, 'bin', 'claude'), `#!/bin/sh\n${body}\n`)
  chmodSync(join(root, 'bin', 'claude'), 0o755)
}

test('any other command goes to the installed program, with its exit code', () => {
  const ok = npx('help', 'all')
  expect(ok.status).toBe(0)
  expect(ok.stdout).toContain('migrate')
  const bad = npx('nosuchcommand')
  expect(bad.status).toBe(2)
  expect(bad.stderr).toContain('unknown command: nosuchcommand')
}, 60_000)

test('uninstall says removed only when claude took the plugin out', () => {
  claude('[ "$1" = "--version" ] && exit 0; echo "settings are read-only" >&2; exit 1')
  const failed = npx('uninstall')
  expect(failed.status).toBe(1)
  expect(failed.stderr).toContain('settings are read-only')
  expect(failed.stdout).not.toContain('removed.')
  expect(existsSync(plugin)).toBe(true)
  for (const said of ['/usr/bin/env: node: not found', 'settings file not found', 'Failed to uninstall plugin: plugin dependency resolver module not found', 'marketplace cache: git: not found']) {
    claude(`[ "$1" = "--version" ] && exit 0; echo "${said}" >&2; exit 127`)
    expect([said, npx('uninstall').status, existsSync(plugin)]).toEqual([said, 1, true])
  }
  claude('[ "$1" = "--version" ] && exit 0; echo "Plugin not found in installed plugins" >&2; exit 1')
  expect(npx('uninstall').stdout).toContain('removed.')
  expect(existsSync(plugin)).toBe(false)
  const gone = npx('migrate')
  expect(gone.status).toBe(1)
  expect(gone.stderr).toContain('install')
}, 60_000)
