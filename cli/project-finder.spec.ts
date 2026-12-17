import { afterAll, beforeAll, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ProjectFinder } from './project-finder'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-17T12:00:00Z')

let root = ''
let home = ''

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'project-finder-'))
  home = join(root, 'home')
  mkdirSync(home, { recursive: true })
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

let counter = 0

/** A fresh projects dir; each call is its own, so tests do not share files. */
function projects(): string {
  const dir = join(root, `projects-${counter++}`)
  mkdirSync(dir, { recursive: true })
  return dir
}

function session(dir: string, slug: string, id: string, lines: string[], ageDays = 0): string {
  const folder = join(dir, slug)
  mkdirSync(folder, { recursive: true })
  const file = join(folder, `${id}.jsonl`)
  writeFileSync(file, lines.join('\n') + '\n')
  const when = new Date(NOW - ageDays * DAY)
  utimesSync(file, when, when)
  return file
}

const cwdLine = (cwd: string): string => JSON.stringify({ type: 'user', cwd, message: { role: 'user', content: 'hi' } })
const other = JSON.stringify({ type: 'system', note: 'no folder here' })

test('project finder: a missing projects dir finds nothing', async () => {
  expect(await new ProjectFinder(join(root, 'does-not-exist')).find(0)).toEqual([])
})

test('project finder: one entry per start folder, counted and dated, newest first', async () => {
  const dir = projects()
  const app = join(root, 'work', 'app')
  const site = join(root, 'work', 'site')
  session(dir, '-a', 's1', [cwdLine(app)], 5)
  session(dir, '-a', 's2', [cwdLine(app)], 1)
  session(dir, '-b', 's3', [cwdLine(site)], 3)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([app, site])
  expect(found[0].sessions).toBe(2)
  expect(found[0].lastUsed).toBe(NOW - 1 * DAY)
  expect(found[1].sessions).toBe(1)
  expect(found[1].lastUsed).toBe(NOW - 3 * DAY)
})

test('project finder: only folders used since the given time are kept', async () => {
  const dir = projects()
  const old = join(root, 'work', 'old')
  const recent = join(root, 'work', 'recent')
  session(dir, '-a', 'o1', [cwdLine(old)], 40)
  session(dir, '-a', 'r1', [cwdLine(recent)], 2)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([recent])
})

test('project finder: the first cwd of a file is its folder, later ones are ignored', async () => {
  const dir = projects()
  const first = join(root, 'work', 'first')
  const later = join(root, 'work', 'later')
  session(dir, '-a', 's1', [other, cwdLine(first), cwdLine(later)], 1)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([first])
})

test('project finder: files with no cwd, a relative cwd, or in a subfolder are skipped', async () => {
  const dir = projects()
  session(dir, '-a', 'none', [other], 1)
  session(dir, '-a', 'rel', [cwdLine('relative/path')], 1)
  mkdirSync(join(dir, '-a', 'sub.jsonl'), { recursive: true })
  writeFileSync(join(dir, '-a', 'sub.jsonl', 'inner.jsonl'), cwdLine(join(root, 'work', 'inner')) + '\n')
  expect(await new ProjectFinder(dir, home).find(NOW - 30 * DAY)).toEqual([])
})

test.skipIf(process.getuid?.() === 0)('project finder: a file that cannot be read is skipped and the rest are found', async () => {
  const dir = projects()
  const good = join(root, 'work', 'good')
  session(dir, '-a', 'g1', [cwdLine(good)], 1)
  const locked = session(dir, '-a', 'locked', [cwdLine(join(root, 'work', 'locked'))], 1)
  chmodSync(locked, 0o000)
  try {
    expect((await new ProjectFinder(dir, home).find(NOW - 30 * DAY)).map((p) => p.folder)).toEqual([good])
  } finally {
    chmodSync(locked, 0o600)
  }
})

test('project finder: a 1 MB line before the cwd does not stop the read', async () => {
  const dir = projects()
  const big = join(root, 'work', 'big')
  session(dir, '-a', 'b1', ['x'.repeat(1_000_000), cwdLine(big)], 1)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([big])
})

test('project finder: the home directory and / are never listed', async () => {
  const dir = projects()
  session(dir, '-a', 'h1', [cwdLine(home)], 1)
  session(dir, '-a', 'r1', [cwdLine('/')], 1)
  expect(await new ProjectFinder(dir, home).find(NOW - 30 * DAY)).toEqual([])
})

test('project finder: a session belongs to its git repository, wherever in it it started', async () => {
  const dir = projects()
  const repo = join(root, 'work', 'repo')
  mkdirSync(join(repo, '.git'), { recursive: true })
  session(dir, '-a', 'p1', [cwdLine(repo)], 1)
  session(dir, '-a', 'c1', [cwdLine(join(repo, 'src'))], 2)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => [p.folder, p.ids.sort()])).toEqual([[repo, ['c1', 'p1']]])
})

test('project finder: a folder that only holds other projects does not swallow them', async () => {
  const dir = projects()
  const desk = join(root, 'work', 'desk')
  const child = join(desk, 'child')
  mkdirSync(join(child, '.git'), { recursive: true })
  session(dir, '-a', 'd1', [cwdLine(desk)], 2)
  session(dir, '-a', 'c1', [cwdLine(child)], 1)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => [p.folder, p.ids])).toEqual([[child, ['c1']], [desk, ['d1']]])
})

test('project finder: sessions started in a temporary folder are left out', async () => {
  const dir = projects()
  const temp = join(root, 'temp')
  session(dir, '-a', 't1', [cwdLine(join(temp, 'autotest'))], 1)
  session(dir, '-a', 'r1', [cwdLine(join(root, 'work', 'real'))], 1)
  const found = await new ProjectFinder(dir, home, [temp]).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([join(root, 'work', 'real')])
})

test('project finder: folders directly under the home directory are kept, the home directory is not a parent', async () => {
  const dir = projects()
  const one = join(home, 'one')
  const two = join(home, 'two')
  session(dir, '-a', 'h1', [cwdLine(home)], 1)
  session(dir, '-a', 'o1', [cwdLine(one)], 1)
  session(dir, '-a', 't1', [cwdLine(two)], 2)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([one, two])
})

test('project finder: a nested folder whose parent is outside the window is kept', async () => {
  const dir = projects()
  const parent = join(root, 'work', 'stale')
  const child = join(parent, 'child')
  session(dir, '-a', 'p1', [cwdLine(parent)], 60)
  session(dir, '-a', 'c1', [cwdLine(child)], 1)
  const found = await new ProjectFinder(dir, home).find(NOW - 30 * DAY)
  expect(found.map((p) => p.folder)).toEqual([child])
})
