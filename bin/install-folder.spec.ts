import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { InstallFolder } from './install-folder.mjs'

const root = mkdtempSync(join(tmpdir(), 'install-folder-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

function folder(name: string, files: Record<string, string> = {}): string {
  const dir = join(root, name)
  mkdirSync(join(dir, '.claude-plugin'), { recursive: true })
  for (const [path, text] of Object.entries(files)) writeFileSync(join(dir, path), text)
  return dir
}

describe('InstallFolder', () => {
  test('may replace a folder that is missing, empty or an earlier install', () => {
    expect(new InstallFolder(join(root, 'none')).mayReplace()).toBe(true)
    mkdirSync(join(root, 'empty'))
    expect(new InstallFolder(join(root, 'empty')).mayReplace()).toBe(true)
    expect(new InstallFolder(folder('old', { '.claude-plugin/plugin.json': '{"name":"pipeline"}' })).mayReplace()).toBe(true)
  })

  test('leaves anything else alone', () => {
    expect(new InstallFolder(folder('work', { 'thesis.txt': 'x' })).mayReplace()).toBe(false)
    expect(new InstallFolder(folder('other', { '.claude-plugin/plugin.json': '{"name":"mine"}' })).mayReplace()).toBe(false)
    expect(new InstallFolder(folder('broken', { '.claude-plugin/plugin.json': '{' })).mayReplace()).toBe(false)
    expect(new InstallFolder(join(root, 'work', 'thesis.txt')).mayReplace()).toBe(false)
  })
})
