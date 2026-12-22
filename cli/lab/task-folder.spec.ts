import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { TaskFolder } from './task-folder'

let base = ''
let dir = ''
let copy = ''

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'task-folder-'))
  dir = join(base, 'tasks', 't1')
  copy = join(base, 'copy')
  mkdirSync(join(dir, 'sub'), { recursive: true })
  mkdirSync(join(base, 'shared', 'deep'), { recursive: true })
  writeFileSync(join(dir, 'a.txt'), 'a')
  writeFileSync(join(base, 'shared', 'lib.txt'), 'lib')
  mkdirSync(copy)
})

afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('TaskFolder', () => {
  test('a link to a shared file outside the task works in the copy, and writing to it leaves the shared file alone', async () => {
    symlinkSync('../../shared/lib.txt', join(dir, 'lib.txt'))
    await TaskFolder.copy(dir, copy)
    expect(readFileSync(join(copy, 'lib.txt'), 'utf8')).toBe('lib')
    writeFileSync(join(copy, 'lib.txt'), 'CHANGED')
    expect(readFileSync(join(base, 'shared', 'lib.txt'), 'utf8')).toBe('lib')
  })

  test('links inside the task, relative or by full path, point inside the copy', async () => {
    symlinkSync('../a.txt', join(dir, 'sub', 'rel'))
    symlinkSync(join(dir, 'a.txt'), join(dir, 'sub', 'full'))
    await TaskFolder.copy(dir, copy)
    for (const name of ['rel', 'full']) {
      expect(readlinkSync(join(copy, 'sub', name))).toBe('../a.txt')
      expect(readFileSync(join(copy, 'sub', name), 'utf8')).toBe('a')
    }
  })

  test('a shared folder that links to itself ends', async () => {
    symlinkSync('../../shared', join(dir, 'shared'))
    symlinkSync('..', join(base, 'shared', 'deep', 'up'))
    await TaskFolder.copy(dir, copy)
    expect(readFileSync(join(copy, 'shared', 'deep', 'up', 'lib.txt'), 'utf8')).toBe('lib')
    expect(lstatSync(join(copy, 'shared', 'deep', 'up')).isSymbolicLink()).toBe(true)
  })

  test('a task folder that is itself a link is copied, and a link to nowhere stays one', async () => {
    symlinkSync('gone', join(dir, 'dangling'))
    symlinkSync('t1', join(base, 'tasks', 'alias'))
    await TaskFolder.copy(join(base, 'tasks', 'alias'), copy)
    expect(readFileSync(join(copy, 'a.txt'), 'utf8')).toBe('a')
    expect(readlinkSync(join(copy, 'dangling'))).toBe('gone')
  })

  test('one part can be copied alone, and a file keeps its right to run', async () => {
    writeFileSync(join(dir, 'sub', 'run.sh'), 'x')
    chmodSync(join(dir, 'sub', 'run.sh'), 0o755)
    await TaskFolder.copy(dir, copy, 'sub')
    expect(statSync(join(copy, 'sub', 'run.sh')).mode & 0o111).toBe(0o111)
    expect(existsSync(join(copy, 'a.txt'))).toBe(false)
  })

  test('the seal is stable, and changes with content, a new file, the right to run and a linked file outside', async () => {
    symlinkSync('../../shared/lib.txt', join(dir, 'lib.txt'))
    const seen = [await TaskFolder.seal(dir)]
    expect(await TaskFolder.seal(dir)).toBe(seen[0])
    const steps = [
      () => writeFileSync(join(dir, 'a.txt'), 'b'),
      () => writeFileSync(join(dir, 'new.txt'), ''),
      () => chmodSync(join(dir, 'a.txt'), 0o755),
      () => writeFileSync(join(base, 'shared', 'lib.txt'), 'other'),
    ]
    for (const step of steps) {
      step()
      seen.push(await TaskFolder.seal(dir))
    }
    expect(new Set(seen).size).toBe(5)
  })
})
